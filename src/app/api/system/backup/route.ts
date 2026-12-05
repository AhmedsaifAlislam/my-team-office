import { NextResponse } from 'next/server';
import { createClient } from '@libsql/client';
import path from 'node:path';
import fs from 'node:fs';
import { requireOwner } from '@/lib/auth/permissions';

const BACKUP_DIR = path.join(process.cwd(), 'data', 'backups');

function databaseUrl(): string {
  return process.env.DATABASE_URL || 'file:./data/office.db';
}

export async function GET(req: Request) {
  const auth = requireOwner(req as any);
  if (!auth.authorized) return auth.response!;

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

export async function POST(req: Request) {
  const auth = requireOwner(req as any);
  if (!auth.authorized) return auth.response!;

  try {
    // Ensure backup directory exists
    fs.mkdirSync(BACKUP_DIR, { recursive: true });

    // Generate timestamped backup filename
    const now = new Date();
    const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const backupName = `office-backup-${timestamp}.db`;
    const backupPath = path.join(BACKUP_DIR, backupName);

    // Perform VACUUM INTO for a clean, consistent backup via libsql
    const client = createClient({ url: databaseUrl() });
    try {
      await client.execute(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
    } finally {
      client.close();
    }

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
