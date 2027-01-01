-- Receipts are visible to group members only. Avatars are writable by their owner only.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(13);

create function pg_temp.sign_in(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.sign_in(uuid) to authenticated, anon;

insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000000', 'asha@users.invalid', '{"provider":"email"}'),
  ('c0000000-0000-0000-0000-000000000000', 'chitra@users.invalid', '{"provider":"email"}');
insert into groups (id, name) values ('10000000-0000-0000-0000-000000000000', 'Goa');
insert into group_members (group_id, user_id, display_name, role) values
  ('10000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Asha', 'owner');

select results_eq($$ select id::text, public, file_size_limit from storage.buckets order by id $$,
  $$ values ('avatars', true, 307200::bigint), ('receipts', false, 307200::bigint) $$,
  'receipts are private and both buckets stop at 300 KB');

prepare add_file(text, text) as insert into storage.objects (bucket_id, name) values ($1, $2);

select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
select lives_ok($$ execute add_file('receipts', '10000000-0000-0000-0000-000000000000/e1/bill.webp') $$, 'member can add a receipt');
select throws_ok($$ execute add_file('receipts', 'bill.webp') $$, '42501', null, 'a receipt outside a group folder is refused');
select throws_ok($$ execute add_file('receipts', '20000000-0000-0000-0000-000000000000/e1/bill.webp') $$, '42501', null, 'a receipt in another group is refused');
select lives_ok($$ execute add_file('avatars', 'a0000000-0000-0000-0000-000000000000/me.webp') $$, 'user can add an avatar');
select throws_ok($$ execute add_file('avatars', 'c0000000-0000-0000-0000-000000000000/me.webp') $$, '42501', null, 'user cannot add an avatar for someone else');
select is((select count(*)::int from storage.objects where bucket_id = 'receipts'), 1, 'member can read the receipt');

select pg_temp.sign_in('c0000000-0000-0000-0000-000000000000');
select is((select count(*)::int from storage.objects), 0, 'stranger sees no files');
select throws_ok($$ execute add_file('receipts', '10000000-0000-0000-0000-000000000000/e1/fake.webp') $$, '42501', null, 'stranger cannot add a receipt');
update storage.objects set name = 'c0000000-0000-0000-0000-000000000000/stolen.webp';
select set_config('role', 'postgres', true);
select is((select count(*)::int from storage.objects where name like '%stolen%'), 0, 'stranger cannot move a file into their own folder');

select set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select count(*)::int from storage.objects), 0, 'signed-out caller cannot list files');
select throws_ok($$ execute add_file('receipts', '10000000-0000-0000-0000-000000000000/e1/fake.webp') $$, '42501', null, 'signed-out caller cannot add a receipt');
select throws_ok($$ execute add_file('avatars', 'a0000000-0000-0000-0000-000000000000/fake.webp') $$, '42501', null, 'signed-out caller cannot add an avatar');

select * from finish();
rollback;
