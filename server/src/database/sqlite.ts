import type Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export function databasePath() {
    return resolve(process.env.SQLITE_PATH || 'data/portfolio.sqlite');
}

// Version 1 mirrors the two property tables. Never create an empty production
// database implicitly if a volume is missing or the wrong one is mounted.
export function configure(db: Database.Database, allowCreate: boolean) {
    db.pragma('foreign_keys = ON');
    const version = db.pragma('user_version', { simple: true });
    if (version === 1) return;
    if (version !== 0 || !allowCreate) throw new Error('Uninitialized or unsupported portfolio database');

    db.transaction(() => {
        db.exec(`
            CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                firstName VARCHAR(50) NOT NULL,
                lastName VARCHAR(50) NOT NULL,
                email VARCHAR(100) NOT NULL COLLATE NOCASE UNIQUE,
                password VARCHAR(255) NOT NULL
            );
            CREATE TABLE apartments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                userId INTEGER NOT NULL REFERENCES users(id),
                city VARCHAR(100) NOT NULL,
                street VARCHAR(100) NOT NULL,
                floor INTEGER,
                surface FLOAT,
                energyClass VARCHAR(10),
                owner VARCHAR(100),
                tenant VARCHAR(100)
            );
            CREATE INDEX apartments_userId ON apartments(userId);
            PRAGMA user_version = 1;
        `);
    })();
}

export function sqliteOptions(database = databasePath(), allowCreate = process.env.NODE_ENV === 'development') {
    if (allowCreate) mkdirSync(dirname(database), { recursive: true, mode: 0o700 });
    return {
        type: 'better-sqlite3' as const,
        database,
        fileMustExist: !allowCreate,
        enableWAL: true,
        synchronize: false,
        prepareDatabase: (db: Database.Database) => configure(db, allowCreate),
    };
}
