import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createDatabase, type Snapshot } from './maintenance';
import { databasePath } from './sqlite';

async function main() {
    process.umask(0o077);
    const [, , command, argument] = process.argv;
    const file = databasePath();
    if (command === 'init') {
        await createDatabase(file);
    } else if (command === 'import-mysql') {
        const snapshot = JSON.parse(readFileSync(0, 'utf8')) as Snapshot;
        if (!snapshot) throw new Error('Missing import data');
        await createDatabase(file, snapshot);
        console.log(`Verified ${snapshot.users.rows.length} users and ${snapshot.apartments.rows.length} apartments`);
    } else if (command === 'backup' && argument) {
        await createDatabase(resolve(argument), undefined, file);
    } else {
        throw new Error('Expected init, import-mysql or backup <path>');
    }
    console.log(`SQLite ${command} succeeded`);
}

void main().catch((error: NodeJS.ErrnoException) => {
    // Parsing errors may include fragments of an imported record.
    console.error('SQLite operation failed', error.code ?? error.name);
    process.exitCode = 1;
});
