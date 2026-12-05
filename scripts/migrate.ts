import { runMigrations } from '../src/db/migrator';
import { copyLegacyData } from './copy-legacy';

runMigrations()
  .then(async () => {
    console.info('[db:migrate] Migrations applied successfully.');
    const copied = await copyLegacyData();
    const summary = Object.entries(copied)
      .map(([table, rows]) => `${table}+${rows}`)
      .join(', ');
    console.info(`[db:migrate] Legacy data copy complete: ${summary || 'no legacy tables found'}`);
    process.exit(0);
  })
  .catch((error) => {
    console.error('[db:migrate] Migration failed:', error);
    process.exit(1);
  });
