import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMigrations } from '../src/db/migrator';
import { copyLegacyData } from './copy-legacy';

function getLocalTargetPath(databaseUrl: string): string | null {
  if (!databaseUrl.startsWith('file:')) return null;
  if (databaseUrl.startsWith('file://')) return fileURLToPath(new URL(databaseUrl));
  return resolve(process.cwd(), databaseUrl.slice('file:'.length));
}

function createTargetBackup(targetPath: string): string | null {
  mkdirSync(dirname(targetPath), { recursive: true });
  if (!existsSync(targetPath)) return null;

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${targetPath}.backup-${timestamp}`;
  copyFileSync(targetPath, backupPath, 0);
  return backupPath;
}

async function main() {
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction && process.env.ALLOW_PRODUCTION_MIGRATIONS !== 'true') {
    throw new Error(
      'Production migrations are blocked. Set ALLOW_PRODUCTION_MIGRATIONS=true only after explicit approval and backup.',
    );
  }

  const databaseUrl = process.env.DATABASE_URL || 'file:./data/office.db';
  const targetPath = getLocalTargetPath(databaseUrl);

  if (targetPath) {
    const backupPath = createTargetBackup(targetPath);
    if (backupPath) {
      console.info(`[db:migrate] Target backup created: ${backupPath}`);
    } else {
      console.info('[db:migrate] Target database does not exist yet; no pre-migration backup was needed.');
    }
  } else if (process.env.DATABASE_BACKUP_CONFIRMED !== 'true') {
    throw new Error(
      'Remote database migration blocked. Take a provider-side snapshot and set DATABASE_BACKUP_CONFIRMED=true before retrying.',
    );
  }

  await runMigrations();
  console.info('[db:migrate] Migrations applied successfully.');

  const copied = await copyLegacyData();
  const summary = Object.entries(copied)
    .map(([table, rows]) => `${table}+${rows}`)
    .join(', ');
  console.info(`[db:migrate] Legacy data copy complete: ${summary || 'no legacy tables found'}`);
}

main().catch((error) => {
  console.error('[db:migrate] Migration failed:', error);
  process.exitCode = 1;
});
