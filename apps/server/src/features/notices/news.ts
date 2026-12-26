import { type Database, inSpace, inSystem, type Scoped } from '@kete/core';
import type { Ask, Signal, Work } from '@kete/work';
import type { Notices } from './notices.ts';

type Said = Extract<Signal, { kind: 'said' }>;
type Words = Record<'fr' | 'en', string>;
const DECISION: Words = { fr: 'une décision vous attend', en: 'a decision awaits you' };
/** What an agent brings by itself. */
const BROUGHT = {
  reminder: { fr: 'un rappel pour vous', en: 'a reminder for you' },
  briefing: { fr: 'votre point est prêt', en: 'your briefing is ready' },
  alert: { fr: 'un problème à regarder', en: 'a problem to look at' },
} satisfies Record<string, Words>;

/** What a small screen holds, without the marks of a document. */
const brief = (text: string) =>
  text
    .replace(/[*_`#>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);

/** What is asked, in the words of the matter: the name of an action is not in their language. */
function aboutAsk({ title, values }: Ask['body']): string {
  const { to, subject } = (values ?? {}) as Record<string, unknown>;
  return typeof to === 'string' ? [to, subject].filter(Boolean).join(' · ') : String(title ?? '');
}

export interface NewsOptions {
  db: Database;
  work: Work;
  notices: Notices;
  names(tx: Scoped, people: string[]): Promise<Map<string, string>>;
}

/** What happened, in the words of whoever learns it. */
export function createNews({ db, work, notices, names }: NewsOptions) {
  /** Which company, and what: whoever works in several must know. */
  async function headed(space: string, person: string, words: Words): Promise<string> {
    const { rows } = await inSystem(db, (tx) =>
      tx.query<{ locale: string; company: string }>(
        `select a.locale, c.name as company from accounts a, companies c
         where a.id::text = $1 and c.id = $2`,
        [person, space],
      ),
    );
    const { locale, company } = rows[0] ?? { locale: 'fr', company: 'Suscito' };
    return locale === 'fr' ? `${company}\u00a0: ${words.fr}` : `${company}: ${words.en}`;
  }
  return {
    async asked(space: string, { id, kind, person, body }: Ask) {
      // What an agent would keep in mind can wait until they come.
      if (kind === 'lesson') return;
      await notices.tell(space, person, {
        about: 'decision',
        key: `request:${id}`,
        path: `requests/${id}`,
        title: await headed(space, person, DECISION),
        text: brief(aboutAsk(body)),
      });
    },
    async said(space: string, { case: talk, by, text, to }: Said) {
      const name = await inSpace(db, space, async (tx) =>
        by.kind === 'person'
          ? (await names(tx, [by.id])).get(by.id)
          : (await work.agent(tx, by.id)).definition.name,
      );
      for (const person of to)
        await notices.tell(space, person, {
          about: 'message',
          key: `said:${talk}`,
          path: `talks/${talk}`,
          title: name ?? 'Suscito',
          text: brief(text),
        });
    },
    /** An agent said something at the moment it was asked to: whoever is away learns of it. */
    async brought(space: string, talk: string, what: keyof typeof BROUGHT) {
      const [people, said] = await inSpace(db, space, async (tx) => [
        (await work.membersOf(tx, talk)).filter((m) => m.kind === 'person'),
        (await work.story(tx, talk)).messages,
      ]);
      const shown = said.findLast((m) => m.run === said.at(-1)?.run && m.piece)?.piece;
      const text = shown?.kind === 'points' ? shown.points[0]!.label : (said.at(-1)?.text ?? '');
      for (const { id } of people)
        await notices.tell(space, id, {
          about: 'briefing',
          key: `reminder:${said.at(-1)?.id}:${id}`,
          path: `talks/${talk}`,
          title: await headed(space, id, BROUGHT[what]),
          text: brief(text),
        });
    },
  };
}
