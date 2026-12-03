const Database = require('better-sqlite3');
const path = require('path');
const db = new Database(path.join(process.cwd(), 'data', 'office.db'));
const cols = db.prepare('PRAGMA table_info(inbox_items)').all();
console.log('inbox_items columns:', cols.map(c => c.name).join(', '));
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
console.log('All tables:', tables.map(t => t.name).join(', '));
db.close();