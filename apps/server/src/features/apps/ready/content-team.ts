import type { AppFileInput } from '../shape.ts';
import { part } from '../part.ts';

export const TEXT = {
  fr: {
    app: 'Équipe contenus',
    about:
      'Vous notez une idée et la passez « À écrire » : un agent écrit, un autre relit d’après vos repères. Vous corrigez, puis vous publiez. Chaque lundi, trois idées vous sont proposées.',
    contents: 'Contenus',
    contentsAbout: 'Ce que vous écrivez et publiez, de l’idée à la publication.',
    title: 'Titre',
    state: 'État',
    states: ['Idée', 'À écrire', 'À relire', 'À corriger', 'Prêt', 'Publié'],
    where: 'Pour où',
    channels: ['Site', 'Lettre', 'Réseaux'],
    day: 'Jour de publication',
    text: 'Texte',
    picture: 'Image',
    who: 'Suivi par',
    remarks: 'Remarques de relecture',
    marks: 'Repères',
    marksAbout: 'À qui vous parlez et comment. Les agents les lisent avant d’écrire.',
    mark: 'Repère',
    rule: 'Ce qu’il faut faire, ou éviter',
    writer: { name: 'Iris', role: 'Propose et écrit' },
    reader: { name: 'Milo', role: 'Relit d’après vos repères' },
    team: 'Équipe contenus',
    writes: 'Idées et écriture',
    checks: 'Relecture',
    teamFor: 'Préparer des contenus justes, dans votre ton, prêts à publier au jour prévu.',
    write: {
      name: 'Écrire un contenu',
      purpose:
        'Lire la fiche, puis tous les Repères. Écrire le texte complet pour l’endroit indiqué, dans le champ Texte, puis passer l’État à « À relire ». N’inventer ni chiffre, ni témoignage, ni fait : ce qui manque est demandé, ou laissé de côté. Si le Texte est déjà rempli, le reprendre en tenant compte des Remarques.',
      result: 'Contenu écrit',
      summary: 'Ce qui a été écrit, et ce qui manque',
    },
    check: {
      name: 'Relire un contenu',
      purpose:
        'Lire le texte et les Repères. Vérifier l’orthographe, le ton, et que chaque fait vient de la fiche ou des Repères. Tout va bien : passer l’État à « Prêt ». Sinon : écrire dans les Remarques ce qui doit changer, avec la phrase concernée, et passer l’État à « À corriger ». Ne pas réécrire le texte, ne jamais le passer à « Publié ».',
      result: 'Contenu relu',
      summary: 'Le verdict, en une phrase',
    },
    ideas: {
      name: 'Proposer des idées',
      purpose:
        'Lire les Repères et les Contenus déjà là. Créer trois contenus à l’État « Idée », avec un titre clair, différents de ce qui existe. Ne rien écrire d’autre.',
      result: 'Idées proposées',
      summary: 'Les trois idées, en une ligne chacune',
    },
    asks: [
      {
        name: 'Proposer trois titres',
        say: 'Propose trois titres pour ce contenu, et laisse-moi en choisir un.',
      },
      {
        name: 'Dire ce qui bloque',
        say: 'Quels contenus n’avancent plus, et qu’est-ce qui leur manque ?',
      },
      {
        name: 'Relire maintenant',
        say: 'Relis ce contenu d’après nos Repères. Dis-moi ce qui doit changer, sans le réécrire.',
      },
    ],
    home: 'Accueil',
    byState: 'Par état',
    calendar: 'Calendrier',
    toRead: 'Prêts à publier',
    toFix: 'À corriger',
  },
  en: {
    app: 'Content team',
    about:
      'You note an idea and set it “To write”: one agent writes, another proofreads against your guidelines. You correct, then publish. Every Monday, three ideas are proposed.',
    contents: 'Contents',
    contentsAbout: 'What you write and publish, from the idea to the publication.',
    title: 'Title',
    state: 'State',
    states: ['Idea', 'To write', 'To proofread', 'To correct', 'Ready', 'Published'],
    where: 'For where',
    channels: ['Site', 'Newsletter', 'Social'],
    day: 'Publication day',
    text: 'Text',
    picture: 'Picture',
    who: 'Followed by',
    remarks: 'Proofreading remarks',
    marks: 'Guidelines',
    marksAbout: 'Whom you talk to, and how. The agents read them before writing.',
    mark: 'Guideline',
    rule: 'What to do, or to avoid',
    writer: { name: 'Iris', role: 'Proposes and writes' },
    reader: { name: 'Milo', role: 'Proofreads against your guidelines' },
    team: 'Content team',
    writes: 'Ideas and writing',
    checks: 'Proofreading',
    teamFor: 'Prepare accurate contents, in your tone, ready to publish on the planned day.',
    write: {
      name: 'Write a content',
      purpose:
        'Read the record, then all the Guidelines. Write the complete text for the place it is for, in the field Text, then set the State to “To proofread”. Invent no figure, no testimony, no fact: what is missing is asked for, or left out. If the Text is already filled, rework it following the Remarks.',
      result: 'Content written',
      summary: 'What was written, and what is missing',
    },
    check: {
      name: 'Proofread a content',
      purpose:
        'Read the text and the Guidelines. Check the spelling, the tone, and that each fact comes from the record or the Guidelines. All is well: set the State to “Ready”. Otherwise: write in the Remarks what must change, with the sentence concerned, and set the State to “To correct”. Do not rewrite the text, never set it to “Published”.',
      result: 'Content proofread',
      summary: 'The verdict, in one sentence',
    },
    ideas: {
      name: 'Propose ideas',
      purpose:
        'Read the Guidelines and the Contents already there. Create three contents in the State “Idea”, with a clear title, different from what exists. Write nothing else.',
      result: 'Ideas proposed',
      summary: 'The three ideas, one line each',
    },
    asks: [
      {
        name: 'Propose three titles',
        say: 'Propose three titles for this content, and let me choose one.',
      },
      {
        name: 'Say what is stuck',
        say: 'Which contents no longer move, and what are they missing?',
      },
      {
        name: 'Proofread now',
        say: 'Proofread this content against our Guidelines. Tell me what must change, without rewriting it.',
      },
    ],
    home: 'Home',
    byState: 'By state',
    calendar: 'Calendar',
    toRead: 'Ready to publish',
    toFix: 'To correct',
  },
};

