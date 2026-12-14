import * as Database from 'better-sqlite3';
import { linkSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { configure } from './sqlite';

const fields = {
    users: ['id', 'firstName', 'lastName', 'email', 'password'],
    apartments: ['id', 'userId', 'city', 'street', 'floor', 'surface', 'energyClass', 'owner', 'tenant'],
};

type Table = keyof typeof fields;
export type Snapshot = Record<Table, { rows: Record<string, unknown>[]; nextId: number }>;

export function verify(db: Database.Database) {
    configure(db, false);
    if (
        db.pragma('integrity_check', { simple: true }) !== 'ok' ||
        db.prepare('PRAGMA foreign_key_check').all().length
    ) {
        throw new Error('Database integrity check failed');
    }
    for (const table of Object.keys(fields) as Table[]) {
        db.prepare(`SELECT ${fields[table].join(',')} FROM ${table} LIMIT 0`).all();
    }
}

function importRows(db: Database.Database, snapshot: Snapshot) {
    db.transaction(() => {
        for (const table of Object.keys(fields) as Table[]) {
            const { rows, nextId } = snapshot[table];
            const columns = fields[table];
            const insert = db.prepare(
                `INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
            );
            for (const row of rows) insert.run(...columns.map((key) => row[key]));

            const copied = db.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Record<string, unknown>[];
            const matches =
                rows.length === copied.length &&
                rows.every(
                    (row, i) =>
                        Object.keys(row).length === columns.length &&
                        columns.every((key) => copied[i][key] === row[key]),
                );
            if (!matches) throw new Error(`Verification failed for ${table}`);
            // Do not reuse deleted IDs that could still appear in signed sessions.
            const max = db.prepare(`SELECT coalesce(max(id), 0) FROM ${table}`).pluck().get() as number;
            if (!Number.isSafeInteger(nextId) || nextId <= max) throw new Error('Invalid sequence');
            db.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run(table);
            db.prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(table, nextId - 1);
        }
    })();
}

// Publish only a complete, verified file. A hard link fails if another file already exists.
export async function createDatabase(destination: string, snapshot?: Snapshot, source?: string) {
    const dir = dirname(destination);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const staging = mkdtempSync(join(dir, '.sqlite-'));
    const candidate = join(staging, 'portfolio.sqlite');
    try {
        if (source) {
            const live = new Database(source, { readonly: true, fileMustExist: true });
            try {
                await live.backup(candidate);
            } finally {
                live.close();
            }
        }
        const db = new Database(candidate);
        try {
            configure(db, !source);
            if (snapshot) importRows(db, snapshot);
            verify(db);
        } finally {
            db.close();
        }
        linkSync(candidate, destination);
    } finally {
        rmSync(staging, { recursive: true, force: true });
    }
}
