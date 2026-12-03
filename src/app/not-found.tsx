import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <p className="font-mono text-4xl font-semibold text-muted-foreground">404</p>
      <h1 className="text-base font-semibold">This page does not exist</h1>
      <p className="text-xs text-muted-foreground">
        Coin pages only exist for coins inside the current top-250 snapshot.
      </p>
      <Button asChild size="sm">
        <Link href="/">Back to the screener</Link>
      </Button>
    </div>
  );
}
