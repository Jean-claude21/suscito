# Feuille de route de Suscito

Écrite le 25 décembre 2026, **après** les specs 001 à 005 : jusque-là, l'ordre n'était écrit nulle part.
À partir de 006, chaque spec suit la méthode de la [constitution](../.specify/memory/constitution.md).

020 et 021 passent avant 006, à la demande de l'auteur : elles gardent leur numéro.

✅ dans `staging` · 🔨 en cours · ⏳ à faire. Rien n'est encore en production.

Le 26 décembre 2026, l'ordre a changé : les modules génériques et la refonte passent devant. L'ordre
à suivre est celui de la dernière partie.

## P0 · Le moteur

| Spec                                         | Ce que cela apporte                                                   | État |
| -------------------------------------------- | --------------------------------------------------------------------- | ---- |
| [001 base](../specs/001-base/spec.md)        | Modèles, fiches, sources, historique qui s'annule                     | ✅   |
| [002 work](../specs/002-work/spec.md)        | Attributions, dossiers, faits qui réveillent, accords                 | ✅   |
| [003 server](../specs/003-server/spec.md)    | Comptes, entreprises, rôles, arrivée des messages, machine, porte MCP | ✅   |
| [004 agent](../specs/004-real-agent/spec.md) | La boucle entière avec un vrai agent                                  | ✅   |

## P1 · Les écrans

| Spec                                | Ce que cela apporte                                                              | État |
| ----------------------------------- | -------------------------------------------------------------------------------- | ---- |
| [005 web](../specs/005-web/spec.md) | Aujourd'hui, discussions, dossiers, schéma, base, agents, comptes, pages légales | ✅   |

## P2 · Pour de vrai

| Spec                                                  | Ce que cela apporte                                                                                                                             | État |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [020 any-agent](../specs/020-any-agent/spec.md)       | N'importe quel programme ACP : Antigravity et Codex éprouvés, plusieurs abonnements à la suite                                                  | ✅   |
| [021 base-diagram](../specs/021-base-diagram/spec.md) | Le diagramme de la base : les modèles, leurs champs, leurs liens                                                                                | ✅   |
| [006 online](../specs/006-online/spec.md)             | Staging en ligne, vrais e-mails, mise à jour à chaque fusion                                                                                    | ✅   |
| [007 places](../specs/007-places/spec.md)             | Où pensent les agents : ordinateur, serveur de la personne, ou sandbox fournie. Plusieurs machines par personne, un abonnement choisi par agent | 🔨   |
| [008 volume](../specs/008-volume/spec.md)             | Une réponse qui commence vite et se lit pendant qu\'elle s\'écrit ; trente messages avec un vrai agent, et le taux de réussite mesuré           | ✅   |

## P3 · Relier

| Spec                                                      | Ce que cela apporte                                                                                       | État |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---- |
| [009 outside-access](../specs/009-outside-access/spec.md) | Une autre IA travaille dans Suscito par MCP, avec ses droits et sa trace                                  | ✅   |
| [010 mail-in](../specs/010-mail-in/spec.md)               | Une adresse e-mail à soi fait entrer les messages                                                         | 🔨   |
| [011 channels](../specs/011-channels/spec.md)             | Être prévenu ailleurs que par e-mail, choisir quoi et quand                                               | ✅   |
| [012 tools](../specs/012-tools/spec.md)                   | Chacun relie ses services (notes, tâches, boutique) par MCP ; un agent y lit, et demande avant d'y écrire | ✅   |

## P4 · Mieux travailler ensemble

