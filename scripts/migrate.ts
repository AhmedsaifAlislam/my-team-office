import { runMigrations } from '../src/db';

runMigrations()
  .then(() => {
    console.info('[db:migrate] Migrations applied successfully.');
    process.exit(0);
  })
  .catch((error) => {
    console.error('[db:migrate] Migration failed:', error);
    process.exit(1);
  });
