# @kete/base

What an organisation knows, shaped by the people who use it: **models** (their fields), **records**,
and a **history** that says who wrote what, from where, and can be undone.

- One way in: `write`. A person's or an agent's write is a Change; with a `propose` access it waits
  for a decision.
- Every value carries its source: said, read, deduced or confirmed.
- A hidden field does not exist for whoever may not see it: reading, filtering, sorting, history,
  export.
- Reading is done by the database, page after page. Nothing loads a whole model in memory.
- A field may be **unique**: the database itself settles two writings made at once.
- A model has **rules**: a sentence, what must be true and when, written with the conditions of a list.
  They hold for whoever writes, through whichever door; a record made before a rule stays as it is.
- A field's kind never changes, so an old record always reads.

It knows no account, no agent and no trade. The application gives an `Access` and hears `onChange`.
