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

The deployment user can only run these privileged commands without a password:

```text
/usr/bin/systemctl restart readneo.service
/usr/bin/systemctl is-active readneo.service
```

## First-time server installation

Install Node.js 22, Python 3, `curl`, `tar`, `util-linux` (for `flock`), and
`sudo` on the Ubuntu 24.04 server. From a trusted checkout of this repository,
run:

```bash
sudo bash deploy/bootstrap-server.sh
```

The bootstrap script creates the two service identities, directories, systemd
unit, root-owned deployment script, an empty environment-file template, and the
restricted sudoers rule. It preserves an existing environment file.

Create a dedicated SSH key pair for GitHub deployment. Put only its public key
in `/home/readneo-deploy/.ssh/authorized_keys`; do not reuse an administrator's
key. Ensure the directory is owned by `readneo-deploy:readneo-deploy` with mode
`0700`, and the file has mode `0600`.

Populate `/etc/readneo/readneo.env` as root:

```dotenv
READNEO_WEREAD_API_KEY=replace-on-server
READNEO_API_TOKEN=replace-on-server
```

Keep this file owned by `root:root` with mode `0600`. systemd reads it before
dropping privileges to the runtime user. These two values must
not be stored in GitHub Actions variables, secrets, artifacts, or workflow logs.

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
source address and receive the same Nginx API rate limit. Recheck the official
Cloudflare IP list before updating this file.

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
