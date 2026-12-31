# Plan · 035-who-answers

## Données

`0019_who_answers.sql` (module `work`) : `messages.route` (JSON : état, qui, raison, choix possibles),
`cases.lead` (un agent, `none`, ou rien), et `talk_members.follows` disparaît : une discussion où aucun agent ne
suivait tout devient `none`.

## Serveur

- `packages/work/routing.ts` : règles pures (qui est nommé, `@équipe`), ce que chaque agent a reçu, la question
  posée au lecteur, la lecture stricte de sa réponse, l'écriture du choix. Le module ne connaît pas le service : on
  lui donne `reads` et il signale `to_route`.
- `apps/server/src/platform/reader.ts` : le service qui lit, en une réponse JSON tenue par un schéma, avec un temps
  limite. Un autre prend sa place dans les essais.
- `engine.ts` : après l'enregistrement du message, lit hors de la transaction, puis `work.route`. Une erreur, un
  retard ou un plafond du jour atteint donnent l'agent du groupe.
- `POST /cases/:id/lead`, `POST /cases/:id/messages/:message/choose`.
- `telling.ts` : l'agent du groupe apprend que personne n'a reçu de quoi répondre.

## Écrans

- `features/talks/route.tsx` : la ligne sous un message, la carte de choix, la raison au-dessus d'une réponse, le
  mot sous le champ. `members.tsx` : l'agent du groupe et ce que chacun peut répondre.
- `@kete/chat` : une place pour la raison, une pour le mot sous le champ.

## Mesure

`apps/server/bench/who-answers.ts` : les 50 questions, avec le vrai service et le même code que l'application.

Mesuré le 28 décembre 2026 : **47 bonnes sur 50**, et 29 sur 30 pour des questions écrites après le réglage de la
consigne (`unseen`). Aucune erreur ne réveille un mauvais agent : ce sont des demandes que personne ne sait traiter,
prises pour une conversation ; « Demander à … » les rattrape d'un geste. Une lecture prend 0,5 s la moitié du temps,
0,6 s neuf fois sur dix, et lit environ 830 jetons pour en écrire 30.
