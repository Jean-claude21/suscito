import { type Database, inSpace, inSystem, type Scoped } from '@kete/core';
import type { Ask, Signal, Work } from '@kete/work';
import type { Absence } from '../absences/index.ts';
import type { Notices } from './notices.ts';

type Said = Extract<Signal, { kind: 'said' }>;
type Began = { absence: Absence; waiting: number };
type Words = Record<'fr' | 'en', string>;
const DECISION: Words = { fr: 'une décision vous attend', en: 'a decision awaits you' };
const OPENED: Words = { fr: 'un accès vous est ouvert', en: 'an access is open to you' };
const CLOSED: Words = { fr: 'un accès reste fermé', en: 'an access stays closed' };
/** What an agent brings by itself. */
const BROUGHT = {
  reminder: { fr: 'un rappel pour vous', en: 'a reminder for you' },
  briefing: { fr: 'votre point est prêt', en: 'your briefing is ready' },
  alert: { fr: 'un problème à regarder', en: 'a problem to look at' },
} satisfies Record<string, Words>;
const INSTEAD = {
  title: { fr: (who) => `vous remplacez ${who}`, en: (who) => `you stand in for ${who}` },
  text: {
    fr: (n) => (n ? `Déjà en attente : ${n}` : 'Ce qui lui est demandé arrive chez vous.'),
    en: (n) => (n ? `Already waiting: ${n}` : 'What is asked of them comes to you.'),
  },
} satisfies {
  title: Record<'fr' | 'en', (who: string) => string>;
  text: Record<'fr' | 'en', (n: number) => string>;
};
const AGAIN: Words = { fr: 'un agent demande de nouveau', en: 'an agent asks again' };
const CAPPED: Words = {
  fr: 'le plafond du mois est atteint',
  en: 'the limit of the month is reached',
};
const REVIEWED: Words = { fr: 'ce que la revue décide', en: 'what the review decides' };

/** What a small screen holds, without the marks of a document. */
const brief = (text: string) =>
  text
    .replace(/[*_`#>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);

/** What is asked, in the words of the matter: the name of an action is not in their language. */
function aboutAsk({ title, values, name }: Ask['body']): string {
  if (typeof name === 'string') return `${name} · ${String(title)}`;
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
  async function told(
    space: string,
    person: string,
  ): Promise<{ locale: 'fr' | 'en'; company: string }> {
    const { rows } = await inSystem(db, (tx) =>
      tx.query<{ locale: string; company: string }>(
        `select a.locale, c.name as company from accounts a, companies c
         where a.id::text = $1 and c.id = $2`,
        [person, space],
      ),
    );
    const { locale, company } = rows[0] ?? { locale: 'fr', company: 'Suscito' };
    return { locale: locale === 'fr' ? 'fr' : 'en', company };
  }
  async function headed(space: string, person: string, words: Words): Promise<string> {
    const { locale, company } = await told(space, person);
    return locale === 'fr' ? `${company}\u00a0: ${words.fr}` : `${company}: ${words.en}`;
  }
  return {
    async asked(space: string, { id, kind, person, body }: Ask) {
      // What an agent would keep in mind, or do otherwise, can wait until they come.
      if (['lesson', 'skill', 'trust'].includes(kind)) return;
      await notices.tell(space, person, {
        about: 'decision',
        key: `request:${id}`,
        path: `requests/${id}`,
        title: await headed(space, person, DECISION),
        text: brief(aboutAsk(body)),
      });
    },
    /** An agent went on by itself, and was corrected: from now on, a person is asked. */
    async asksAgain(space: string, { attribution, owner, name }: Record<string, string>) {
      await notices.tell(space, owner!, {
        about: 'decision',
        key: `trust:${attribution}`,
        path: `diagram/${attribution}`,
        title: await headed(space, owner!, AGAIN),
        text: brief(name!),
      });
    },
    /** No agent goes on, or not this one, until someone allows more or the month ends. */
    async capped(space: string, { agent, works }: { agent: string | null; works: number }) {
      const { name, admins } = await inSpace(db, space, async (tx) => ({
        name: agent && (await work.agent(tx, agent)).definition.name,
        admins: (
          await tx.query<{ id: string }>(
            `select account_id::text as id from members where company_id = kete_space() and role = 'admin'`,
          )
        ).rows,
      }));
      for (const { id } of admins) {
        const { locale } = await told(space, id);
        await notices.tell(space, id, {
          about: 'decision',
          key: `capped:${agent ?? 'all'}`,
          path: 'administration?show=agents',
          title: await headed(space, id, CAPPED),
          text: `${name || (locale === 'fr' ? 'Tous les agents' : 'All agents')} · ${works}`,
        });
      }
    },
    /** What someone asked to see was opened to them, or not. */
    async opened(space: string, { id, body }: Ask, yes: boolean) {
      const page = String(body.page);
      await notices.tell(space, String(body.who), {
        about: 'decision',
        key: `opened:${id}`,
        path: yes ? (page === 'cases' ? page : `base/${page}`) : 'today',
        title: await headed(space, String(body.who), yes ? OPENED : CLOSED),
        text: brief(String(body.title)),
      });
    },
    /** Someone is away from now on: whoever stands in for them learns of it. */
    async standsIn(space: string, { absence, waiting }: Began) {
      const { person, standIn, id } = absence;
      const who = (await inSpace(db, space, (tx) => names(tx, [person]))).get(person) ?? '';
      const { locale } = await told(space, standIn);
      await notices.tell(space, standIn, {
        about: 'decision',
        key: `absence:${id}:${standIn}`,
        path: 'today',
        title: await headed(space, standIn, {
          fr: INSTEAD.title.fr(who),
          en: INSTEAD.title.en(who),
        }),
        text: INSTEAD.text[locale](waiting),
      });
    },
    async said(space: string, { case: talk, thread, by, text, to }: Said) {
      const [name, held] = await inSpace(db, space, async (tx) => [
        by.kind === 'person'
          ? (await names(tx, [by.id])).get(by.id)
          : (await work.agent(tx, by.id)).definition.name,
        (await work.titles(tx, [talk]))[0],
      ]);
      for (const person of to)
        await notices.tell(space, person, {
          about: 'message',
          key: `said:${thread ?? talk}`,
          path: `talks/${talk}${thread ? `?thread=${thread}` : ''}`,
          // A channel is of one subject: which one is part of the news.
          title: [name ?? 'Suscito', held?.channel && held.title].filter(Boolean).join(' · '),
          text: brief(text),
        });
    },
    /** What was decided when all was looked at together, for those it concerns. */
    async reviewed(space: string, review: string, people: string[], text: string) {
      for (const person of people)
        await notices.tell(space, person, {
          about: 'briefing',
          key: `review:${review}:${person}`,
          path: 'objectives/review',
          title: await headed(space, person, REVIEWED),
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
