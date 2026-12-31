import { date, long, plain, step, table, title, who } from './plain.ts';

export const projects = plain({
  fr: {
    name: 'Projets et tâches',
    about: 'Qui fait quoi, et pour quand. Chaque lundi, un agent dit ce qui est en retard.',
    icon: 'flag',
    asks: [
      [
        'Dire ce qui bloque',
        'Quelles tâches sont en retard ou n’avancent plus, et de quoi dépendent-elles ? Le plus urgent d’abord.',
        0,
      ],
      [
        'Découper un travail',
        'Découpe ce travail en tâches et laisse-moi choisir avant de les créer : ',
        0,
        true,
      ],
      [
        'Faire le point',
        'Fais le point sur ces projets : ce qui est fait, ce qui reste, ce qui risque de déborder.',
        1,
      ],
    ],
    agent: { name: 'Sacha', role: 'Suit les projets et leurs tâches' },
    tables: [
      {
        name: 'Tâches du projet',
        about: 'Ce qu’il y a à faire, par qui et pour quand.',
        fields: [
          title('Tâche'),
          step('Étape', ['À faire', 'En cours', 'Fait']),
          who('Suivie par'),
          date('start', 'Début'),
          date('day', 'Pour le'),
          { kind: 'link', key: 'project', label: 'Projet', model: table(1) },
          long('notes', 'Notes'),
        ],
      },
      {
        name: 'Liste des projets',
        about: 'Ce que l’on mène, et qui en répond.',
        fields: [
          title('Projet'),
          who('Responsable'),
          date('day', 'Fin prévue'),
          long('aim', 'But'),
        ],
      },
    ],
    pages: [
      ['Accueil', 'home', 0],
      ['Tâches', 'steps', 0],
      ['Planning', 'plan', 0],
      ['Projets', 'list', 1],
    ],
    work: {
      name: 'Dire ce qui est en retard',
      purpose:
        'Lire les tâches qui ne sont pas faites. Dire lesquelles ont passé leur date, lesquelles n’ont ni date ni personne, et ce qui arrive à échéance dans les sept jours. Ne rien changer dans les fiches. S’il n’y a rien à signaler, le dire en une phrase.',
      when: 'monday',
      fact: 'tasks_reviewed',
      title: 'Point sur les tâches',
      summary: 'Ce qui est en retard, ce qui manque, ce qui vient',
    },
  },
  en: {
    name: 'Projects and tasks',
    about: 'Who does what, and for when. Every Monday, an agent says what is late.',
    icon: 'flag',
    asks: [
      [
        'Say what is stuck',
        'Which tasks are late or no longer moving, and what do they depend on? The most urgent first.',
        0,
      ],
      [
        'Split a piece of work',
        'Split this work into tasks and let me choose before you create them: ',
        0,
        true,
      ],
      [
        'Take stock',
        'Take stock of these projects: what is done, what is left, what may overrun.',
        1,
      ],
    ],
    agent: { name: 'Sacha', role: 'Follows projects and their tasks' },
    tables: [
      {
        name: 'Project tasks',
        about: 'What there is to do, by whom and for when.',
        fields: [
          title('Task'),
          step('Step', ['To do', 'In progress', 'Done']),
          who('Followed by'),
          date('start', 'Start'),
          date('day', 'Due'),
          { kind: 'link', key: 'project', label: 'Project', model: table(1) },
          long('notes', 'Notes'),
        ],
      },
      {
        name: 'List of projects',
        about: 'What is under way, and who answers for it.',
        fields: [
          title('Project'),
          who('In charge'),
          date('day', 'Planned end'),
          long('aim', 'Aim'),
        ],
      },
    ],
    pages: [
      ['Home', 'home', 0],
      ['Tasks', 'steps', 0],
      ['Schedule', 'plan', 0],
      ['Projects', 'list', 1],
    ],
    work: {
      name: 'Say what is late',
      purpose:
        'Read the tasks that are not done. Say which are past their date, which have neither date nor person, and what falls due within seven days. Change nothing in the records. If there is nothing to report, say so in one sentence.',
      when: 'monday',
      fact: 'tasks_reviewed',
      title: 'Where the tasks stand',
      summary: 'What is late, what is missing, what comes next',
    },
  },
});
