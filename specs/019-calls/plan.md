# Comment

- **Un appel est un passage** (`runs.call`) : l'agent, ses outils et ses droits sont relus à chaque geste,
  comme à l'écrit. Aucune machine ne peut le prendre. Il finit toujours, même perdu, sans être refait.
- **La voix passe par notre serveur.** Le navigateur ouvre une ligne chez nous, et nous en ouvrons une
  chez le fournisseur. La clé, les consignes et les outils ne quittent pas le serveur, et ce que
  l'agent a dit ne peut pas être inventé par une page. Le fournisseur tient dans un seul fichier de
  l'application (`platform/voice.ts`) ; les essais en branchent un faux.
- **Ligne** : son brut dans les deux sens, 16 kHz à l'aller, 24 kHz au retour ; le reste en JSON.
- **Serveur** : `features/calls`. **Moteur** : `packages/work/calls.ts`. **Écran** : `features/calls`, une
  barre en haut de la page, la même partout ; la discussion et le reste bougent dessous.
- **Outil de plus pendant un appel** : `open_on_screen`. En moins : `ask_person`, qui arrête un passage.
- **Minutes** : une ligne par usage (`voice_uses`), additionnée sur vingt-quatre heures.
- **Bibliothèque** : `ws`, demandée par `@hono/node-server` pour les lignes à deux sens.
