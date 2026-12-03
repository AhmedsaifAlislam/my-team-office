import Database from "better-sqlite3";
import path from "path";

const dbPath = path.join(process.cwd(), "data", "office.db");
const db = new Database(dbPath);

console.log("Updating agent names in SQLite DB...");
db.prepare("UPDATE agents SET name = 'خليفة', title = 'مساعد تشغيل السلطان — Field Service Ops' WHERE id = 'sultan_ops' OR role = 'sultan_ops'").run();
db.prepare("UPDATE channels SET name = 'خليفة — تشغيل السلطان' WHERE id = 'dm:sultan'").run();

const agents = db.prepare("SELECT id, name, role FROM agents").all();
console.log("Current agents in DB:", agents);

const channels = db.prepare("SELECT id, name FROM channels").all();
console.log("Current channels in DB:", channels);
