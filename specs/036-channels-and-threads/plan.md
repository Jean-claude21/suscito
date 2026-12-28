# Plan · 036-channels-and-threads

## Données (`0020_channels.sql`, module `work`)

| Table ou colonne                                                              | Sens                                                                                       |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `cases.project_id`                                                            | La discussion d'un projet, une seule, comme `team_id`                                      |
| `cases.channel` (`talk`, `news`, `private`), `about`, `of_team`, `of_project` | Un canal, son sujet et sa place                                                            |
| `talk_members.home`                                                           | Présent parce qu'il est de l'équipe, du projet ou de l'entreprise ; un invité ne l'est pas |
| `messages.thread`, `runs.thread`                                              | Le message dont on suit le fil                                                             |
| `messages.pinned`                                                             | Qui l'a épinglé, et quand                                                                  |
| `messages.vote`                                                               | La question, les choix, la décision                                                        |
| `marks`                                                                       | Une réaction ou un avis : le message, qui, quoi. RLS par le message                        |

Lire reste « être membre », comme en 032 : aucune règle d'accès nouvelle. Une seule fonction, `follow`, met les
membres à jour depuis l'équipe, le projet ou l'entreprise.

## Serveur

- `packages/work/channels.ts` : ouvrir, régler, suivre. `marks.ts` : réagir, épingler, voter, conclure.
  `finding.ts` : chercher.
- `waking.ts` : un fil est lu pour lui-même, un réveil par fil ; rien dans les annonces.
- `telling.ts` : l'agent lit le fil d'abord, les réactions, les votes. Outils `start_vote`, `cast_vote`.
- Routes sous `/channels`, `/cases/:id/messages/:message/…`, `/messages`.

## Écrans

- `@kete/chat` : une place pour les gestes d'un message, une pour ce qui est dessous, la ligne « nouveaux ».
- `features/talks/` : `channel-form`, `thread`, `marks`, `vote`, `find`. Le fil est un panneau, `?thread=`.
- `features/menu/in-talks.tsx` : les canaux sous leur équipe ou leur projet.