const [CONTENTS, MARKS, WRITER, READER, TEAM] = [part(1), part(2), part(3), part(4), part(5)];
const [WRITES, CHECKS] = [part(21), part(22)];
const [BY_STATE, CALENDAR, READY, TO_FIX] = [part(11), part(12), part(13), part(14)];
const HOME = part(31);

export function contentTeam(locale: 'fr' | 'en'): AppFileInput {
  const t = TEXT[locale];
  const [, toWrite, , toCorrect, isReady] = t.states as [string, string, string, string, string];
  const summary = (label: string) =>
    ({ kind: 'text', key: 'summary', label, long: true, required: true }) as const;
  const content = { kind: 'link', key: 'content', label: t.contents, model: CONTENTS } as const;
  return {
    suscito: 1,
    name: t.app,
    about: t.about,
    icon: 'columns',
    holder: WRITER,
    models: [
      {
        id: CONTENTS,
        name: t.contents,
        description: t.contentsAbout,
        fields: [
          { kind: 'text', key: 'title', label: t.title, required: true },
          {
            kind: 'choice',
            key: 'state',
            label: t.state,
            options: t.states,
            required: true,
            step: true,
          },
          { kind: 'choice', key: 'where', label: t.where, options: t.channels },
          { kind: 'date', key: 'day', label: t.day },
          { kind: 'who', key: 'who', label: t.who },
          { kind: 'text', key: 'text', label: t.text, long: true },
          { kind: 'file', key: 'picture', label: t.picture, pictures: true },
          { kind: 'text', key: 'remarks', label: t.remarks, long: true },
        ],
      },
      {
        id: MARKS,
        name: t.marks,
        description: t.marksAbout,
        fields: [
          { kind: 'text', key: 'title', label: t.mark, required: true },
          { kind: 'text', key: 'rule', label: t.rule, long: true, required: true },
        ],
      },
    ],
    agents: [
      { id: WRITER, definition: t.writer },
      { id: READER, definition: t.reader },
    ],
    teams: [
      {
        id: TEAM,
        definition: {
          name: t.team,
          purpose: t.teamFor,
          members: [
            { kind: 'agent', id: WRITER },
            { kind: 'agent', id: READER },
          ],
          roles: [
            { id: WRITES, name: t.writes, who: WRITER },
            { id: CHECKS, name: t.checks, who: READER },
          ],
        },
      },
    ],
    attributions: [
      {
        team: TEAM,
        role: WRITES,
        definition: {
          name: t.write.name,
          purpose: t.write.purpose,
          holder: { kind: 'agent', id: WRITER },
          wake: {
            start: {
              on: 'record',
              model: CONTENTS,
              field: 'state',
              where: [{ field: 'state', is: 'equal', value: toWrite }],
            },
          },
          result: {
            fact: 'content_written',
            title: t.write.result,
            fields: [content, summary(t.write.summary)],
          },
        },
      },
      {
        team: TEAM,
        role: CHECKS,
        definition: {
          name: t.check.name,
          purpose: t.check.purpose,
          holder: { kind: 'agent', id: READER },
          wake: { facts: ['content_written'] },
          result: {
            fact: 'content_read',
            title: t.check.result,
            fields: [content, summary(t.check.summary)],
          },
        },
      },
      {
        team: TEAM,
        role: WRITES,
        definition: {
          name: t.ideas.name,
          purpose: t.ideas.purpose,
          holder: { kind: 'agent', id: WRITER },
          wake: { start: { on: 'time', every: 'week', days: [1], hour: 9, zone: 'UTC' } },
          result: {
            fact: 'ideas_proposed',
            title: t.ideas.result,
            fields: [summary(t.ideas.summary)],
          },
        },
      },
    ],
    views: [
      {
        id: BY_STATE,
        view: { name: t.byState, model: CONTENTS, shape: 'columns', by: 'state', fields: ['day'] },
      },
      {
        id: CALENDAR,
        view: { name: t.calendar, model: CONTENTS, shape: 'calendar', start: 'day' },
      },
      {
        id: READY,
        view: {
          name: t.toRead,
          model: CONTENTS,
          shape: 'number',
          where: [{ field: 'state', is: 'equal', value: isReady }],
        },
      },
      {
        id: TO_FIX,
        view: {
          name: t.toFix,
          model: CONTENTS,
          shape: 'number',
          where: [{ field: 'state', is: 'equal', value: toCorrect }],
        },
      },
    ],
    boards: [
      {
        id: HOME,
        name: t.contents,
        team: TEAM,
        tiles: [
          { view: READY, width: 1 },
          { view: TO_FIX, width: 1 },
          { view: BY_STATE, width: 4 },
          { view: CALENDAR, width: 4 },
        ],
      },
    ],
    tasks: t.asks.map((ask, i) => ({
      ...ask,
      id: part(51 + i),
      model: CONTENTS,
      ...(i === 2 && { agent: READER }),
    })),
    pages: [
      { id: part(41), name: t.home, aim: 'home', board: HOME },
      { id: part(42), name: t.contents, aim: 'steps', model: CONTENTS, views: [BY_STATE] },
      { id: part(43), name: t.calendar, aim: 'calendar', model: CONTENTS, views: [CALENDAR] },
      { id: part(44), name: t.marks, aim: 'list', model: MARKS },
    ],
  };
}
