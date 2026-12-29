import { date, long, plain, step, title, who } from './plain.ts';

export const spending = plain({
  fr: {
    name: 'Dépenses',
    about:
      'Une dépense se demande, s’accepte, puis se règle. Un agent vérifie qu’il ne manque rien.',
    icon: 'file',
    asks: [
      [
        'Dire ce qui attend',
        'Quelles demandes attendent une réponse, et pour quel montant en tout ?',
        0,
      ],
      [
        'Résumer le mois',
        'Résume les dépenses de ce mois : le total, les plus grosses, ce qui sort de l’habitude.',
        0,
      ],
    ],
    agent: { name: 'Hugo', role: 'Vérifie les demandes de dépense' },
    tables: [
      {
        name: 'Demandes de dépense',
        about: 'Ce que l’on veut dépenser, et où en est la demande.',
        fields: [
          title('Dépense'),
          { kind: 'money', key: 'amount', label: 'Montant', required: true },
          step('Étape', ['Demandée', 'Acceptée', 'Réglée', 'Refusée']),
          who('Demandée par'),
          date('day', 'Date'),
          long('why', 'À quoi elle sert'),
          { kind: 'file', key: 'receipt', label: 'Justificatif' },
          long('remark', 'Remarque'),
        ],
      },
    ],
    pages: [
      ['Accueil', 'home', 0],
      ['Dépenses', 'list', 0],
      ['Demander', 'form', 0],
      ['Résultats', 'results', 0],
    ],
    work: {
      name: 'Vérifier une demande',
      purpose:
        'Lire la demande. Vérifier que l’on comprend à quoi elle sert, que le montant est là, et qu’une demande semblable n’existe pas déjà. Écrire dans Remarque ce qui manque ou ce qui étonne, en une ou deux phrases ; rien à dire : ne rien écrire. Ne jamais changer l’Étape : une personne décide.',
      when: { field: 'step', value: 'Demandée' },
      fact: 'spending_checked',
      title: 'Demande vérifiée',
      summary: 'Ce qui manque, ou que tout y est',
    },
  },
  en: {
    name: 'Spending',
    about:
      'An expense is asked for, accepted, then settled. An agent checks that nothing is missing.',
    icon: 'file',
    asks: [
      ['Say what is waiting', 'Which requests wait for an answer, and for what amount in all?', 0],
      [
        'Sum up the month',
        'Sum up this month’s spending: the total, the largest, what is out of the ordinary.',
        0,
      ],
    ],
    agent: { name: 'Hugo', role: 'Checks what is asked to be spent' },
    tables: [
      {
        name: 'Spending requests',
        about: 'What one wants to spend, and where the request stands.',
        fields: [
          title('Expense'),
          { kind: 'money', key: 'amount', label: 'Amount', required: true },
          step('Step', ['Asked', 'Accepted', 'Settled', 'Refused']),
          who('Asked by'),
          date('day', 'Date'),
          long('why', 'What it is for'),
          { kind: 'file', key: 'receipt', label: 'Receipt' },
          long('remark', 'Remark'),
        ],
      },
    ],
    pages: [
      ['Home', 'home', 0],
      ['Spending', 'list', 0],
      ['Ask', 'form', 0],
      ['Results', 'results', 0],
    ],
    work: {
      name: 'Check a request',
      purpose:
        'Read the request. Check that one understands what it is for, that the amount is there, and that no similar request exists already. Write in Remark what is missing or surprising, in one or two sentences; nothing to say: write nothing. Never change the Step: a person decides.',
      when: { field: 'step', value: 'Asked' },
      fact: 'spending_checked',
      title: 'Request checked',
      summary: 'What is missing, or that all is there',
    },
  },
});
