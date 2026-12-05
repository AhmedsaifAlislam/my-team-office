import { migrate } from 'drizzle-orm/libsql/migrator';
import { db } from './index';

/**
 * Applies pending Drizzle migrations from ./drizzle.
 * Kept in a separate module so the runtime bundle never imports the
 * Node-only migration machinery.
 */
export async function runMigrations() {
  await migrate(db, { migrationsFolder: './drizzle' });
}
