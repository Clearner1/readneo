# readNeo production deployment

This deployment path builds the Next.js standalone server in GitHub Actions and
publishes an immutable release to Ubuntu 24.04. The application secrets remain
only on the server.

## Server layout and identities

- Runtime user: `readneo` (no login shell)
- Deployment user: `readneo-deploy` (SSH key login, no general sudo)
- Releases: `/opt/readneo/releases/<40-character-git-sha>`
- Active release: `/opt/readneo/current`
- Upload staging: `/opt/readneo/incoming`
- Server-only secrets: `/etc/readneo/readneo.env`
- Persistent state: `/var/lib/readneo` (`StateDirectory=readneo`, mode `0700`)
- SQLite database: `/var/lib/readneo/readneo.db`

The deployment user can only run these privileged commands without a password:

```text
/usr/bin/systemctl restart readneo.service
/usr/bin/systemctl is-active readneo.service
```

## First-time server installation

Install Node.js 22.16 or newer (production currently uses 22.23.2), Python 3, `curl`, `tar`, `util-linux` (for `flock`), and
`sudo` on the Ubuntu 24.04 server. From a trusted checkout of this repository,
run:

```bash
sudo bash deploy/bootstrap-server.sh
```

The bootstrap script verifies `node:sqlite`, creates the two service identities, directories, systemd
unit, root-owned deployment script, an empty environment-file template, and the
restricted sudoers rule. It preserves an existing environment file. systemd creates
`/var/lib/readneo` for the `readneo` runtime identity when the service starts; releases
under `/opt/readneo` remain immutable to that identity.

Create a dedicated SSH key pair for GitHub deployment. Put only its public key
in `/home/readneo-deploy/.ssh/authorized_keys`; do not reuse an administrator's
key. Ensure the directory is owned by `readneo-deploy:readneo-deploy` with mode
`0700`, and the file has mode `0600`.

For a new multi-user installation, populate `/etc/readneo/readneo.env` as root:

```dotenv
READNEO_MASTER_KEY=replace-with-64-hex-characters
READNEO_DATABASE_PATH=/var/lib/readneo/readneo.db
READNEO_PUBLIC_URL=https://readneo.yzr-stack.top
```

Keep this file owned by `root:root` with mode `0600`. systemd reads it before
dropping privileges to the runtime user. Generate the master key with
`openssl rand -hex 32`. These values must
not be stored in GitHub Actions variables, secrets, artifacts, or workflow logs.

`READNEO_MASTER_KEY` and `READNEO_DATABASE_PATH` must be configured together.
If only one exists, `/api/v1/*` fails closed with `503`; it never falls back to
legacy credentials. `READNEO_PUBLIC_URL` supplies the production same-origin check
for browser BYOK and invitation redemption requests.

The legacy single-user variables remain supported only when multi-user mode is not
requested:

```dotenv
READNEO_WEREAD_API_KEY=replace-on-server
READNEO_API_TOKEN=replace-with-at-least-32-characters
```

If the deployment script or systemd template changes later, rerun the bootstrap
script from the reviewed revision before deploying that revision.

Install the reviewed Nginx files after comparing them with the current site:

```bash
sudo install -o root -g root -m 0644 deploy/nginx/cloudflare-realip.conf \
  /etc/nginx/conf.d/readneo-cloudflare-realip.conf
sudo install -o root -g root -m 0644 deploy/nginx/readneo.conf \
  /etc/nginx/sites-available/readneo
sudo nginx -t
sudo systemctl reload nginx
```

The real-IP file trusts `CF-Connecting-IP` only when the connection comes from a
reviewed Cloudflare proxy range. Direct origin requests retain their actual
source address and receive the same Nginx API rate limit. Invitation redemption has
a separate five-requests-per-minute limit and an 8 KiB body limit; `/api/weread`
has its own limit and a 20 KiB body limit. Recheck the official
Cloudflare IP list before updating this file.

## Safe migration from the legacy owner credentials

The existing owner stays available throughout the credential migration. The
single-process systemd restart still creates a brief transport interruption; this
procedure prevents an authentication cutover outage.

1. Keep the existing `READNEO_WEREAD_API_KEY` and `READNEO_API_TOKEN` unchanged.
2. Review this release, then rerun `deploy/bootstrap-server.sh` as root so the new
   systemd `StateDirectory` is installed. Restarting the old release with this unit
   is safe because it ignores the new state directory.
3. Add `READNEO_MASTER_KEY`, `READNEO_DATABASE_PATH`, and `READNEO_PUBLIC_URL` to
   `/etc/readneo/readneo.env`; do not remove either legacy value yet.
4. Deploy the new application. When the database has no clients, startup imports
   the legacy owner exactly once: the API Token is hashed and the WeRead Key is
   encrypted before insertion.
5. Verify the existing owner Token against `/api/v1/books`, `/api/v1/notes`, and
   `/api/v1/docs`.
6. List the migrated client and its tokens, create a replacement Token, and verify it:

   ```bash
   sudo -u readneo /usr/bin/node /opt/readneo/current/scripts/readneo-admin.mjs clients list
   sudo -u readneo /usr/bin/node /opt/readneo/current/scripts/readneo-admin.mjs \
     tokens list --client-id CLIENT_ID
   sudo -u readneo /usr/bin/node /opt/readneo/current/scripts/readneo-admin.mjs \
     token create --client-id CLIENT_ID
   ```

