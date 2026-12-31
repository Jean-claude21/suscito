import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';

let awaited: string | undefined;
let lead: ((to: string) => void) | undefined;

// Heard from the very first moment: a notice may be pressed while the page is still loading.
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator)
  navigator.serviceWorker.addEventListener(
    'message',
    ({ data }: MessageEvent<{ go?: unknown }>) => {
      const to = data.go;
      if (typeof to !== 'string' || !/^\/(?!\/)/.test(to)) return;
      if (lead) lead(to);
      else awaited = to;
    },
  );

/** A notice was pressed while a page is open: that page goes where it leads. */
export function useLed() {
  const go = useNavigate();
  useEffect(() => {
    lead = (to) => void go({ to });
    if (awaited) lead(awaited);
    awaited = undefined;
    return () => (lead = undefined);
  }, [go]);
}
