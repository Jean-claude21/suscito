# @kete/paper

Lays a document out on pages, and writes it as a PDF.

- It is given a `Paper`: who sends it, for whom, its parts, its totals. It works nothing out and knows no trade.
- `pagesOf` says where each word and each rule stands. A screen draws these marks, `pdfOf` writes the same ones: what one sees
  is what leaves.
- A line of a table is never cut in two; its columns are named again on each page.
- `unwritten` tells the letters its font has not, so that nobody sends a document with empty squares.

Letters: Inter (SIL Open Font License, `fonts/OFL.txt`).
