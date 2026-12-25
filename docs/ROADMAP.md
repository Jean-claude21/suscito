# Feuille de route de Suscito

Écrite le 25 décembre 2026, **après** les specs 001 à 005 : jusque-là, l'ordre n'était écrit nulle part.
À partir de 006, chaque spec suit la méthode de la [constitution](../.specify/memory/constitution.md).

020 et 021 passent avant 006, à la demande de l'auteur : elles gardent leur numéro.

✅ dans `staging` · 🔨 en cours · ⏳ à faire. Rien n'est encore en production. L'ordre après 008 est
une proposition.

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
| 006 online                                            | Staging en ligne, vrais e-mails, mise à jour à chaque fusion                                                                                    | 🔨   |
| 007 places                                            | Où pensent les agents : ordinateur, serveur de la personne, ou sandbox fournie. Plusieurs machines par personne, un abonnement choisi par agent | ⏳   |
| 008 volume                                            | Trente messages avec un vrai agent, et le taux de réussite mesuré                                                                               | ⏳   |

## P3 · Relier

| Spec               | Ce que cela apporte                                                      | État |
| ------------------ | ------------------------------------------------------------------------ | ---- |
| 009 outside-access | Une autre IA travaille dans Suscito par MCP, avec ses droits et sa trace | ⏳   |
| 010 mail-in        | Une adresse e-mail à soi fait entrer les messages                        | ⏳   |
| 011 channels       | Être prévenu ailleurs que par e-mail, choisir quoi et quand              | ⏳   |
| 012 tools          | Les agents se servent d'outils extérieurs par MCP, geste par geste       | ⏳   |

## P4 · Mieux travailler ensemble

| Spec               | Ce que cela apporte                                                                                                                                                                             | État |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| 013 rich-talk      | Fichiers, images et voix dans la discussion                                                                                                                                                     | ⏳   |
| 014 intelligent-ui | Module réutilisable : l'agent répond ou demande par des pièces que l'on corrige sur place, formulaire compris. Un accord offre d'autres issues, comme « garder en brouillon »                   | ⏳   |
| 015 wakes          | Un seul système de réveil, le même partout : un résultat, un message, une fiche qui change, une heure, un délai. Il démarre une attribution, reprend un agent qui attend, prévient une personne | ⏳   |
| 016 dry-run        | Essayer une boucle à blanc avant de la mettre en service                                                                                                                                        | ⏳   |
| 022 views          | Des vues enregistrées sur tout modèle : filtres, colonnes par étape, calendrier                                                                                                                 | ⏳   |
| 023 base-rules     | Champ unique et règles de validation, essayées sur de vraies fiches ; elles tiennent pour les personnes et pour les agents                                                                      | ⏳   |
| 024 agent-review   | Le bilan de chaque agent : passages, durée, échecs, consommation quand le programme la donne                                                                                                    | ⏳   |

## P5 · Plus loin

| Spec          | Ce que cela apporte                                                    | État |
| ------------- | ---------------------------------------------------------------------- | ---- |
| 017 groups    | Plusieurs agents et personnes discutent, et finissent par une décision | ⏳   |
| 018 knowledge | Ce qu'un agent apprend, avec sa source, relu par une personne          | ⏳   |
| 019 calls     | Parler de vive voix à un agent, pendant que l'écran bouge              | ⏳   |

La production (`staging` → `main`) vient après 008, avec l'accord de l'auteur.
