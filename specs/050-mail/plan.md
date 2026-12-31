# Plan · 050-mail

## Dans le moteur (`packages/work`), de façon générale

- `cases.aside` : ce qui a été écarté, pourquoi, par qui, et si l'on y est revenu. `setAside`,
  `takeUp`, `seenAside`. Une matière écartée se ferme, et ne figure plus dans les listes.
- `within(tx, case)` : ce que l'application resserre dans une matière. `access` abaisse ce que
  l'agent peut écrire ; `right(name, input)` donne au plus ce droit, et `just` la seule façon permise.
- `openCase({ quiet })` : une matière qui ne réveille personne.

## Dans l'application

- `mail_boxes` : une ligne par adresse reliée, sécurité par ligne forcée. `companies.mail_box` s'en va
  (la réception n'a jamais été ouverte).
- `features/messages/boxes.ts` (relier, essayer, régler, couper), `rules.ts` (ce que les réglages
  permettent), `inbox.ts` (la liste), `tools.ts` (`set_aside`, et ce que l'agent lit des règles).
- Le lecteur est une attribution ordinaire, réveillée par un message dont `box` est cette adresse.
- Le fait `message` porte `box`. `replyTo` : l'adresse de la personne.
- Ventes : la relance demande l'envoi, puis l'étape note la date quand le message est parti.

## À l'écran

- `features/messages/` : adresses reliées, trois étapes, réglages ; liste et page du courrier.
- `menu/in-talks.tsx` : l'onglet.

## Risques

- Un message transféré peut porter en `to` l'adresse d'origine : on lit d'abord `received_for`.
- Boucles : rien de ce que Suscito envoie n'entre ; un message automatique ne reçoit jamais de réponse
  sans une personne.
- Un nom d'expéditeur peut contenir une autre adresse : on ne compare que l'adresse elle-même.