| Spec                                                      | Ce que cela apporte                                                                                                                                                                                    | État |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| [013 rich-talk](../specs/013-rich-talk/spec.md)           | Module `files` (images, documents, lus et écrits par les agents) et module `ui` : une discussion avec fichiers, mise en forme, et ce que l'agent est en train de faire. La voix vient avec 019         | ✅   |
| [014 intelligent-ui](../specs/014-intelligent-ui/spec.md) | Module réutilisable : l'agent répond ou demande par des pièces que l'on corrige sur place, formulaire compris. Un accord offre d'autres issues, comme « garder en brouillon »                          | ✅   |
| [015 wakes](../specs/015-wakes/spec.md)                   | Un seul système de réveil, le même partout : un résultat, un message, une fiche qui change, une heure, un délai. Il démarre une attribution, reprend un agent qui attend, prévient une personne        | ✅   |
| [016 dry-run](../specs/016-dry-run/spec.md)               | Essayer une boucle à blanc avant de la mettre en service                                                                                                                                               | ✅   |
| [023 base-rules](../specs/023-base-rules/spec.md)         | Champ unique et règles de validation, essayées sur de vraies fiches ; elles tiennent pour les personnes et pour les agents                                                                             | ✅   |
| [024 agent-review](../specs/024-agent-review/spec.md)     | Le bilan de chaque agent : passages, durée, échecs, consommation quand le programme la donne                                                                                                           | ✅   |
| [025 agent-first](../specs/025-agent-first/spec.md)       | Un agent ou une équipe s'ouvre sur la discussion ; à côté, ce que la discussion contient, puis ce que l'agent sait ; tous les fichiers de l'entreprise, classés ; les équipes et ce qu'elles partagent | ✅   |

## P5 · Plus loin

| Spec                                                  | Ce que cela apporte                                                                                                                                                                                                           | État |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [017 groups](../specs/017-groups/spec.md)             | Le fil de l'entreprise : personnes et agents se parlent, à deux ou en groupe ; chaque message prévient les agents présents, qui répondent, agissent ou se taisent ; une conversation privée le reste                          | ✅   |
| [022 views](../specs/022-views/spec.md)               | Des vues enregistrées sur tout modèle (table, colonnes, calendrier, frise, galerie, graphique, chiffre), avec filtres et ordre ; des tableaux de bord, pour l'entreprise ou une équipe ; un agent demande un compte à la base | ✅   |
| [018 knowledge](../specs/018-knowledge/spec.md)       | Ce qu'un agent apprend, avec sa source, relu par une personne                                                                                                                                                                 | ✅   |
| [019 calls](../specs/019-calls/spec.md)               | Parler de vive voix à un agent, pendant que l'écran bouge                                                                                                                                                                     | ✅   |
| [026 briefing](../specs/026-briefing/spec.md)         | Le point : quand on le choisit, un agent lit ce qui a changé et l'apporte, avec de quoi agir ; « utile » ou « pas utile »                                                                                                     | ✅   |
| [027 initiative](../specs/027-initiative/spec.md)     | Entre deux points, un agent signale un problème et propose un geste ; il se tait quand il n'a rien d'utile à dire                                                                                                             | ✅   |
| [028 phone](../specs/028-phone/spec.md)               | Suscito s'installe sur le téléphone et prévient                                                                                                                                                                               | ✅   |
| [029 apps](../specs/029-apps/spec.md)                 | Une application : des modèles, des vues, un tableau de bord et les agents qui la tiennent ; elle s'exporte et s'installe                                                                                                      | ✅   |
| [030 rich-records](../specs/030-rich-records/spec.md) | Des fiches complètes : lignes et totaux, numéro, valeurs de départ, sections et champs selon la réponse, fiche figée, pièces jointes, fiches liées, discussion ; des blocs prêts à poser                                      | ✅   |

## L'ordre à suivre

1. 013 rich-talk, 025 agent-first, 017 groups, 022 views : les modules génériques, la refonte et le
   fil de l'entreprise.
2. 008 volume, avec la vitesse d'une réponse. La production (`staging` → `main`) vient après, avec
   l'accord de l'auteur.
3. 014 intelligent-ui, puis 015 wakes et 012 tools ensemble (chaque personne relie ses outils : lire
   d'abord, écrire demande un accord).
4. 026 briefing, 027 initiative, 028 phone.
5. 029 apps, puis le reste.

Le premier cas réel : une équipe qui prépare et publie des contenus.
