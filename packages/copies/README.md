# @kete/copies

A copy of the whole database each night, in a folder outside of it, and the way to put it back.

- `drawKeys` gives two keys. The server holds only the one that seals: whoever takes the server or the folder
  reads no copy. The one that opens is kept elsewhere; without it, no copy can ever be read.
- `createCopies` makes one a night, on the hour, so that a sleeping database is woken once. A night missed
  while the server was down is made up at start. Copies older than `days` go once a newer one is there.
  `state` tells when the last whole copy was made, from the folder alone.
- `putBack` opens a copy into an empty database, all of it or nothing, and gives how many rows each table
  holds. A database that already holds a table is refused, a copy that was altered too.

It runs `pg_dump` and `pg_restore`, at least as recent as the database. The role that copies must see every
row: one held back by row level security makes the copy fail, never lack rows.
