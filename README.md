# Portfolio deployment

The backend serves the portfolio, Jane Doe, Property Management and transit schedules.
Only Property Management requires an account.

## Configuration

- Copy `.env.example` to `.env` for Certbot. Set the email and the bare domain (for example, `achipapakon.com`). Point both the bare domain and its `www` alias to this host. Allow inbound HTTP and HTTPS.
- Copy `server/.env.example` to `server/.env`. Use `PORT=3000` and `WS_PORT=3001`. Compose sets the SQLite path. Set a random JWT secret, the weather API key and the allowed HTTPS origin.
- Copy each app's `.env.example` to `.env` and set its public routes and URLs before building. Vite embeds client settings in public assets. Keep credentials and private keys out of these files.
- Keep environment files private. Run `docker compose config -q` to check the configuration without printing secrets.

## First deployment

1. **For a new installation only**, run `docker compose run --rm --build --no-deps backend node dist/server/src/database/cli.js init`. For an existing installation, follow the MySQL migration steps below instead.
2. Create `nginx.conf` with this temporary HTTP configuration.

```nginx
server {
    listen 80 default_server;
    server_name _;
    location ^~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }
    location / { return 404; }
}
```

3. Run `docker compose up -d --build backend frontend`, then `docker compose run --rm certbot` to request one certificate covering both hostnames.
4. Copy `nginx.conf.template` to `nginx.conf`, replacing every `{DOMAIN}` with the bare domain. Run `docker compose up -d --no-deps --force-recreate frontend`. Verify HTTPS and check that `www` redirects to the bare domain with the same path and query.

## Updates

- Rebuild the app with `docker compose up -d --build --no-deps backend frontend`.
- Test certificate renewal with `docker compose run --rm certbot renew --dry-run`. Leave the HTTP challenge location accessible on port 80 for both hostnames.
- For scheduled renewal, run `docker compose run --rm -T certbot renew --quiet && docker compose exec -T frontend nginx -t && docker compose exec -T frontend nginx -s reload` from the project directory.

## Transit data

The Schedules app uses the site's `/ws` endpoint for stop search, nearby stops and departures. Leave its `VITE_REMOTE_HOST` blank for same-origin hosting. The old Cityway service URLs are no longer used.

The backend reads [Lignes d’Azur open data from Métropole Nice Côte d’Azur](https://transport.data.gouv.fr/datasets/donnees-statiques-et-dynamiques-du-reseau-de-transport-lignes-dazur). Allow outbound HTTPS to `chouette.enroute.mobi` for the GTFS timetable and `ara-api.enroute.mobi` for GTFS Realtime trip updates. No transit API key is required. The server loads the timetable at startup, refreshes it on demand after six hours and shares predictions across requests. It matches location and search queries locally. Departures without a fresh prediction use the scheduled Paris time.

## SQLite storage and backups

The backend uses TypeORM and better-sqlite3. The `sqlite-data` volume stores the database and its WAL files in `/var/lib/portfolio`. Keep this directory on local storage and retain the volume across deployments. Production requires an initialized database. Automatic TypeORM synchronization stays disabled.

For development, use Node 22 and `pnpm install --frozen-lockfile` in `server`. The development process initializes `server/data/portfolio.sqlite` on first use unless `SQLITE_PATH` points elsewhere. Keep a separate copy of the old MySQL environment and data for rollback until the migration is verified.

### Existing MySQL installations

1. Save a private rollback copy of the old Compose configuration, environment files, image and database. Stop the old backend to pause writes. Keep MySQL up for the export.
2. Run `server/scripts/export-mysql.cjs` with the old backend image, the original MySQL settings and its trusted public key. Pipe stdout directly into `node dist/server/src/database/cli.js import-mysql` in the new image with the empty persistent volume mounted and `SQLITE_PATH` set. Enable shell pipeline failure detection. The stream contains personal data and password hashes. Keep it out of logs and files.
3. The importer compares each value, preserves the next IDs and checks integrity and foreign keys before publishing. It refuses to overwrite an existing destination. Check the user and apartment counts and remove the old MySQL settings from the active backend environment. Keep the existing JWT secret.
4. Start and test the new backend before retiring the MySQL container. Preserve the MySQL data directory. After new writes, a rollback requires reconciling those changes first.

### Backups

On the Linux host run `sh scripts/backup-sqlite.sh` as the deployment user (UID 1000). The script uses SQLite's online backup API, verifies the result, and keeps dated snapshots for 30 days under `$HOME/portfolio-backups`. Run it daily via cron. Keep an encrypted copy off the droplet for host failure recovery.

To restore, stop writes and retain the original volume. Copy a verified snapshot into a **fresh** volume as `/var/lib/portfolio/portfolio.sqlite`, owned by UID 1000 with mode 0600. Start the backend with the restored volume, check sign-in and ownership, and retain the previous volume until verification succeeds. Never mix an old WAL or SHM file with a restored database.