7. After the replacement Token works, revoke the old token ID, then remove
   `READNEO_API_TOKEN` and `READNEO_WEREAD_API_KEY` from the environment file.
   Restart and verify again. Once any client exists, legacy environment values are
   ignored and cannot bypass database revocation.

   ```bash
   sudo -u readneo /usr/bin/node /opt/readneo/current/scripts/readneo-admin.mjs \
     token revoke --id OLD_TOKEN_ID
   ```

Keep a root-only backup of the old environment during the short rollback window,
then destroy it after the replacement Token and database backup have been verified.

## Invitations and client administration

Run the administrator script as `readneo`, never as root, so SQLite files remain
owned by the service identity. The deployment artifact includes the script and its
shared schema module.

Create a 15-minute invitation:

```bash
sudo -u readneo /usr/bin/node /opt/readneo/current/scripts/readneo-admin.mjs \
  invite create \
  --label "Friend A" \
  --base-url https://readneo.yzr-stack.top \
  --ttl 900
```

The command prints one URL such as `https://.../invite#rn_inv_...`. Send it through
a private channel. The fragment is read in the browser, removed from the address bar,
and submitted in the HTTPS request body; it is never part of the server request URL.
The returned Bearer Token is also displayed once.

List and revoke clients or individual Tokens:

```bash
sudo -u readneo /usr/bin/node /opt/readneo/current/scripts/readneo-admin.mjs clients list
sudo -u readneo /usr/bin/node /opt/readneo/current/scripts/readneo-admin.mjs \
  client revoke --id CLIENT_ID
sudo -u readneo /usr/bin/node /opt/readneo/current/scripts/readneo-admin.mjs \
  tokens list --client-id CLIENT_ID
sudo -u readneo /usr/bin/node /opt/readneo/current/scripts/readneo-admin.mjs \
  token revoke --id TOKEN_ID
```

There is no password recovery. If a user loses a Token, create a new Token for the
existing client or revoke the client and issue a new invitation.

## GitHub production environment

Create a GitHub Actions environment named `production`. Add these environment
variables:

- `DEPLOY_HOST`: the SSH hostname or IPv4 address
- `DEPLOY_USER`: `readneo-deploy`
- `DEPLOY_PORT`: the SSH port, normally `22`

Add these environment secrets:

- `DEPLOY_SSH_KEY`: the dedicated deployment private key
- `DEPLOY_KNOWN_HOSTS`: a pinned `known_hosts` line for the server

Generate the known-hosts entry from a trusted administrator machine and verify
the fingerprint out of band before saving it. Do not replace strict host-key
checking with an automatic `ssh-keyscan` inside the workflow.

The workflow is initially manual-only. Open **Actions → Deploy production → Run
workflow**, select the revision to deploy, and start it. The runner installs with
the frozen lockfile, runs tests, type checking, lint, and the production build,
then uploads and activates `readneo-<github.sha>.tar.gz`. Production environment
protection rules can require approval before the deployment job starts.

The server switches `/opt/readneo/current` atomically. It restarts the service
and checks `http://127.0.0.1:3000/` for up to about one minute. A failed health
check restores the prior symlink and restarts the prior release. The three most
recent successful release directories are retained.

## Operations and rollback

Check the active service and release:

```bash
sudo systemctl status readneo.service
readlink /opt/readneo/current
curl --fail http://127.0.0.1:3000/
```

Create an online SQLite backup inside the protected state directory, then copy it
to separately protected storage as root. Back up `READNEO_MASTER_KEY` separately;
the database cannot decrypt WeRead credentials without it.

```bash
backup_path="/var/lib/readneo/readneo-$(date -u +%Y%m%dT%H%M%SZ).db"
sudo -u readneo /usr/bin/node /opt/readneo/current/scripts/readneo-admin.mjs \
  database backup --output "${backup_path}"
sudo -u readneo test -s "${backup_path}"
```

Before any future schema migration, create and verify this backup. Schema changes
must be additive and transactional. Application rollback never deletes or replaces
`/var/lib/readneo`; an older release that predates multi-user support requires the
root-only legacy environment backup before it can serve `/api/v1` again.

For an administrator rollback, choose one of the retained SHA directories,
validate it contains `server.js`, and atomically replace the link:

```bash
rollback_sha=0123456789abcdef0123456789abcdef01234567
test -f "/opt/readneo/releases/${rollback_sha}/server.js"
sudo -u readneo-deploy ln -s "releases/${rollback_sha}" /opt/readneo/.current-rollback
sudo -u readneo-deploy mv -Tf /opt/readneo/.current-rollback /opt/readneo/current
sudo systemctl restart readneo.service
curl --fail http://127.0.0.1:3000/
```

If the rolled-back service does not become healthy, restore the previously
recorded SHA in the same way. Do not delete releases during an incident.

## Automatic production deployment

Every push to the `production` branch runs verification, builds an immutable
standalone artifact, and deploys it to production. The workflow can also be
started manually from GitHub Actions:

```yaml
on:
  workflow_dispatch:
  push:
    branches:
      - production
```

Keep the production environment approval rule if unattended deployment is not
desired. The workflow concurrency group intentionally allows only one production
deployment at a time and does not cancel an in-progress release.
