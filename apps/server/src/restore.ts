// node apps/server/src/restore.ts <copy> [--migrate]
// Puts a copy back in the empty database of DATABASE_OWNER_URL, and tells how many rows each table holds.
// COPIES_OPEN is the key that opens: it never lives on the server. With --migrate, the migrations of this
// version pass on it too: tried here before the database people use.
import { putBack } from '@kete/copies';
import { createDatabase, runMigrations } from '@kete/core';
import { MIGRATIONS } from './migrations.ts';

const [file, then] = process.argv.slice(2);
const { DATABASE_OWNER_URL: url, COPIES_OPEN: opens } = process.env;
if (!file || !url || !opens || (then && then !== '--migrate')) {
  console.error('restore.ts <copy> [--migrate], with DATABASE_OWNER_URL and COPIES_OPEN');
  process.exit(2);
}
const rows = await putBack({ file, opens, url });
let migrations: string[] | undefined;
if (then) {
  const owner = createDatabase(url);
  migrations = await runMigrations(owner, MIGRATIONS);
  await owner.end();
}
console.log(JSON.stringify({ rows, ...(migrations && { migrations }) }, null, 1));
