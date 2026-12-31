import { date, long, plain, step, table, title, who } from './plain.ts';

export const events = plain({
  fr: {
    name: 'Événements',
    about: 'Dates, lieux et préparatifs. Chaque lundi, un agent dit ce qui n’est pas prêt.',
    icon: 'calendar',
    asks: [
      [
        'Dire ce qui manque encore',
        'Que reste-t-il à préparer pour la prochaine date, et qui s’en occupe ?',
        0,
      ],
      [
        'Proposer les préparatifs',
        'Propose la liste des préparatifs qui manquent pour cette date, et laisse-moi choisir avant de les créer.',
        0,
      ],
      [
        'Dire ce qui est en retard',
        'Quels préparatifs sont en retard ? Le plus ancien d’abord.',
        1,
      ],
    ],
    agent: { name: 'Zoé', role: 'Prépare les événements' },
    tables: [
      {
        name: 'Dates à venir',
        about: 'Ce qui aura lieu, où et avec qui.',
        fields: [
          title('Événement'),
          { kind: 'text', key: 'place', label: 'Lieu' },
          step('Étape', ['Prévu', 'Confirmé', 'Passé', 'Annulé']),
          who('Suivi par'),
          date('day', 'Début'),
          date('end', 'Fin'),
          { kind: 'file', key: 'picture', label: 'Image', pictures: true },
          long('notes', 'Notes'),
        ],
      },
      {
        name: 'Préparatifs',
        about: 'Ce qu’il faut avoir fait avant la date.',
        fields: [
          title('À préparer'),
          { kind: 'link', key: 'event', label: 'Événement', model: table(0) },
          step('Étape', ['À faire', 'Fait']),
          who('Par'),
          date('day', 'Pour le'),
        ],
      },
    ],
    pages: [
      ['Calendrier', 'calendar', 0],
      ['Événements', 'list', 0],
      ['Préparatifs', 'steps', 1],
      ['Images', 'gallery', 0],
    ],
    work: {
      name: 'Dire ce qui n’est pas prêt',
      purpose:
        'Lire les événements des trente prochains jours et leurs préparatifs. Dire, événement par événement, ce qui n’est pas fait, ce qui n’a personne, et ceux qui n’ont aucun préparatif noté. Ne rien changer dans les fiches. Aucun événement à venir : le dire en une phrase.',
      when: 'monday',
      fact: 'events_reviewed',
      title: 'Point sur les événements',
      summary: 'Ce qui n’est pas prêt, événement par événement',
    },
  },
  en: {
    name: 'Events',
    about: 'Dates, places and preparations. Every Monday, an agent says what is not ready.',
    icon: 'calendar',
    asks: [
      [
        'Say what is still missing',
        'What is left to prepare for the next date, and who takes care of it?',
        0,
      ],
      [
        'Propose the preparations',
        'Propose the list of preparations missing for this date, and let me choose before you create them.',
        0,
      ],
      ['Say what is late', 'Which preparations are late? The oldest first.', 1],
    ],
    agent: { name: 'Zoé', role: 'Prepares the events' },
    tables: [
      {
        name: 'Coming dates',
        about: 'What will take place, where and with whom.',
        fields: [
          title('Event'),
          { kind: 'text', key: 'place', label: 'Place' },
          step('Step', ['Planned', 'Confirmed', 'Past', 'Cancelled']),
          who('Followed by'),
          date('day', 'Start'),
          date('end', 'End'),
          { kind: 'file', key: 'picture', label: 'Picture', pictures: true },
          long('notes', 'Notes'),
        ],
      },
      {
        name: 'Preparations',
        about: 'What must be done before the date.',
        fields: [
          title('To prepare'),
          { kind: 'link', key: 'event', label: 'Event', model: table(0) },
          step('Step', ['To do', 'Done']),
          who('By'),
          date('day', 'Due'),
        ],
      },
    ],
    pages: [
      ['Calendar', 'calendar', 0],
      ['Events', 'list', 0],
      ['Preparations', 'steps', 1],
      ['Pictures', 'gallery', 0],
    ],
    work: {
      name: 'Say what is not ready',
      purpose:
        'Read the events of the next thirty days and their preparations. Say, event by event, what is not done, what has nobody, and which have no preparation noted. Change nothing in the records. No event to come: say so in one sentence.',
      when: 'monday',
      fact: 'events_reviewed',
      title: 'Where the events stand',
      summary: 'What is not ready, event by event',
    },
  },
});
