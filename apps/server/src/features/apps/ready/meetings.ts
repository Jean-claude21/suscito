import type { AppFileInput } from '../shape.ts';
import { part } from '../part.ts';

const TEXT = {
  fr: {
    app: 'Suites de réunion',
    about:
      'Vous collez vos notes de réunion : un agent en tire les décisions et crée une tâche pour chaque engagement pris.',
    meetings: 'Réunions',
    meetingsAbout: 'Ce qui s’est dit, et ce qui a été décidé.',
    title: 'Sujet',
    day: 'Jour',
    notes: 'Notes',
    decisions: 'Décisions',
    tasks: 'Tâches',
    tasksAbout: 'Ce que quelqu’un s’est engagé à faire.',
    task: 'À faire',
    state: 'État',
    states: ['À faire', 'En cours', 'Fait'],
    who: 'Qui',
    until: 'Pour le',
    from: 'Réunion',
    agent: { name: 'Lina', role: 'Tire les suites des réunions' },
    work: {
      name: 'Tirer les suites',
      purpose:
        'Lire les Notes de la réunion. Écrire dans Décisions ce qui a été décidé, une ligne par décision. Créer une Tâche pour chaque engagement pris, reliée à la réunion, à l’État « À faire » : qui et pour quand seulement si les notes le disent. Vérifier d’abord les Tâches déjà reliées à cette réunion, pour n’en créer aucune deux fois. Ne rien déduire de ce qui n’est pas écrit.',
      result: 'Suites tirées',
      summary: 'Les décisions et les tâches créées, et ce qui reste flou',
    },
    asks: [
      {
        name: 'Dire ce qui est en retard',
        say: 'Quelles tâches sont en retard, et à qui sont-elles ? La plus ancienne d’abord.',
      },
      {
        name: 'Préparer la prochaine',
        say: 'Prépare la prochaine réunion : ce qui a été décidé et n’est pas fait, ce qu’il faut trancher.',
      },
    ],
    home: 'Accueil',
    byState: 'Par état',
    mine: 'Mes tâches',
    calendar: 'Échéances',
    board: 'Suites de réunion',
  },
  en: {
    app: 'Meeting follow-up',
    about:
      'You paste your meeting notes: an agent draws the decisions from them and creates a task for each commitment made.',
    meetings: 'Meetings',
    meetingsAbout: 'What was said, and what was decided.',
    title: 'Subject',
    day: 'Day',
    notes: 'Notes',
    decisions: 'Decisions',
    tasks: 'Tasks',
    tasksAbout: 'What someone committed to do.',
    task: 'To do',
    state: 'State',
    states: ['To do', 'In progress', 'Done'],
    who: 'Who',
    until: 'Due',
    from: 'Meeting',
    agent: { name: 'Lina', role: 'Draws what follows from meetings' },
    work: {
      name: 'Draw what follows',
      purpose:
        'Read the Notes of the meeting. Write in Decisions what was decided, one line per decision. Create a Task for each commitment made, linked to the meeting, in the State “To do”: who and for when only if the notes say so. First check the Tasks already linked to this meeting, so that none is created twice. Deduce nothing that is not written.',
      result: 'Follow-up drawn',
      summary: 'The decisions and tasks created, and what remains unclear',
    },
    asks: [
      {
        name: 'Say what is late',
        say: 'Which tasks are late, and whose are they? The oldest first.',
      },
      {
        name: 'Prepare the next one',
        say: 'Prepare the next meeting: what was decided and is not done, what must be settled.',
      },
    ],
    home: 'Home',
    byState: 'By state',
    mine: 'My tasks',
    calendar: 'Due dates',
    board: 'Meeting follow-up',
  },
};

const [MEETINGS, TASKS, AGENT] = [part(1), part(2), part(3)];
const HOME = part(31);
const [BY_STATE, MINE, CALENDAR] = [part(11), part(12), part(13)];

export function meetings(locale: 'fr' | 'en'): AppFileInput {
  const t = TEXT[locale];
  return {
    suscito: 1,
    name: t.app,
    about: t.about,
    icon: 'check',
    holder: AGENT,
    models: [
      {
        id: MEETINGS,
        name: t.meetings,
        description: t.meetingsAbout,
        fields: [
          { kind: 'text', key: 'title', label: t.title, required: true },
          { kind: 'date', key: 'day', label: t.day },
          { kind: 'text', key: 'notes', label: t.notes, long: true },
          { kind: 'text', key: 'decisions', label: t.decisions, long: true },
        ],
      },
      {
        id: TASKS,
        name: t.tasks,
        description: t.tasksAbout,
        fields: [
          { kind: 'text', key: 'title', label: t.task, required: true },
          {
            kind: 'choice',
            key: 'state',
            label: t.state,
            options: t.states,
            required: true,
            step: true,
          },
          { kind: 'who', key: 'who', label: t.who },
          { kind: 'date', key: 'until', label: t.until },
          { kind: 'link', key: 'meeting', label: t.from, model: MEETINGS },
        ],
      },
    ],
    agents: [{ id: AGENT, definition: t.agent }],
    attributions: [
      {
        definition: {
          name: t.work.name,
          purpose: t.work.purpose,
          holder: { kind: 'agent', id: AGENT },
          wake: {
            start: {
              on: 'record',
              model: MEETINGS,
              field: 'notes',
              where: [{ field: 'notes', is: 'filled' }],
            },
          },
          result: {
            fact: 'meeting_followed',
            title: t.work.result,
            fields: [
              { kind: 'text', key: 'summary', label: t.work.summary, long: true, required: true },
            ],
          },
        },
      },
    ],
    views: [
      {
        id: BY_STATE,
        view: {
          name: t.byState,
          model: TASKS,
          shape: 'columns',
          by: 'state',
          fields: ['who', 'until'],
        },
      },
      {
        id: MINE,
        view: {
          name: t.mine,
          model: TASKS,
          where: [
            { field: 'who', is: 'equal', value: 'me' },
            { field: 'state', is: 'not', value: t.states[2]! },
          ],
          fields: ['state', 'until', 'meeting'],
        },
      },
      { id: CALENDAR, view: { name: t.calendar, model: TASKS, shape: 'calendar', start: 'until' } },
    ],
    boards: [
      {
        id: HOME,
        name: t.board,
        tiles: [
          { view: MINE, width: 4 },
          { view: BY_STATE, width: 4 },
          { view: CALENDAR, width: 4 },
        ],
      },
    ],
    tasks: t.asks.map((ask, i) => ({ ...ask, id: part(51 + i), model: [TASKS, MEETINGS][i]! })),
    pages: [
      { id: part(41), name: t.home, aim: 'home', board: HOME },
      { id: part(42), name: t.tasks, aim: 'steps', model: TASKS, views: [BY_STATE, MINE] },
      { id: part(43), name: t.calendar, aim: 'calendar', model: TASKS, views: [CALENDAR] },
      { id: part(44), name: t.meetings, aim: 'list', model: MEETINGS },
    ],
  };
}
