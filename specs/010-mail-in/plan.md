# Plan

- `platform/mail-in.ts` : une prise (`MailIn`) et le service choisi derrière : signature, lecture du contenu, pièces.
- `features/messages` : `mail.ts` (de l'e-mail au message), `receive` reçoit aussi des fichiers ; `/in/mail`.
- `companies.mail_box` : la partie avant le @, unique. `Mail.replyTo` à l'envoi.
- `html-to-text` pour lire un e-mail écrit en HTML.
- Écran : dans Connexions, la même partie que l'adresse web des messages, déplacée dans `features/messages`.
- Réglages : `MAIL_IN_DOMAIN`, `MAIL_IN_SECRET`, `MAIL_IN_KEY`.
