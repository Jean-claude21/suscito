# @kete/sums

The calculated columns and the totals of a table.

- **Exact**: no float. An amount has two decimals, half a cent goes away from zero, and a total adds what
  is shown, so that anyone can check it by hand.
- The same code counts on the server and in the browser: what a person sees while they type is what the
  agent receives.
- `grouped`: one line for each value of a column, its amounts added up. They may come to an amount given
  beside the lines, to the cent.
- An empty cell has no result: nothing is made up.

It knows nothing, not even the other modules.
