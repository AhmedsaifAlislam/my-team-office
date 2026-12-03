const Database = require('better-sqlite3');
const db = new Database('data/office.db');

try {
  db.exec('ALTER TABLE agents_v2 ADD COLUMN color TEXT DEFAULT "#38bdf8" NOT NULL;');
  console.log('Added color column to agents_v2');
} catch(e) { console.log('color:', e.message); }

try {
  db.exec('ALTER TABLE discussion_messages_v2 ADD COLUMN role TEXT DEFAULT "agent" NOT NULL;');
  console.log('Added role column to discussion_messages_v2');
} catch(e) { console.log('role:', e.message); }

try {
  db.exec('ALTER TABLE discussion_messages_v2 ADD COLUMN seq INTEGER DEFAULT 0 NOT NULL;');
  console.log('Added seq column to discussion_messages_v2');
} catch(e) { console.log('seq:', e.message); }