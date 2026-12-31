# @kete/displays

The **shapes** of a list of records: lines, table, columns, calendar, timeline, gallery, chart and number.

- It is given records, fields and gestures (`onOpen`, `onMove`). It asks for nothing, and knows no
  address: how a value, a face or a picture is drawn comes from the application (`Draw`).
- Whatever is dragged with the mouse or a long press can also be moved with a menu, by anyone.
- A chart reads as a table too. Its colours were checked for colour blindness in both themes; a colour
  belongs to a value and does not move when a filter does.

It draws with `@kete/ui`, and knows the shapes of the base by their types only.
