// Run with the previous backend image. Pipe directly to import-mysql, never to a terminal.
const fs = require('node:fs');
const mysql = require('mysql2/promise');

async function exportSnapshot() {
    if (process.stdout.isTTY) throw new Error('Use a pipe');
    const env = process.env;
    const db = await mysql.createConnection({
        host: env.MYSQL_HOST,
        port: Number(env.MYSQL_PORT),
        user: env.MYSQL_USER,
        password: env.MYSQL_PASSWORD,
        database: env.MYSQL_DATABASE,
        serverPublicKey: fs.readFileSync(env.MYSQL_SERVER_PUBLIC_KEY_PATH, 'utf8'),
    });
    try {
        await db.query('SET SESSION information_schema_stats_expiry = 0');
        await db.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
        const snapshot = {};
        for (const table of ['users', 'apartments']) {
            const [rows] = await db.query(`SELECT * FROM ${table} ORDER BY id`);
            const [[sequence]] = await db.execute(
                'SELECT AUTO_INCREMENT AS nextId FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
                [table],
            );
            snapshot[table] = { rows, nextId: sequence.nextId };
        }
        await db.commit();
        process.stdout.write(JSON.stringify(snapshot));
    } finally {
        await db.end();
    }
}

exportSnapshot().catch((error) => {
    console.error('MySQL export failed', error.code ?? error.name);
    process.exitCode = 1;
});
