# Plan · 066-landing

- `apps/server/src/platform/pages.ts` : les types d'image et de vidéo, et la réponse par morceaux.
- `apps/server/src/features/accounts` : `POST /auth/invitation`, un e-mail à Kete, rien dans la base.
- `apps/web/src/features/site` : la page (`landing.tsx`), le film (`film.tsx`), l'essai (`try.tsx`), le chemin
  (`path.tsx`), la porte (`knock.tsx`), leurs textes (`words.*.ts`) et leur style (`landing.css`).
- `apps/web/public/film`, `apps/web/public/shots` : les films, leurs sous-titres, les écrans d'une société fictive.
- Preuves : `apps/server/test/{door,server}.test.ts`, `apps/web/e2e/landing.test.ts`.
