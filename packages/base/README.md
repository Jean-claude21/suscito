# @kete/base

What an organisation knows, shaped by the people who use it: **models** (their fields), **records**,
and a **history** that says who wrote what, from where, and can be undone.

- One way in: `write`. A person's or an agent's write is a Change; with a `propose` access it waits
  for a decision.
- Every value carries its source: said, read, deduced or confirmed.
- A hidden field does not exist for whoever may not see it: reading, filtering, sorting, history,
  export.
- Reading is done by the database, page after page. Nothing loads a whole model in memory.
- A field's kind never changes, so an old record always reads.

It knows no account, no agent and no trade. The application gives an `Access` and hears `onChange`.
