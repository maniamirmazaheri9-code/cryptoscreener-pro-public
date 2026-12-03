import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Logistic mapping of `value` onto 0–100 around `center` with the given `spread`. */
export function logistic(value: number, center: number, spread: number): number {
  if (spread <= 0) return value >= center ? 100 : 0;
  return 100 / (1 + Math.exp(-(value - center) / spread));
}

/** Percentile rank (0–100) of `value` inside an ascending sorted array. */
export function percentileRank(sortedAscending: number[], value: number): number {
  const length = sortedAscending.length;
  if (length === 0) return 50;
  let low = 0;
  let high = length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sortedAscending[mid] < value) low = mid + 1;
    else high = mid;
  }
  return (low / length) * 100;
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function standardDeviation(values: number[]): number | null {
  if (values.length < 2) return null;
  const avg = mean(values);
  if (avg === null) return null;
  const variance = values.reduce((sum, v) => sum + (v - avg) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Coerces an unknown upstream value into `number | null` — never into zero. */
export function toNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function toPositiveNumberOrNull(value: unknown): number | null {
  const parsed = toNumberOrNull(value);
  if (parsed === null || parsed <= 0) return null;
  return parsed;
}
