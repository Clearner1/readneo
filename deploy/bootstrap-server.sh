#!/usr/bin/env bash
set -Eeuo pipefail

readonly DEPLOY_USER="readneo-deploy"
readonly SERVICE_USER="readneo"
readonly APP_ROOT="/opt/readneo"
readonly ENV_DIR="/etc/readneo"
readonly ENV_FILE="${ENV_DIR}/readneo.env"
readonly UNIT_FILE="/etc/systemd/system/readneo.service"
readonly SUDOERS_FILE="/etc/sudoers.d/readneo-deploy"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Run this bootstrap script as root." >&2
  exit 1
fi

if ! /usr/bin/node -e '
  const [major, minor] = process.versions.node.split(".").map(Number)
  if (major < 22 || (major === 22 && minor < 16)) process.exit(1)
  require("node:sqlite")
'; then
  echo "Node.js 22.16 or newer with node:sqlite is required." >&2
  exit 1
fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
deploy_script="${script_dir}/deploy-release.sh"
unit_template="${script_dir}/readneo.service"

for source_file in "${deploy_script}" "${unit_template}"; do
  if [[ ! -f "${source_file}" || -L "${source_file}" ]]; then
    echo "Required bootstrap source is missing or is a symlink: ${source_file}" >&2
    exit 1
  fi
done

if ! getent group "${SERVICE_USER}" >/dev/null; then
  groupadd --system "${SERVICE_USER}"
fi

if ! id "${SERVICE_USER}" >/dev/null 2>&1; then
  useradd \
    --system \
    --gid "${SERVICE_USER}" \
    --home-dir "${APP_ROOT}" \
    --no-create-home \
    --shell /usr/sbin/nologin \
    "${SERVICE_USER}"
fi

if ! getent group "${DEPLOY_USER}" >/dev/null; then
  groupadd --system "${DEPLOY_USER}"
fi

if ! id "${DEPLOY_USER}" >/dev/null 2>&1; then
  useradd \
    --create-home \
    --gid "${DEPLOY_USER}" \
    --shell /bin/bash \
    "${DEPLOY_USER}"
fi

deploy_groups="$(id -nG "${DEPLOY_USER}")"
if [[ " ${deploy_groups} " == *" sudo "* || " ${deploy_groups} " == *" admin "* ]]; then
  echo "${DEPLOY_USER} belongs to an administrative group; refusing to install deployment access." >&2
  exit 1
fi

install -d -o root -g "${DEPLOY_USER}" -m 0775 "${APP_ROOT}"
install -d -o "${DEPLOY_USER}" -g "${DEPLOY_USER}" -m 0755 \
  "${APP_ROOT}/incoming" \
  "${APP_ROOT}/releases"
install -d -o root -g root -m 0755 "${APP_ROOT}/bin"
install -o root -g root -m 0755 "${deploy_script}" "${APP_ROOT}/bin/deploy-release.sh"
install -o "${DEPLOY_USER}" -g "${DEPLOY_USER}" -m 0640 /dev/null "${APP_ROOT}/.deploy.lock"

install -d -o root -g root -m 0750 "${ENV_DIR}"
if [[ ! -e "${ENV_FILE}" ]]; then
  env_tmp="$(mktemp "${ENV_DIR}/.readneo.env.XXXXXX")"
  chmod 0600 "${env_tmp}"
  chown root:root "${env_tmp}"
  printf '%s\n' \
    'READNEO_WEREAD_API_KEY=' \
    'READNEO_API_TOKEN=' \
    '# Enable these two values together after generating a 32-byte master key:' \
    '# READNEO_MASTER_KEY=' \
    '# READNEO_DATABASE_PATH=/var/lib/readneo/readneo.db' \
    '# READNEO_PUBLIC_URL=https://readneo.example.com' > "${env_tmp}"
  mv -f -- "${env_tmp}" "${ENV_FILE}"
else
  chown root:root "${ENV_FILE}"
  chmod 0600 "${ENV_FILE}"
fi

install -o root -g root -m 0644 "${unit_template}" "${UNIT_FILE}"

sudoers_tmp="$(mktemp /tmp/readneo-sudoers.XXXXXX)"
trap 'rm -f -- "${sudoers_tmp:-}"' EXIT
cat > "${sudoers_tmp}" <<'SUDOERS'
readneo-deploy ALL=(root) NOPASSWD: /usr/bin/systemctl restart readneo.service, /usr/bin/systemctl is-active readneo.service
SUDOERS
chmod 0440 "${sudoers_tmp}"
visudo -cf "${sudoers_tmp}" >/dev/null
install -o root -g root -m 0440 "${sudoers_tmp}" "${SUDOERS_FILE}"
rm -f -- "${sudoers_tmp}"
trap - EXIT

systemctl daemon-reload
systemctl enable readneo.service

echo "readNeo server bootstrap is complete."
echo "Next: add the deployment public key to /home/${DEPLOY_USER}/.ssh/authorized_keys."
echo "Then populate ${ENV_FILE} and run the GitHub production deployment workflow."
