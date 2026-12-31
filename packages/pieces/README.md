# @kete/pieces

What an agent may put before a person: `form`, `choices`, `table`, `steps`, `slots`, `text`, `chart`,
`picture`, `points` (what deserves attention, each with where it is and what can be asked).

- An agent sends a **description**, never code. `readPiece` checks it whole and says everything that is
  wrong, so that the agent corrects it in one go.
- What the person gives back is checked by the same description: `settle` refuses an option that is not
  there, a line that may not go, a cell that may not change. It says what they changed.
- Nobody calculates by hand: columns and totals come from `@kete/sums`.
- `pieceSchema` is all an agent is told: a few lines, for it reads them at every start.

It knows the fields of the base. It draws nothing: that is `@kete/intelligent-ui`.
