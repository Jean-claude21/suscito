# @kete/ui

What people see and touch, for any application: the parts a screen is made of, a reader of Markdown,
and a viewer of files. A conversation is in `@kete/chat`.

- It is given data and gestures. It knows no address, no request, no account, no agent.
- Its words are in French and English, in the language of the page (`<html lang>`). An application
  makes its own with the same tool, `texts`.
- Its look is a set of variables (`styles/tokens.css`), light and dark. An application changes them
  to look like itself.
- Nothing written by someone else ever runs: Markdown becomes elements, never HTML.
- From the other modules it takes types only.
