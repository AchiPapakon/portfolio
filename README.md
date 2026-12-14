# Portfolio deployment

The backend serves the portfolio, Jane Doe, Property Management and transit schedules.
Only Property Management requires an account.

## Configuration

- Copy `.env.example` to `.env` for Certbot. Set the email and the bare domain (for example, `achipapakon.com`). Point both the bare domain and its `www` alias to this host. Allow inbound HTTP and HTTPS.
- Copy `.env.docker.server.example` to `.env.docker.server` for MySQL. Use a separate application user and a distinct root password.
- Copy `server/.env.example` to `server/.env`. Use the application credentials, `MYSQL_HOST=mysql`, `MYSQL_PORT=3306`, `PORT=3000` and `WS_PORT=3001`. Set a random JWT secret, the weather API key and the allowed HTTPS origin.
- Copy each app's `.env.example` to `.env` and set its public routes and URLs before building. Vite embeds client settings in public assets. Keep credentials and private keys out of these files.
- Keep environment files private. Run `docker compose config -q` to check the configuration without printing secrets.

## First deployment

1. Run `docker compose up -d mysql`. Wait for MySQL to be healthy and for `mysql/public_key.pem` to exist. The backend mounts that public key read-only for authentication after database restarts. Production schema synchronization is disabled. Restore the application schema from a trusted backup or prepare it separately before use.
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

- Rebuild the app with `docker compose up -d --build --no-deps backend frontend`. This leaves MySQL running.
- Test certificate renewal with `docker compose run --rm certbot renew --dry-run`. Leave the HTTP challenge location accessible on port 80 for both hostnames.
- For scheduled renewal, run `docker compose run --rm -T certbot renew --quiet && docker compose exec -T frontend nginx -t && docker compose exec -T frontend nginx -s reload` from the project directory.

## Transit data

The Schedules app uses the site's `/ws` endpoint for stop search, nearby stops and departures. Leave its `VITE_REMOTE_HOST` blank for same-origin hosting. The old Cityway service URLs are no longer used.

The backend reads [Lignes d’Azur open data from Métropole Nice Côte d’Azur](https://transport.data.gouv.fr/datasets/donnees-statiques-et-dynamiques-du-reseau-de-transport-lignes-dazur). Allow outbound HTTPS to `chouette.enroute.mobi` for the GTFS timetable and `ara-api.enroute.mobi` for GTFS Realtime trip updates. No transit API key is required. The server loads the timetable at startup, refreshes it on demand after six hours and shares predictions across requests. It matches location and search queries locally. Departures without a fresh prediction use the scheduled Paris time.

## Back up and restore MySQL

Run these commands from a private backup directory outside the repository on a host with MySQL client access. Substitute the database and backup user names. Supply the password at the prompt.

### PowerShell

```powershell
mysqldump -u backup_user -p --single-transaction --quick --result-file="mysql_backup_$(Get-Date -Format yyyy-MM-dd_HH-mm-ss).sql" --databases app_database
```

### Linux

```sh
umask 077
mysqldump -u backup_user -p --single-transaction --quick --result-file="mysql_backup_$(date +%Y-%m-%d_%H-%M-%S).sql" --databases app_database
```

Check the command's exit status and test the backup on a separate, empty MySQL instance. Connect with `mysql -h restore_host -u restore_user -p` and run `SOURCE /path/to/backup.sql` at the MySQL prompt. The dump selects its original database name and can replace existing tables.
