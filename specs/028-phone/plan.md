# Plan

- Module `@kete/push` : les appareils d'une personne et l'envoi chiffré (`web-push` pour le format, l'appel par le
  `fetch` donné, qui n'atteint que le monde). Il ne connaît ni compte ni écran.
- Les clés d'envoi sont tirées de `SECRETS_KEY` : aucun secret de plus à garder.
- `work` : `came_back` dit aussi `answer` ; `said` porte à qui un message s'adresse.
- Serveur : `reach` essaie les appareils, puis l'e-mail. Adresses `/v1/me/devices`.
- Écran : `features/devices`, `public/sw.js`, `public/app.webmanifest`, icônes tirées de `icon.svg`.
- La ligne vivante se ferme quand la page est cachée depuis une minute et reprend quand on revient.
