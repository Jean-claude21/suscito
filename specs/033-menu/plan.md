# Plan · 033-menu

## Serveur

- `0011_pins.sql` : `pins (space_id, account_id, kind, target, created_at)`, clé sur les quatre premiers, RLS.
  Une ligne par épinglé : deux onglets n'écrasent rien. Un verrou par personne tient la limite de dix.
- `features/menu` : `GET /menu` rend les applications avec leurs tables et tableaux **ouverts à la personne**, et
  ses épinglés encore là (`kind`, `id`) ; `PUT` et `DELETE /menu/pins/:kind/:id`. Un épinglé inconnu ou fermé
  n'est pas rendu, mais reste gardé.
- Les événements : une personne qui épingle prévient ses autres écrans (`user:<id>`), sans rien interroger.

## Écrans

- `features/menu` : `places.ts` (quel endroit, quelle dernière page), `first-bar.tsx`, `second-bar.tsx`, une
  partie par endroit (`in-talks.tsx`, `in-apps.tsx`, `in-company.tsx`, `in-admin.tsx`), `dock.tsx`, `pins.ts`.
- `shell.tsx` ne garde que le cadre ; la recherche part dans `features/search`.
- `/apps`, `/company` et `/administration` : au bureau, la première page de l'endroit ; au téléphone, sa liste.
- La liste de `Talks` devient la partie « Discussions » de la seconde barre.
- L'administration prend sa page dans l'adresse (`?show=rights`).

## Risques

| Risque                                             | Réponse                                                                 |
| -------------------------------------------------- | ----------------------------------------------------------------------- |
| Perdre une page en route                           | Le tableau « ce qui change de place », essayé ligne par ligne           |
| Deux barres trop larges à 1024                     | 180 et 220 ; la seconde se replie seule quand un panneau s'ouvre à côté |
| Les essais au navigateur passent par l'ancien menu | Une seule aide `goTo(page, …)` dans la scène, reprise partout           |
