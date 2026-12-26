# Plan : 014-intelligent-ui

## Trois modules

- `sums` (ne connaît rien) : `worked`, les colonnes calculées et les totaux, exacts. Le serveur et le
  navigateur comptent avec ce même code.
- `pieces` (connaît `core`, `base` et `sums`) : la description de chaque pièce, `readPiece` (vérifie),
  `settle` (vérifie ce que la personne rend et dit ce qu'elle a changé), `pieceSchema` (ce que l'agent en
  lit). Aucune base de données.
- `intelligent-ui`, écrans (connaît `ui`, `displays` et `sums`, lit les types de `base` et `pieces`) :
  `Shown` montre, `Asked` laisse corriger et rend la version de la personne, `answered` la redessine
  ensuite. Les champs d'un formulaire et l'adresse d'une image sont prêtés par l'application.

## `work`

- `ask_person` accepte une `piece`. La demande la garde ; `answer` la vérifie avec `settle` et la rend à
  l'agent dans sa reprise, avec ce qui a changé.
- `show` : un message de l'agent qui porte une pièce (`messages.piece`). Il ne réveille personne.
- Une action peut déclarer d'autres issues (`others`). La personne en prend une : l'action est faite
  ainsi, et le fait publié porte ce nom, jamais `_done`.

## Application

- `send_message` déclare `draft` : le texte devient un document du dossier.
- La carte d'une demande et un message de la discussion dessinent la pièce.
