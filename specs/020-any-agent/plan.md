# Plan : 020-any-agent

| Pièce                         | Changement                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `packages/agents`             | Filtre par déclaration du protocole, mode qui demande, arrêt hors de la porte    |
| `apps/machine/src/agents.ts`  | Le catalogue : une entrée par programme, des données (commande, variables, mode) |
| `apps/machine/src/machine.ts` | Plusieurs programmes dans l'ordre ; retient lequel attend et jusqu'à quand       |
| `apps/server`                 | La machine dit quels programmes elle a ; gardé pour l'écran                      |
| `apps/web` Connexions         | Choix du programme, étapes propres, vrai logo                                    |

**Conditions des fournisseurs.** Les [conditions d'Antigravity](https://antigravity.google/terms) autorisent
à lancer le programme non modifié depuis une autre interface, par ACP, et sans écran. Elles interdisent
d'utiliser sa connexion hors de lui, ou de partager un abonnement entre personnes. Elles ne disent rien
d'un serveur distant : à éclaircir avant 007.

**Écran Connexions.** Question de la personne : « avec quoi mes agents réfléchissent, et est-ce que ça
marche ? » L'état d'abord ; puis le choix (deux programmes connus et « un autre ») ; puis quatre étapes.
