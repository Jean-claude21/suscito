# @kete/writing

Where a **long text** is written, for any application: Markdown shown in its form while it is typed.

- The text is the source and is never rewritten: signs are only hidden, and come back on the line being
  written. Opened then kept without a change, it is the same to the letter.
- One field, `Writing`. A plain box stands there until the editor has come, in a file of its own; what is
  typed meanwhile goes on in it.
- A conversation uses the same one through its `hand`: whose name follows `@`, what Enter does, what a
  pasted file becomes belong to whoever holds it.
- What is pasted from a page becomes Markdown: its form is kept, nothing in it can run or call.
- The editor puts its own styles on the page: give them a nonce with
  `<meta property="csp-nonce" nonce="…">` when the policy of the page asks for one.

It draws with `@kete/ui`, that reads the same Markdown back.
