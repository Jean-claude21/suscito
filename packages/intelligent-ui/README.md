# @kete/intelligent-ui

Draws the **pieces** an agent describes, and gives back what the person made of them.

- `Shown` puts a piece to be looked at; `Asked` lets the person fill it or correct it, then `onSend` gives
  their version. `answered` draws it again as they left it.
- An agent never sends code: a piece is a description, checked by the server with `@kete/pieces`. One that
  is broken, or newer than this version, is said to be unreadable and takes nothing with it.
- Totals follow while one types. They are counted by `@kete/sums`, as on the server.
- How a field is filled, a value read or a picture found is lent by the application (`Lend`), and the
  colours are its own: the same piece looks at home anywhere.
- Everything works with the keyboard alone. When there is little room, the lines of a table become cards.
