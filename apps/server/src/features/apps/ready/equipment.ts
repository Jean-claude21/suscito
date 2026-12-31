import { date, long, plain, step, title } from './plain.ts';

export const equipment = plain({
  fr: {
    name: 'Matériel',
    about: 'Ce que l’on possède, et son état. Un entretien à faire se voit avant la panne.',
    icon: 'box',
    asks: [
      [
        'Dire ce qui revient bientôt',
        'Quels équipements ont un entretien à prévoir dans les trente jours, ou en retard ? Le plus urgent d’abord.',
        0,
      ],
      ['Noter une panne', 'Note une panne sur cet équipement : ', 0, true],
    ],
    agent: { name: 'Noé', role: 'Suit le matériel et ses entretiens' },
    tables: [
      {
        name: 'Équipements',
        about: 'Chaque objet que l’on garde en état.',
        fields: [
          title('Équipement'),
          { kind: 'serial', key: 'number', label: 'Numéro', prefix: 'EQ-' },
          step('État', ['En service', 'À entretenir', 'Hors service']),
          { kind: 'who', key: 'who', label: 'Confié à' },
          date('day', 'Prochain entretien'),
          { kind: 'file', key: 'picture', label: 'Photo', pictures: true },
          long('notes', 'À savoir'),
        ],
      },
    ],
    pages: [
      ['Matériel', 'steps', 0],
      ['Entretiens', 'calendar', 0],
      ['Photos', 'gallery', 0],
      ['Liste', 'list', 0],
    ],
    work: {
      name: 'Annoncer les entretiens',
      purpose:
        'Lire les équipements en service. Dire lesquels ont un entretien dépassé ou prévu dans les trente jours, avec la personne à qui ils sont confiés. Dire aussi ceux qui n’ont pas de date d’entretien. Ne rien changer dans les fiches. Rien à signaler : le dire en une phrase.',
      when: 'monday',
      fact: 'equipment_reviewed',
      title: 'Point sur le matériel',
      summary: 'Les entretiens dépassés, ceux qui viennent, ceux sans date',
    },
  },
  en: {
    name: 'Equipment',
    about: 'What one owns, and its state. Maintenance is seen before the breakdown.',
    icon: 'box',
    asks: [
      [
        'Say what is due soon',
        'Which equipment has maintenance due within thirty days, or late? The most urgent first.',
        0,
      ],
      ['Note a breakdown', 'Note a breakdown on this equipment: ', 0, true],
    ],
    agent: { name: 'Noé', role: 'Follows equipment and its maintenance' },
    tables: [
      {
        name: 'Equipment',
        about: 'Each object one keeps in order.',
        fields: [
          title('Item'),
          { kind: 'serial', key: 'number', label: 'Number', prefix: 'EQ-' },
          step('State', ['In service', 'To maintain', 'Out of service']),
          { kind: 'who', key: 'who', label: 'Entrusted to' },
          date('day', 'Next maintenance'),
          { kind: 'file', key: 'picture', label: 'Photo', pictures: true },
          long('notes', 'Good to know'),
        ],
      },
    ],
    pages: [
      ['Equipment', 'steps', 0],
      ['Maintenance', 'calendar', 0],
      ['Photos', 'gallery', 0],
      ['List', 'list', 0],
    ],
    work: {
      name: 'Announce maintenance',
      purpose:
        'Read the equipment in service. Say which are past their maintenance or due within thirty days, with the person they are entrusted to. Say also which have no maintenance date. Change nothing in the records. Nothing to report: say so in one sentence.',
      when: 'monday',
      fact: 'equipment_reviewed',
      title: 'Where the equipment stands',
      summary: 'Maintenance past, coming, and without a date',
    },
  },
});
