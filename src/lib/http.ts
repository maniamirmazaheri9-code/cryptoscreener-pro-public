/** Small HTTP client with timeouts, bounded retries, backoff + jitter. */

export class UpstreamError extends Error {
  readonly status: number | null;
  readonly code: string;
  readonly retryable: boolean;

  constructor(message: string, options: { status?: number | null; code?: string; retryable?: boolean } = {}) {
    super(message);
    this.name = 'UpstreamError';
    this.status = options.status ?? null;
    this.code = options.code ?? 'upstream_error';
    this.retryable = options.retryable ?? false;
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface FetchJsonOptions {
  url: string;
  label?: string;
  timeoutMs?: number;
  maxRetries?: number;
  headers?: Record<string, string>;
  method?: 'GET' | 'POST';
  body?: string;
  /** Optional validator; throwing from it marks the payload as invalid. */
  validate?: (data: unknown) => void;
  /** Injectable for tests. */
  fetchImpl?: typeof fetch;
}

function backoffDelay(attempt: number): number {
  const base = Math.min(4000, 350 * 2 ** attempt);
  const jitter = Math.random() * 250;
  return base + jitter;
}

function parseRetryAfterMs(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.min(4000, Math.max(0, seconds * 1000));
  const date = Date.parse(value);
  if (!Number.isNaN(date)) return Math.min(4000, Math.max(0, date - Date.now()));
  return null;
}

/**
 * Fetches JSON with a hard timeout and bounded exponential backoff.
 * Retries only on network failures, 429 and 5xx responses.
 */
export async function fetchJson<T>(options: FetchJsonOptions): Promise<T> {
  const {
    url,
    label = 'request',
    timeoutMs = 10_000,
    maxRetries = 2,
    headers = {},
    method = 'GET',
    body,
    validate,
    fetchImpl = fetch,
  } = options;

  let lastError: UpstreamError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(url, {
        method,
        headers: {
          accept: 'application/json',
          ...headers,
        },
        body,
        signal: controller.signal,
        cache: 'no-store',
      });

      if (response.status === 429 || response.status >= 500) {
        const retryAfter = parseRetryAfterMs(response.headers.get('retry-after'));
        lastError = new UpstreamError(
          `${label} responded ${response.status}${response.status === 429 ? ' (rate limited)' : ''}`,
          { status: response.status, code: 'upstream_status', retryable: true },
        );
        if (attempt < maxRetries) {
          await sleep(retryAfter ?? backoffDelay(attempt));
          continue;
        }
        throw lastError;
      }

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        throw new UpstreamError(`${label} responded ${response.status}`, {
          status: response.status,
          code: 'upstream_status',
          retryable: false,
        });
      }

      let parsed: unknown;
      try {
        parsed = await response.json();
      } catch {
        throw new UpstreamError(`${label} returned a non-JSON body`, {
          code: 'invalid_json',
          retryable: false,
        });
      }

      if (validate) {
        try {
          validate(parsed);
        } catch (error) {
          throw new UpstreamError(
            `${label} returned an unexpected payload: ${(error as Error).message}`,
            { code: 'invalid_payload', retryable: false },
          );
        }
      }

      return parsed as T;
    } catch (error) {
      const isAbort = error instanceof Error && error.name === 'AbortError';
      if (error instanceof UpstreamError && !error.retryable) throw error;

      if (isAbort) {
        lastError = new UpstreamError(`${label} timed out after ${timeoutMs}ms`, {
          code: 'timeout',
          retryable: true,
        });
      } else if (error instanceof UpstreamError) {
        lastError = error;
      } else {
        lastError = new UpstreamError(
          `${label} failed: ${error instanceof Error ? error.message : 'network error'}`,
          { code: 'network_error', retryable: true },
        );
      }

      if (attempt < maxRetries) {
        await sleep(backoffDelay(attempt));
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError ?? new UpstreamError(`${label} failed`, { code: 'unknown' });
}
