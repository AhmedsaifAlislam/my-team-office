import { NextResponse } from 'next/server';
import { createClient } from '@libsql/client';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { requireOwner } from '@/lib/auth/permissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BACKUP_DIR = path.join(process.cwd(), 'data', 'backups');
const MAX_BACKUPS = 10;

function databaseUrl(): string {
  return process.env.DATABASE_URL || 'file:./data/office.db';
}

function isLocalFileDatabase(url: string): boolean {
  return url.startsWith('file:') && !url.includes('..');
}

function listBackups() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  return fs.readdirSync(BACKUP_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^office-backup-[a-zA-Z0-9T._-]+\.db$/.test(entry.name))
    .map((entry) => {
      const fullPath = path.join(BACKUP_DIR, entry.name);
      const stats = fs.statSync(fullPath);
      return {
        name: entry.name,
        sizeKB: Math.round(stats.size / 1024),
        createdAt: stats.mtime.toISOString(),
        modifiedAtMs: stats.mtimeMs,
      };
    })
    .sort((a, b) => b.modifiedAtMs - a.modifiedAtMs);
}

export async function GET(req: Request) {
  const auth = requireOwner(req as any);
  if (!auth.authorized) return auth.response!;

  try {
    const backups = listBackups().map(({ modifiedAtMs: _ignored, ...backup }) => backup);
    return NextResponse.json({ ok: true, backups }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('[backup:list] failed:', error);
    return NextResponse.json({ ok: false, error: 'BACKUP_LIST_FAILED' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = requireOwner(req as any);
  if (!auth.authorized) return auth.response!;

  const sourceUrl = databaseUrl();
  if (!isLocalFileDatabase(sourceUrl)) {
    return NextResponse.json({
      ok: false,
      error: 'REMOTE_BACKUP_REQUIRES_PROVIDER_SNAPSHOT',
      message: 'قاعدة البيانات البعيدة تحتاج إلى آلية نسخ احتياطي من مزود الخدمة',
    }, { status: 501 });
  }

  let backupPath: string | null = null;
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupName = `office-backup-${timestamp}-${randomUUID().slice(0, 8)}.db`;
    backupPath = path.resolve(BACKUP_DIR, backupName);
    if (path.dirname(backupPath) !== path.resolve(BACKUP_DIR)) {
      throw new Error('BACKUP_PATH_OUTSIDE_DIRECTORY');
    }

    const client = createClient({ url: sourceUrl });
    try {
      await client.execute(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
    } finally {
      client.close();
    }

    fs.chmodSync(backupPath, 0o600);
    const verifyClient = createClient({ url: `file:${backupPath}` });
    try {
      await verifyClient.execute('SELECT name FROM sqlite_master WHERE type = \'table\' LIMIT 1');
    } finally {
      verifyClient.close();
    }

    const stats = fs.statSync(backupPath);
    const backups = listBackups();
    for (const old of backups.slice(MAX_BACKUPS)) {
      fs.unlinkSync(path.join(BACKUP_DIR, old.name));
    }

    return NextResponse.json({
      ok: true,
      backup: {
        name: backupName,
        sizeKB: Math.round(stats.size / 1024),
        createdAt: stats.mtime.toISOString(),
        verified: true,
      },
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (backupPath && fs.existsSync(backupPath)) {
      try { fs.unlinkSync(backupPath); } catch { /* preserve original failure */ }
    }
    console.error('[backup] failed:', error);
    return NextResponse.json({ ok: false, error: 'BACKUP_CREATE_OR_VERIFY_FAILED' }, { status: 500 });
  }
}
