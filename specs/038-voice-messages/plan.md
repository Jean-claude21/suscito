# Plan · 038-voice-messages

## Données (`0022_voice.sql`, module `work`)

| Colonne           | Sens                                                                             |
| ----------------- | -------------------------------------------------------------------------------- |
| `messages.spoken` | Le fichier du vocal et sa durée. Son texte est le texte du message               |
| `runs.summary`    | D'un appel : ce qui a été dit, et ce qui reste à faire. Écrit une fois, à la fin |

## Serveur

- `/dictate` : `{ keep: true }` à la place de `{ end: true }` garde le son comme fichier et rend `{ text, file }`.
- `POST /talks` et `/cases/:id/say` : `spoken`, l'un des fichiers joints ; le serveur vérifie que c'est un son de qui
  l'envoie et calcule la durée.
- `POST /cases/:id/messages/:message/sound` : lu à voix haute, envoyé à mesure qu'il est dit. Rien n'est gardé.
- `platform/voice.ts` : `speak`. `aloud.ts` : ce qui se dit d'un texte mis en forme.
- `features/calls/summary.ts` : à la fin d'un appel, le petit modèle lit ce qui a été dit et rend des lignes.
- `/files/:id` répond à une demande partielle.

## Écrans

- `@kete/chat` : « Envoyer » pendant que l'on parle, `Spoken` (lire un vocal).
- `features/calls/` : `listen` (écouter un message), résumé sous `Called`.
