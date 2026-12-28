# Plan · 037-complete-messages

## Données (`0021_messages.sql`, module `work`)

| Colonne              | Sens                                                               |
| -------------------- | ------------------------------------------------------------------ |
| `messages.records`   | Les fiches jointes, cinq au plus. Leur nom n'est jamais recopié    |
| `messages.edited_at` | Modifié, et quand. L'ancien texte n'est pas gardé                  |
| `messages.gone_at`   | Supprimé : texte, pièce, vote, épingle, signes et fichiers effacés |
| `runs.stopped`       | Qui a arrêté l'agent, et quand ; le passage est `dropped`          |

## Moteur et serveur

- `packages/work/mending.ts` : `edit`, `remove`, `stop`. `waking.ts` : appeler seulement qui est nommé en plus.
- `reading.ts`, `threads.ts` : un message supprimé ne se lit que s'il porte un fil.
- `telling.ts` : l'agent lit les fiches jointes qu'il peut lire, et « corrigé depuis ».
- Signal `run.stopped` → l'ordinateur reçoit `stop:<run>` et tue le programme ; il rend ce qui était écrit, dit avec
  « Arrêté par ». Un ancien programme qui l'ignore finit seul, et ce qu'il dit n'est pas montré.
- Routes : `PUT …/messages/:message/text`, `DELETE …/messages/:message`, `POST /cases/:id/runs/:run/stop`.

## Écrans

- `@kete/ui` : `Menu`, `Markdown` avec les noms appelés et les retours à la ligne.
- `@kete/chat` : « + » de la zone, choses jointes, Ctrl B et Ctrl I, écriture sur place, bouton « Arrêter ».
- `features/talks/` : `joined` (chercher et montrer une fiche), `mending` (modifier, supprimer).
