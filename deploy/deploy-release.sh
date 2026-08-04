#!/usr/bin/env bash
set -Eeuo pipefail
umask 027

readonly EXPECTED_USER="readneo-deploy"
readonly APP_ROOT="/opt/readneo"
readonly INCOMING_DIR="${APP_ROOT}/incoming"
readonly RELEASES_DIR="${APP_ROOT}/releases"
readonly CURRENT_LINK="${APP_ROOT}/current"
readonly LOCK_FILE="${APP_ROOT}/.deploy.lock"
readonly HEALTH_URL="http://127.0.0.1:3000/"

die() {
  echo "deploy-release: $*" >&2
  exit 1
}

cleanup_tree() {
  local target="${1:-}"
  [[ -n "${target}" && "${target}" == "${RELEASES_DIR}/.staging-"* ]] || return 0
  [[ -d "${target}" && ! -L "${target}" ]] || return 0
  find "${target}" -mindepth 1 -delete
  rmdir -- "${target}"
}

health_check() {
  local attempt
  for ((attempt = 1; attempt <= 30; attempt++)); do
    if sudo -n /usr/bin/systemctl is-active readneo.service >/dev/null 2>&1 \
      && curl --fail --silent --show-error --max-time 3 "${HEALTH_URL}" >/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

switch_current() {
  local target="${1}"
  local temp_link="${APP_ROOT}/.current-${$}-${RANDOM}"
  [[ "${target}" =~ ^releases/[0-9a-f]{40}$ ]] || die "refusing invalid current target"
  ln -s -- "${target}" "${temp_link}"
  mv -Tf -- "${temp_link}" "${CURRENT_LINK}"
}

[[ "$(id -un)" == "${EXPECTED_USER}" ]] || die "must run as ${EXPECTED_USER}"
[[ "$#" -eq 2 ]] || die "usage: deploy-release.sh <40-character-sha> <archive-path>"

sha="$1"
archive="$2"
[[ "${sha}" =~ ^[0-9a-f]{40}$ ]] || die "invalid release SHA"

expected_archive="${INCOMING_DIR}/readneo-${sha}.tar.gz"
[[ "${archive}" == "${expected_archive}" ]] || die "archive path does not match the release SHA"

for required_dir in "${APP_ROOT}" "${INCOMING_DIR}" "${RELEASES_DIR}"; do
  [[ -d "${required_dir}" && ! -L "${required_dir}" ]] || die "unsafe deployment directory: ${required_dir}"
done

[[ -f "${archive}" && ! -L "${archive}" ]] || die "archive is missing, not regular, or is a symlink"
[[ "$(realpath -e -- "${archive}")" == "${expected_archive}" ]] || die "archive resolves outside the incoming directory"
[[ "$(stat -c '%u' -- "${archive}")" == "$(id -u)" ]] || die "archive owner is not the deployment user"
archive_mode="$(stat -c '%a' -- "${archive}")"
(( (8#${archive_mode} & 8#022) == 0 )) || die "archive must not be group- or world-writable"

exec 9>"${LOCK_FILE}"
flock -n 9 || die "another deployment is already running"

release_dir="${RELEASES_DIR}/${sha}"
[[ ! -e "${release_dir}" && ! -L "${release_dir}" ]] || die "release already exists: ${sha}"

staging_dir="$(mktemp -d "${RELEASES_DIR}/.staging-${sha}.XXXXXX")"
chmod 0755 "${staging_dir}"
trap 'cleanup_tree "${staging_dir:-}"' EXIT

python3 - "${archive}" "${sha}" "${staging_dir}" <<'PY'
import pathlib
import posixpath
import sys
import tarfile

archive = sys.argv[1]
sha = sys.argv[2]
destination = sys.argv[3]
seen = set()
required = {"server.js", "RELEASE_SHA"}
members = []
links = []

with tarfile.open(archive, mode="r:gz") as bundle:
    for member in bundle.getmembers():
        raw = member.name
        if raw in (".", "./") and member.isdir():
            continue
        path = pathlib.PurePosixPath(raw)
        parts = tuple(part for part in path.parts if part not in ("", "."))
        if path.is_absolute() or not parts or ".." in parts:
            raise SystemExit(f"unsafe archive path: {raw!r}")
        normalized = "/".join(parts)
        if normalized in seen:
            raise SystemExit(f"duplicate archive path: {normalized!r}")
        seen.add(normalized)
        members.append((member, normalized))
        if member.issym():
            if pathlib.PurePosixPath(member.linkname).is_absolute():
                raise SystemExit(f"absolute symlink target: {raw!r}")
            target = posixpath.normpath(posixpath.join(posixpath.dirname(normalized), member.linkname))
            if target == ".." or target.startswith("../"):
                raise SystemExit(f"symlink escapes archive root: {raw!r}")
            links.append((normalized, target))
        elif not (member.isfile() or member.isdir()):
            raise SystemExit(f"unsupported archive entry type: {raw!r}")

    missing = required - seen
    if missing:
        raise SystemExit(f"archive is missing required files: {sorted(missing)!r}")

    for link, target in links:
        if target not in seen:
            raise SystemExit(f"dangling archive symlink: {link!r} -> {target!r}")

    release_member = next(member for member, normalized in members if normalized == "RELEASE_SHA")
    release_sha = bundle.extractfile(release_member)
    if release_sha is None or release_sha.read(128).decode("ascii", "strict").strip() != sha:
        raise SystemExit("archive RELEASE_SHA does not match requested SHA")

    bundle.extractall(path=destination, filter="data")
PY

[[ -f "${staging_dir}/server.js" && ! -L "${staging_dir}/server.js" ]] || die "standalone server.js is missing"
[[ -d "${staging_dir}/.next/static" && ! -L "${staging_dir}/.next/static" ]] || die "Next.js static assets are missing"
[[ -d "${staging_dir}/public" && ! -L "${staging_dir}/public" ]] || die "public assets are missing"
[[ -f "${staging_dir}/docs/private-api.md" && ! -L "${staging_dir}/docs/private-api.md" ]] \
  || die "private API documentation is missing"
[[ -x "${staging_dir}/scripts/readneo-admin.mjs" && ! -L "${staging_dir}/scripts/readneo-admin.mjs" ]] \
  || die "readNeo administrator CLI is missing or not executable"
[[ -f "${staging_dir}/lib/private-api-schema.mjs" && ! -L "${staging_dir}/lib/private-api-schema.mjs" ]] \
  || die "readNeo database schema module is missing"
while IFS= read -r -d '' link; do
  resolved_link="$(realpath -e -- "${link}")" || die "release contains an unresolved symlink"
  [[ "${resolved_link}" == "${staging_dir}/"* ]] || die "release symlink resolves outside the release"
done < <(find "${staging_dir}" -type l -print0)

# The deployment process uses a restrictive umask, while the application runs
# as a separate unprivileged user. Release artifacts never contain secrets, so
# normalize their read/traverse permissions before handing them to systemd.
find "${staging_dir}" -type d -exec chmod u+rwx,go+rx {} +
find "${staging_dir}" -type f -exec chmod u+rw,go+r,go-w {} +

[[ -r "${staging_dir}/node_modules/next/package.json" ]] \
  || die "Next.js runtime is not readable after extraction"

mv -- "${staging_dir}" "${release_dir}"
trap - EXIT

had_current=false
old_target=""
if [[ -e "${CURRENT_LINK}" || -L "${CURRENT_LINK}" ]]; then
  [[ -L "${CURRENT_LINK}" ]] || die "current exists but is not a symlink"
  old_target="$(readlink -- "${CURRENT_LINK}")"
  [[ "${old_target}" =~ ^releases/[0-9a-f]{40}$ ]] || die "current points outside managed releases"
  [[ -d "${APP_ROOT}/${old_target}" && ! -L "${APP_ROOT}/${old_target}" ]] || die "current release target is invalid"
  had_current=true
fi

switch_current "releases/${sha}"

if ! sudo -n /usr/bin/systemctl restart readneo.service || ! health_check; then
  echo "New release failed its health check; restoring the previous release." >&2
  if [[ "${had_current}" == true ]]; then
    switch_current "${old_target}"
  else
    [[ -L "${CURRENT_LINK}" ]] && unlink -- "${CURRENT_LINK}"
  fi
  sudo -n /usr/bin/systemctl restart readneo.service || true
  if [[ -d "${release_dir}" && ! -L "${release_dir}" ]]; then
    find "${release_dir}" -mindepth 1 -delete
    rmdir -- "${release_dir}"
  fi
  unlink -- "${archive}" || true
  die "release ${sha} failed; rollback attempted"
fi

current_target="$(readlink -- "${CURRENT_LINK}")"
mapfile -t expired_releases < <(
  find "${RELEASES_DIR}" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended \
    -regex '.*/[0-9a-f]{40}' -printf '%T@ %f\n' \
    | sort -nr \
    | awk 'NR > 3 { print $2 }'
)

for expired_sha in "${expired_releases[@]}"; do
  [[ "${expired_sha}" =~ ^[0-9a-f]{40}$ ]] || continue
  [[ "releases/${expired_sha}" != "${current_target}" ]] || continue
  expired_dir="${RELEASES_DIR}/${expired_sha}"
  [[ -d "${expired_dir}" && ! -L "${expired_dir}" ]] || continue
  find "${expired_dir}" -mindepth 1 -delete
  rmdir -- "${expired_dir}"
done

unlink -- "${archive}"
echo "Release ${sha} is active."
