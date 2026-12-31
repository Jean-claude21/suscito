# @kete/views

A **view** is a question kept: a model, a filter, an order and a shape (list, table, columns, calendar,
timeline, gallery, chart, number). A **board** sets views side by side.

- Nothing is copied: a view holds no record. What it asks is asked to the base, with the rights of who
  looks.
- Everyone's, or only its author's: the database itself hides a private one.
- A view whose field is gone still opens: `read` gives what is left of it and says so.

- A **page** has a purpose (home, list, steps, calendar, plan, gallery, results, form) and says where to
  look: a board, or a model with its views. `missingFor` says what a model lacks for one.
- A page may keep a few **quick** filters at hand for everyone; `quickOf` and `stepOf` say those any model
  has by itself.
- `@kete/views/fits` also runs in a browser: what a form proposes is what is checked.

It knows the base, and neither accounts nor screens.
