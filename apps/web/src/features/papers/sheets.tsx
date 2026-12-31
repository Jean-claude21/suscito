// The pages of a document, drawn from what the PDF itself is made of.
import type { Mark } from '@kete/paper';
import { useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import type { MadeJ } from './api.ts';

export function Sheets({ made: { pages, sheet, logo, unwritten } }: { made: MadeJ }) {
  const { path } = useCompany();
  return (
    <div className="sheets2">
      {unwritten.length > 0 && (
        <p className="note" role="status">
          {t('paper_unwritten', { letters: unwritten.join(' ') })}
        </p>
      )}
      {pages.map((marks, i) => (
        <svg
          key={i}
          viewBox={`0 0 ${sheet.width} ${sheet.height}`}
          role="group"
          aria-label={t('paper_page', { n: i + 1, of: pages.length })}
        >
          {marks.map((m, n) => (
            <One key={n} mark={m} logo={logo && `${path}/files/${logo}`} />
          ))}
        </svg>
      ))}
    </div>
  );
}

function One({ mark: m, logo }: { mark: Mark; logo: string | null }) {
  switch (m.is) {
    case 'text':
      return (
        <text
          x={m.x}
          y={m.y}
          fontSize={m.size}
          fontWeight={m.bold ? 600 : 400}
          fill={m.color}
          textAnchor={m.from}
        >
          {m.text}
        </text>
      );
    case 'rule':
      return <rect x={m.x} y={m.y} width={m.width} height={0.6} fill={m.color} />;
    case 'box':
      return <rect x={m.x} y={m.y} width={m.width} height={m.height} fill={m.color} />;
    case 'logo':
      return logo && <image href={logo} x={m.x} y={m.y} width={m.width} height={m.height} />;
  }
}
