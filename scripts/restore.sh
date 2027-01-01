#!/usr/bin/env bash
# restore.sh FILE: puts a backup into the database that SUPABASE_DB_URL names, all of it or nothing.
# Only into a new project where "supabase db push" has made the tables. BACKUP_PASSWORD decrypts the file.
set -euo pipefail
file=$1
# gpg keeps its own files in the home folder otherwise.
export GNUPGHOME=$(mktemp -d)
trap 'rm -rf "$GNUPGHOME"' EXIT

{
  cat <<'SQL'
begin;
do $$ begin
  if exists (select from auth.users) then raise exception 'This database has accounts already. Restore into a new project, so that nothing gets lost.'; end if;
end $$;
-- The migrations add a few rows that are in the backup too.
do $$ begin
  execute (select 'truncate ' || string_agg(format('public.%I', tablename), ', ') from pg_tables where schemaname = 'public');
end $$;
-- The rows are right as they are: no triggers, and the tables may come in any order.
set session_replication_role = replica;
SQL
  gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$file" 3<<<"$BACKUP_PASSWORD" | gunzip
  echo 'commit;'
} | docker run --rm --interactive --env SUPABASE_DB_URL postgres:17 sh -c 'exec psql "$SUPABASE_DB_URL" --quiet --output /dev/null --set ON_ERROR_STOP=1'
echo "The backup is in the database."
