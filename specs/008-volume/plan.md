# Plan : 008-volume

## `agents`

- `start(program)` lance un programme et fait les présentations. `runPass({ ready })` s'en sert, ou en
  lance un. Un programme lancé ne reçoit la porte et la consigne qu'avec le travail.

## `apps/machine`

- Après un travail, le même programme est préparé pour le suivant, dix minutes au plus.
- `job.aloud` : le texte déjà écrit part au serveur, au plus deux fois par seconde, jamais deux à la fois.

## `work`

- `tools.brief(tx, now, jour, langue)` : la consigne, et pour une discussion ce que `read_case` et
  `describe_models` auraient donné. Une discussion qui porte un fait du dehors garde la lecture par outil.
- `isAloud(now)` : une discussion où l'agent doit répondre.

## Serveur

- À la prise du travail, le serveur retient en mémoire qui voit la discussion. `POST
/machine/runs/:id/said` parle à ces personnes sur la ligne ouverte, sans toucher la base, sauf pour
  reconnaître la machine.

## Écrans

- `chat` : `Working.said`, le texte en cours sous le visage de l'agent.
- Barre de gauche en groupes ; `styles/` découpé par fonctionnalité, dans le même ordre.
