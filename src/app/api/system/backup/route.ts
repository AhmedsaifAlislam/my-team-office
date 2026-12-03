import { NextResponse } from 'next/server';
import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';

const DB_PATH = process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'office.db');
const BACKUP_DIR = path.join(process.cwd(), 'data', 'backups');

export async function GET() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const backups = fs.readdirSync(BACKUP_DIR)
      .filter(f => f.startsWith('office-backup-') && f.endsWith('.db'))
      .map(f => {
        const stats = fs.statSync(path.join(BACKUP_DIR, f));
        return {
          name: f,
          path: path.join(BACKUP_DIR, f),
          sizeKB: Math.round(stats.size / 1024),
          createdAt: stats.mtime.toISOString(),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return NextResponse.json({ ok: true, backups });
  } catch (error) {
    console.error('[backup:list] failed:', error);
    return NextResponse.json(
      { ok: false, error: 'فشل جلب قائمة النسخ الاحتياطية' },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    // Ensure backup directory exists
    fs.mkdirSync(BACKUP_DIR, { recursive: true });

    // Generate timestamped backup filename
    const now = new Date();
    const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const backupName = `office-backup-${timestamp}.db`;
    const backupPath = path.join(BACKUP_DIR, backupName);

    // Open source database and perform VACUUM INTO for a clean, consistent backup
    const sourceDb = new Database(DB_PATH, { readonly: true });
    
    // VACUUM INTO creates a clean copy without WAL/SHM dependencies
    sourceDb.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
    sourceDb.close();

    // Verify backup was created
    const stats = fs.statSync(backupPath);
    const sizeKB = Math.round(stats.size / 1024);

    // Clean up old backups (keep last 10)
    const backups = fs.readdirSync(BACKUP_DIR)
      .filter(f => f.startsWith('office-backup-') && f.endsWith('.db'))
      .map(f => ({ name: f, time: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs }))
      .sort((a, b) => b.time - a.time);

    if (backups.length > 10) {
      for (const old of backups.slice(10)) {
        fs.unlinkSync(path.join(BACKUP_DIR, old.name));
      }
    }

    return NextResponse.json({
      ok: true,
      backup: {
        name: backupName,
        path: backupPath,
        sizeKB,
        createdAt: now.toISOString(),
      },
    });
  } catch (error) {
    console.error('[backup] failed:', error);
    return NextResponse.json(
      { ok: false, error: 'فشل إنشاء النسخة الاحتياطية', details: String(error) },
      { status: 500 }
    );
  }
}