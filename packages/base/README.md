# @kete/base

What an organisation knows, shaped by the people who use it: **models** (their fields), **records**,
and a **history** that says who wrote what, from where, and can be undone.

- One way in: `write`. A person's or an agent's write is a Change; with a `propose` access it waits
  for a decision.
- Every value carries its source: said, read, deduced, sent from outside, or confirmed.
- A hidden field does not exist for whoever may not see it: reading, filtering, sorting, history,
  export.
- Reading is done by the database, page after page. Nothing loads a whole model in memory.
- A field may be **unique**: the database itself settles two writings made at once.
- A model has **rules**: a sentence, what must be true and when, written with the conditions of a list.
  They hold for whoever writes, through whichever door; a record made before a rule stays as it is.
- A field may hold **lines** (a small table, with totals), a **serial** number, a **calculation**, a
  value to start from, its own or one read through a link, and a condition for being asked.
- A number or an amount may be **gathered** from the records that lead to it, added or taken away, on
  conditions. It is brought up to date in the same transaction as what it counts, and never wrong.
- A column may take a **share** of an amount beside the lines; all shares together make it to the cent.
  A calculation may give way to a field that is filled (`instead`). A serial with a condition is given
  when it first shows.
- **Lines may be made of other lines**: one for each value of a column, its amounts added up. Nobody
  writes in them. A record told by another is told by its serial number first (`serialOf`).
- A model may **freeze** its records from a step: only the step and the fields left open change then.
- **Blocks** are sections made ready, placed in a model by copy; a company keeps its own.
- `@kete/base/form` and `@kete/base/blocks` also run in a browser: what one sees is what will be kept.
- A field's kind never changes, so an old record always reads.

It knows no account, no agent and no trade. The application gives an `Access` and hears `onChange`.
