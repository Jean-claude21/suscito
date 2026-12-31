import { Icon } from '@kete/ui';
import type { ReactNode } from 'react';

/** An address, who gave it and when. `act` leads back to where it was given. */
export function LinkLine({ url, note, act }: { url: string; note: ReactNode; act?: ReactNode }) {
  let place = url;
  let page = '';
  try {
    const read = new URL(url);
    place = read.hostname.replace(/^www\./, '');
    page = decodeURI(read.pathname + read.search).replace(/\/$/, '');
  } catch {
    // Shown as it was written.
  }
  return (
    <div className="line lnkl">
      <Icon name="out" />
      <a href={url} target="_blank" rel="noopener noreferrer" title={url}>
        <b>
          {place}
          <span>{page}</span>
        </b>
        <i>{note}</i>
      </a>
      {act}
    </div>
  );
}
