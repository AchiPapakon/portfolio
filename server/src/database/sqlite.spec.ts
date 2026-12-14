import * as Database from 'better-sqlite3';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { Apartment } from '../propertyManagement/apartments/apartment.entity';
import { User } from '../propertyManagement/users/user.entity';
import { createDatabase, verify } from './maintenance';
import { sqliteOptions } from './sqlite';

const snapshot = {
    users: {
        rows: [{ id: 8, firstName: 'Élodie', lastName: 'Test', email: 'Test@example.org', password: 'original hash' }],
        nextId: 16,
    },
    apartments: {
        rows: [
            {
                id: 17,
                userId: 8,
                city: 'Nice',
                street: 'Example',
                floor: -1,
                surface: 57.5,
                energyClass: null,
                owner: null,
                tenant: null,
            },
        ],
        nextId: 25,
    },
};

let dir: string;
beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'portfolio-db-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('preserves rows, credentials, IDs and ownership and backs up committed WAL changes', async () => {
    const file = join(dir, 'test.sqlite');
    const backup = join(dir, 'backup.sqlite');
    await createDatabase(file, snapshot);
    const db = await new DataSource({ ...sqliteOptions(file, false), entities: [User, Apartment] }).initialize();
    try {
        expect(await db.query('PRAGMA journal_mode')).toEqual([{ journal_mode: 'wal' }]);
        expect(await db.query('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }]);
        const users = db.getRepository(User);
        const account = await users.findOneByOrFail({ email: 'test@example.org' });
        expect(account.id).toBe(8);
        expect(account.password).toBeUndefined();
        expect((await users.findOneOrFail({ where: { id: 8 }, select: { password: true } })).password).toBe(
            'original hash',
        );
        await expect(users.delete(8)).rejects.toThrow();
        const details = { firstName: 'New', lastName: 'User', password: 'other' };
        await expect(users.insert({ ...details, email: 'test@example.org' })).rejects.toThrow();
        const next = await users.save({ ...details, email: 'next@example.org' });
        expect(next.id).toBe(16);
        const apartments = db.getRepository(Apartment);
        expect(await apartments.findOneByOrFail({ id: 17 })).toMatchObject(snapshot.apartments.rows[0]);
        const added = await apartments.save({ city: 'Nice', street: 'Second', userId: next.id });
        expect(added.id).toBe(25);
        await createDatabase(backup, undefined, file);
        const restored = new Database(backup, { readonly: true });
        try {
            verify(restored);
            expect(restored.prepare('SELECT userId FROM apartments WHERE id = 25').get()).toEqual({ userId: 16 });
        } finally {
            restored.close();
        }
    } finally {
        await db.destroy();
    }
});

it('refuses missing production storage, orphan records and overwrites', async () => {
    const file = join(dir, 'test.sqlite');
    await expect(new DataSource(sqliteOptions(file, false)).initialize()).rejects.toThrow();
    await expect(createDatabase(file, { ...snapshot, users: { rows: [], nextId: 1 } })).rejects.toThrow();
    expect(existsSync(file)).toBe(false);
    await createDatabase(file);
    await expect(createDatabase(file, snapshot)).rejects.toMatchObject({ code: 'EEXIST' });
});
