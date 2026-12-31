# @kete/files

Files of a space, and where each one is attached.

- The database keeps what a file is; its bytes are in a **store**: three gestures (`put`, `get`,
  `remove`). `diskStore` is one; another host only needs the same three.
- A file is attached to **places**: a message, a case, a record, an agent. The module does not know
  what they are; the application says who may see which.
- What a file is is read in its first bytes, never believed from its name.
- `textOf` gives the words of a text, a PDF, a Word or an Excel file, for whoever cannot look at it.
- A file attached nowhere is dropped after a day.

It knows no account, no agent and no address.
