import {
  auto,
  by,
  comes,
  date,
  guest,
  inWords,
  light,
  type Light,
  type Locale,
  number,
  type Opened,
  own,
  step,
  text,
  title,
  who,
} from '../kit.ts';
import { NOE, WELCOME, KITCHEN, people as whoIsThere } from './people.ts';
import { words } from './words.ts';

/** Those who help and those who give. */
export function help(locale: Locale) {
  const t = inWords(locale);
  const { stepName, followed, toFind, promised, received, thanked, kinds, names } = words(locale);
  const people = whoIsThere(locale);
  const app = (a: Light, opened: Opened) => light(a, people, opened, locale);
  const volunteers = app(
    {
      name: t('Bénévoles', 'Volunteers'),
      about: t('Qui peut aider, pour quoi et quand.', 'Who can help, with what and when.'),
      icon: 'users',
      holder: NOE,
      tables: [
        {
          name: t('Les bénévoles', 'The volunteers'),
          about: t(
            'Chaque personne qui aide, et ce qu’elle aime faire.',
            'Each person who helps, and what they like to do.',
          ),
          fields: [
            title(t('Nom', 'Name')),
            text('email', t('E-mail', 'Email'), { format: 'email' }),
            text('phone', t('Téléphone', 'Phone'), { format: 'phone' }),
            {
              kind: 'choice',
              key: 'helps',
              label: t('Aide pour', 'Helps with'),
              options: t(
                ['La cuisine', 'Les tournées', 'L’accueil'],
                ['Cooking', 'Rounds', 'Welcome'],
              ),
              multiple: true,
            },
            { kind: 'choice', key: 'kind', label: t('Vient', 'Comes'), options: kinds },
            date('day', t('Prochaine présence', 'Next here on')),
          ],
        },
      ],
      asks: [
        [
          t('Dire qui manque cette semaine', 'Say who is missing this week'),
          t(
            'Qui vient cette semaine, pour quoi, et pour quel jour manque-t-il quelqu’un ?',
            'Who comes this week, for what, and for which day is someone missing?',
          ),
          0,
        ],
      ],
      pages: [
        { name: t('Bénévoles', 'Volunteers'), aim: 'list', table: 0 },
        { name: t('Présences', 'Who is here'), aim: 'calendar', table: 0 },
      ],
    },
    { [WELCOME]: 'write', [KITCHEN]: 'read' },
  );

  const gifts = app(
    {
      name: t('Dons', 'Gifts'),
      about: t(
        'Qui donne, ce qui est promis, et le merci envoyé.',
        'Who gives, what is promised, and the thanks sent.',
      ),
      icon: 'flag',
      holder: NOE,
      tables: [
        {
          name: t('Les dons', 'The gifts'),
          about: t('De la promesse au merci.', 'From the promise to the thanks.'),
          fields: [
            title(t('Don', 'Gift')),
            step(stepName, [promised!, received!, thanked]),
            text('from', t('De la part de', 'From')),
            text('email', t('E-mail', 'Email'), { format: 'email' }),
            number('quantity', t('Quantité', 'Quantity'), { min: 0 }),
            text('unit', t('Unité', 'Unit')),
            date('day', t('Pour le', 'For')),
            who(followed),
          ],
        },
      ],
      guests: [
        {
          id: guest(1),
          name: names.needs,
          fields: [
            title(t('Denrée', 'Food')),
            step(stepName, [toFind!, promised!, received!]),
            number('quantity', t('Quantité', 'Quantity')),
            text('unit', t('Unité', 'Unit')),
            text('from', t('Donnée ou vendue par', 'Given or sold by')),
          ],
        },
      ],
      steps: [
        auto(t('Ajouter aux denrées', 'Add to the food'), 'gift_added', comes(own(1), received!), {
          kind: 'make',
          model: guest(1),
          // It may be there already, promised under another name.
          agree: true,
          values: {
            title: { read: 'title' },
            step: { value: received! },
            quantity: { read: 'quantity' },
            unit: { read: 'unit' },
            from: { read: 'from' },
          },
        }),
        by(NOE, {
          name: t('Préparer le merci', 'Prepare the thanks'),
          purpose: t(
            'Le don est arrivé. Écrire à qui l’a donné un merci court et sincère, qui nomme ce qu’il a donné. Ne demander rien d’autre, ne rien promettre, ne nommer aucune personne servie. Demander l’envoi à son adresse : une personne relit et décide. Sans adresse, ne rien envoyer, et le dire.',
            'The gift has arrived. Write to whoever gave it a short and sincere thank-you that names what they gave. Ask for nothing else, promise nothing, name none of the people served. Ask to send it to their address: a person reads it and decides. Without an address, send nothing, and say so.',
          ),
          wake: comes(own(1), received!),
          fact: 'thanks_ready',
          gives: t('Ce qui a été préparé, en une phrase', 'What was prepared, in one sentence'),
          team: WELCOME,
        }),
        auto(
          t('Noter le merci', 'Note the thanks'),
          'thanks_noted',
          { facts: ['thanks_ready', 'send_message_done'], mode: 'all' },
          { kind: 'change', values: { step: { value: thanked } } },
        ),
      ],
      asks: [
        [
          t('Dire à qui redemander', 'Say whom to ask again'),
          t(
            'Qui a déjà donné, et n’a rien promis depuis longtemps ?',
            'Who has given before, and has promised nothing for a long time?',
          ),
          0,
        ],
      ],
      pages: [{ name: t('Dons', 'Gifts'), aim: 'steps', table: 0 }],
    },
    { [WELCOME]: 'write', [KITCHEN]: 'read' },
  );

  return { volunteers, gifts };
}
