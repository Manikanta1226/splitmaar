-- Checks that apply to every table and function, including ones added later.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(9);

select is_empty(
  $$ select relname from pg_class
     where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity $$,
  'every public table has RLS enabled');

select is_empty(
  $$ select table_name, privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee in ('anon', 'PUBLIC') $$,
  'signed-out users have no table privileges');

select results_eq(
  $$ select p.proname::text collate "default" from pg_proc p
     where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
     order by 1 $$,
  array['login_email', 'ping'],
  'signed-out users can call only ping() and username sign-in');

select is_empty(
  $$ select p.oid::regprocedure from pg_proc p
     where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
       and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false) $$,
  'every SECURITY DEFINER function has a fixed empty search_path');

select results_eq(
  $$ select p.proname::text collate "default" from pg_proc p
     where p.pronamespace = 'private'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
     order by 1 $$,
  array['my_group_ids', 'my_member_ids', 'my_peer_ids'],
  'signed-in users can execute only the three policy helpers in private');

select results_eq(
  $$ select distinct c.table_name::text collate "default" from information_schema.column_privileges c
     where c.table_schema = 'public' and c.grantee = 'authenticated' and c.privilege_type in ('INSERT', 'UPDATE')
     order by 1 $$,
  array['budgets', 'categories', 'profiles', 'recurring_expenses'],
  'signed-in users can write directly only to their personal settings');

select is_empty(
  $$ select column_name from information_schema.columns
     where table_schema = 'public' and (column_name like '%amount' or column_name = 'budget') and data_type <> 'bigint' $$,
  'every amount is bigint');

select results_eq(
  $$ select tablename::text collate "default" from pg_publication_tables where pubname = 'supabase_realtime' $$,
  array['activity_log'],
  'only activity_log is sent over realtime');
select results_eq(
  $$ select pubinsert, pubupdate, pubdelete, pubtruncate from pg_publication where pubname = 'supabase_realtime' $$,
  $$ values (true, false, false, false) $$,
  'and only new lines: access to a deleted one cannot be checked');

select * from finish();
rollback;
