#!/usr/bin/env bash
# backup.sh FILE: saves the data of the database that SUPABASE_DB_URL names, encrypted with BACKUP_PASSWORD.
# Only data: the migrations in this project make the tables. README.md says how to restore it.
set -euo pipefail
file=$1
if [ "${#BACKUP_PASSWORD}" -lt 20 ]; then
  echo "::error::BACKUP_PASSWORD is too short. In a public repository it is all that protects the backup. Use at least 20 random characters."
  exit 1
fi
# gpg keeps its own files in the home folder otherwise.
export GNUPGHOME=$(mktemp -d)
plain=$GNUPGHOME/plain
trap 'rm -rf "$GNUPGHOME"' EXIT

# The tables of the app, and the accounts of its users. pg_dump runs in a container, because it must not be older than the database.
docker run --rm --env SUPABASE_DB_URL postgres:17 sh -c \
  'exec pg_dump "$SUPABASE_DB_URL" --data-only --no-owner --table "public.*" --table auth.users --table auth.identities' | gzip > "$plain"

# A backup that nobody can read is worse than an error today.
rows=$(gunzip -c "$plain" | grep -c '^COPY ')
gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 --output "$file" "$plain" 3<<<"$BACKUP_PASSWORD"
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$file" 3<<<"$BACKUP_PASSWORD" | cmp - "$plain"
echo "Saved $rows tables in $file, $(wc -c < "$file") bytes"
