import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';

/** A notice was pressed while a page is open: that page goes where it leads. */
export function useLed() {
  const go = useNavigate();
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const { serviceWorker } = navigator;
    const heard = ({ data }: MessageEvent<{ go?: unknown }>) => {
      const to = data.go;
      if (typeof to === 'string' && /^\/(?!\/)/.test(to)) void go({ to });
    };
    serviceWorker.addEventListener('message', heard);
    serviceWorker.startMessages();
    return () => serviceWorker.removeEventListener('message', heard);
  }, [go]);
}
