import type { Field } from '@kete/base';

/** How what is made here is named before a person names it otherwise. */
export const WORDS = {
  fr: {
    name: 'Nom',
    step: 'Étape',
    steps: ['À faire', 'En cours', 'Fait'],
    who: 'Suivi par',
    day: 'Date',
    all: (name: string) => `${name}, au total`,
    by: (name: string, f: Field) => `${name} par ${f.label.toLowerCase()}`,
    sum: (f: Field) => f.label,
    month: (name: string) => `${name}, mois par mois`,
  },
  en: {
    name: 'Name',
    step: 'Step',
    steps: ['To do', 'In progress', 'Done'],
    who: 'Followed by',
    day: 'Date',
    all: (name: string) => `${name}, in total`,
    by: (name: string, f: Field) => `${name} by ${f.label.toLowerCase()}`,
    sum: (f: Field) => f.label,
    month: (name: string) => `${name}, month by month`,
  },
};
export type Locale = keyof typeof WORDS;
