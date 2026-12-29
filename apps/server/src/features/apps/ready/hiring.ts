import { date, long, plain, step, table, title, who } from './plain.ts';

export const hiring = plain({
  fr: {
    name: 'Recrutement',
    about:
      'De la candidature à l’arrivée. Un agent résume chaque candidature ; une personne décide.',
    icon: 'users',
    asks: [
      [
        'Comparer les candidatures',
        'Compare ces candidatures : ce que chacune apporte, ce qui manque pour en juger. Ne choisis pas à ma place.',
        0,
      ],
      [
        'Préparer les questions',
        'Propose cinq questions à poser à cette personne, d’après sa fiche.',
        0,
      ],
    ],
    agent: { name: 'Alix', role: 'Résume les candidatures' },
    tables: [
      {
        name: 'Candidatures',
        about: 'Qui a répondu, pour quel poste, et où cela en est.',
        fields: [
          title('Nom'),
          { kind: 'link', key: 'post', label: 'Poste', model: table(1) },
          step('Étape', ['Reçue', 'Entretien', 'Proposition', 'Arrivée', 'Sans suite']),
          who('Suivie par'),
          { kind: 'text', key: 'email', label: 'E-mail', format: 'email' },
          { kind: 'date', key: 'meeting', label: 'Entretien le', time: true },
          { kind: 'file', key: 'documents', label: 'Documents', multiple: true },
          long('summary', 'Résumé'),
          long('notes', 'Notes d’entretien'),
        ],
      },
      {
        name: 'Postes ouverts',
        about: 'Ce que l’on cherche, et ce qui compte.',
        fields: [title('Poste'), long('need', 'Ce qui est attendu'), date('day', 'Pour le')],
      },
    ],
    pages: [
      ['Candidatures', 'steps', 0],
      ['Entretiens', 'calendar', 0],
      ['Toutes', 'list', 0],
      ['Postes', 'list', 1],
    ],
    work: {
      name: 'Résumer une candidature',
      purpose:
        'Lire la candidature, ses documents et le poste. Écrire dans Résumé, en cinq lignes au plus : ce que la personne a fait qui répond à ce qui est attendu, et ce que ses documents ne disent pas. Ne juger ni son âge, ni son origine, ni rien d’étranger au poste. Ne donner ni note ni avis, et ne jamais changer l’Étape : une personne décide.',
      when: { field: 'step', value: 'Reçue' },
      fact: 'application_read',
      title: 'Candidature résumée',
      summary: 'Ce qui est écrit, et ce qu’il faudra demander',
    },
  },
  en: {
    name: 'Hiring',
    about: 'From application to first day. An agent sums up each application; a person decides.',
    icon: 'users',
    asks: [
      [
        'Compare the applications',
        'Compare these applications: what each one brings, what is missing to judge. Do not choose for me.',
        0,
      ],
      ['Prepare the questions', 'Propose five questions to ask this person, from their record.', 0],
    ],
    agent: { name: 'Alix', role: 'Sums up applications' },
    tables: [
      {
        name: 'Applications',
        about: 'Who answered, for which position, and where it stands.',
        fields: [
          title('Name'),
          { kind: 'link', key: 'post', label: 'Position', model: table(1) },
          step('Step', ['Received', 'Interview', 'Offer', 'Joined', 'Closed']),
          who('Followed by'),
          { kind: 'text', key: 'email', label: 'E-mail', format: 'email' },
          { kind: 'date', key: 'meeting', label: 'Interview on', time: true },
          { kind: 'file', key: 'documents', label: 'Documents', multiple: true },
          long('summary', 'Summary'),
          long('notes', 'Interview notes'),
        ],
      },
      {
        name: 'Open positions',
        about: 'What is looked for, and what matters.',
        fields: [title('Position'), long('need', 'What is expected'), date('day', 'By')],
      },
    ],
    pages: [
      ['Applications', 'steps', 0],
      ['Interviews', 'calendar', 0],
      ['All', 'list', 0],
      ['Positions', 'list', 1],
    ],
    work: {
      name: 'Sum up an application',
      purpose:
        'Read the application, its documents and the position. Write in Summary, in five lines at most: what the person did that answers what is expected, and what their documents do not say. Judge neither age, nor origin, nor anything foreign to the position. Give neither mark nor opinion, and never change the Step: a person decides.',
      when: { field: 'step', value: 'Received' },
      fact: 'application_read',
      title: 'Application summed up',
      summary: 'What is written, and what will have to be asked',
    },
  },
});
