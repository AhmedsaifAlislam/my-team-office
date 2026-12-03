import { db } from '../src/db';
import { sql } from 'drizzle-orm';

async function main() {
  console.log('🔧 Creating agent_activities_v2 table...');
  try {
    await db.run(sql`
      CREATE TABLE IF NOT EXISTS agent_activities_v2 (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        zone TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'autonomous_tick',
        summary TEXT NOT NULL,
        risk_level TEXT NOT NULL DEFAULT 'low',
        created_at TEXT NOT NULL
      )
    `);
    console.log('✅ Table created successfully!');
  } catch (error) {
    console.error('❌ Failed to create table:', error);
  }
}

main().catch(console.error);
