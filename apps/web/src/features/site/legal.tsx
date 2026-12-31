import { useParams } from '@tanstack/react-router';
import { currentLocale, t } from '../../i18n/index.ts';
import { LEGAL, type LegalPage, PublicFrame } from './frame.tsx';
import { legalEn } from './legal.en.ts';
import { legalFr } from './legal.fr.ts';

/** The last change. `TERMS`, on the server, moves only when the conditions do: everyone accepts them again. */
export const UPDATED = '2026-12-31';
/** Paragraphs; a line that starts with a dash belongs to a list. */
export type LegalTexts = Record<
  LegalPage,
  { lead: string; parts: [title: string, ...text: string[]][] }
>;

export function Legal() {
  const { page } = useParams({ strict: false }) as { page: LegalPage };
  if (!LEGAL.includes(page))
    return (
      <PublicFrame>
        <h1>{t('page_missing')}</h1>
      </PublicFrame>
    );
  const { lead, parts } = (currentLocale() === 'fr' ? legalFr : legalEn)[page];
  return (
    <PublicFrame>
      <article className="law">
        <h1>{t(`legal_${page}`)}</h1>
        <p className="lead">{lead}</p>
        {parts.map(([title, ...text]) => (
          <section key={title}>
            <h2>{title}</h2>
            {text.some((l) => l.startsWith('- ')) ? (
              <>
                {text
                  .filter((l) => !l.startsWith('- '))
                  .map((l) => (
                    <p key={l}>{l}</p>
                  ))}
                <ul>
                  {text
                    .filter((l) => l.startsWith('- '))
                    .map((l) => (
                      <li key={l}>{l.slice(2)}</li>
                    ))}
                </ul>
              </>
            ) : (
              text.map((l) => <p key={l}>{l}</p>)
            )}
          </section>
        ))}
        <p className="tx">
          {t('legal_updated', {
            date: new Date(`${UPDATED}T12:00`).toLocaleDateString(currentLocale(), {
              dateStyle: 'long',
            }),
          })}
        </p>
      </article>
    </PublicFrame>
  );
}
