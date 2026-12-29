# Plan · 057-public-form

- `apps/server/migrations/0017_forms.sql` : une ligne par page ouverte (`page`, `token`, `open`, ce que l'on a choisi, combien
  reçues, la dernière). Droits de la base comme les autres tables.
- `packages/base` : une source de plus, `sent` (envoyé du dehors) ; une écriture faite par `via: 'form'` garde cette source.
- `packages/work` : une fiche née d'un formulaire fait un fait venu du dehors ; la consigne des agents nomme la source `sent`.
- `apps/server/src/features/forms` : `shape.ts` (ce que l'on choisit, ce que l'on peut proposer, ce qui manque), `forms.ts`
  (ranger, trouver par lien, recevoir), `routes.ts` (dedans et dehors). Le droit donné à une réponse est celui d'écrire une fiche
  de cette table, avec tous les autres champs cachés : les refus ne peuvent rien nommer d'autre.
- `platform/pace.ts` : le compteur déjà utilisé pour les messages, rendu commun.
- `apps/web/src/features/forms` : `public.tsx` (la page du dehors), `settings.tsx` (la fenêtre), `list.tsx` (Administration).
- Pages légales : ce que deviennent les réponses, dans les deux langues.
