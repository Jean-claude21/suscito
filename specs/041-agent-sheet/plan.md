# Plan · 041-agent-sheet

## Données

- Consignes : rien de nouveau. `definition.instructions` reste un texte ; `way.ts` le coupe à ses titres et le remet bout à
  bout. Une partie garde son titre tel qu'il est écrit.
- Services (`packages/tools`, migration `0002`) : `teams uuid[]` (les équipes qui l'ont) et `modes jsonb`
  (par agent : `{ reads, writes }`).
- Le droit sur un outil est le plus fermé de deux choses : ce que le propriétaire a choisi pour cet outil, s'il l'a fait, et ce
  qui est choisi pour l'agent, sinon l'usage (lire seul, demander pour écrire).

## Modules et adresses

| Où                                   | Ce qu'il tient                                                                           |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `packages/tools/connections.ts`      | Donner, retirer, régler pour un agent ; `usable` reçoit les équipes de l'agent           |
| `apps/server/src/features/tools`     | `PUT` et `DELETE /tools/:id/on/:holder`, `PUT /tools/:id/modes/:agent`                   |
| `apps/server/src/features/drafts`    | `POST /drafts` : une phrase devient des consignes ou une compétence, par le petit modèle |
| `apps/web/src/features/agents/sheet` | La fiche, l'activité, l'écran des consignes                                              |
| `apps/web/src/features/tools/of.tsx` | Les outils d'un agent ou d'une équipe, et la fenêtre pour en donner un                   |
| `apps/web/src/features/skills/add`   | « Décrire »                                                                              |

## Rédiger

- Le petit modèle reçoit le nom, le rôle, la mission des équipes, le texte déjà écrit et la phrase. Il rend une forme
  imposée : cinq textes, ou nom, usage et méthode. Rien d'autre n'est lu, rien n'est enregistré.
- Il écrit dans la langue de la phrase, n'invente ni prix ni nom : ce qui manque est écrit entre crochets, à compléter.
- Une personne attend : trente secondes au plus, puis on le dit. Une demande à la fois par personne, vingt par heure.
