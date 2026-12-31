# Plan · 032-rights

## Une règle, un seul endroit

- `packages/base` reçoit déjà un `Access`. Il gagne `me`, `rest` (ce qui vaut pour un modèle non cité) et `own`
  (« ses fiches seulement »). `narrow(a, b)` donne ce que deux accès ont en commun.
- La question « cette fiche est-elle à portée ? » est une fonction SQL, `kete_reaches(reach, modèle, valeurs,
auteur)`. La base l'appelle avec l'accès reçu ; les politiques et les requêtes hors de la base l'appellent
  avec `kete_reach()`, posé avec la personne qui regarde. Une seule écriture de la règle.
- `records.made_by` : l'auteur, repris de l'historique pour l'existant.
- Les contrôles internes (unicité, numéros, règles) voient tout : ils refusent sans nommer ce qui est caché.

## Qui a quel droit

- `apps/server/src/features/rights` : la table `rights` (qui, page, niveau), le calcul de l'accès d'une ou de
  plusieurs personnes en une requête, l'explication, les demandes. Les modules n'en savent rien.
- L'accès est calculé une fois par requête, à l'entrée de l'entreprise.
- `inSpace` pose tous ses réglages en une seule requête au lieu d'une par réglage.

## Les agents

- `work` reçoit deux fonctions de l'application : `accessOf(personnes)` et `limitOf(agent)`. `current()` en
  tire `now.access`, seul accès lu par les outils.
- Dans une conversation à plusieurs, chaque lecture note les modèles touchés. Si une personne présente les voit
  moins bien, le passage change de conversation à cet instant : tout ce qui suit (texte, tableau, fichier,
  question) part en privé. Le message laissé au groupe porte `aside`, sans texte.

## Écrans

- Administration, « Droits » : les pages et leur niveau pour tous ; une page ouvre équipes et personnes.
- Fiche d'une personne : ce qu'elle voit, par quelle règle ; « Voir comme ».
- Page fermée, demande à décider, carte « réponse en privé ».
- Les gestes interdits ne sont pas montrés.

## Risques

| Risque                                 | Parade                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------- |
| Un chemin de lecture oublié            | Un essai parcourt chaque adresse qui rend une fiche, avec un accès réduit |
| Un agent lit puis parle dans le groupe | Le passage est déplacé avant que l'outil réponde                          |
| Une requête de plus par appel          | Réglages réunis en une requête : le total baisse                          |
