-- Sign-up rules, name changes and account deletion.
-- The local database may hold real accounts and groups, so every statement names its own rows.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(26);

-- Sign-up --------------------------------------------------------------------
prepare sign_up(text, text) as
  insert into auth.users (id, email, raw_app_meta_data) values (gen_random_uuid(), $1, $2::jsonb);

select throws_ok($$ execute sign_up(null, '{}') $$, '23514', 'signup_not_allowed', 'an anonymous account is refused');
select throws_ok($$ execute sign_up('x@evil.com', '{"provider":"github"}') $$, '23514', 'signup_not_allowed', 'another provider is refused');

insert into auth.users (id, email, encrypted_password, raw_app_meta_data, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000000', 'zz_asha@example.com', extensions.crypt('attacker', extensions.gen_salt('bf', 4)),
   '{"provider":"email"}', '{"display_name":"Rude name","username":"rude"}'),
  ('b0000000-0000-0000-0000-000000000000', 'zz_bala@example.com', null, '{"provider":"email"}', '{}'),
  ('c0000000-0000-0000-0000-000000000000', 'zz_chitra@gmail.com', null, '{"provider":"google"}',
   '{"full_name":"Chitra K","avatar_url":"https://lh3.googleusercontent.com/a/x=s96-c"}'),
  ('d0000000-0000-0000-0000-000000000000', 'zz_dev@gmail.com', null, '{"provider":"google"}',
   '{"name":"Dev","avatar_url":"https://evil.example/pixel.png"}');

select results_eq($$ select username, display_name, default_currency::text from profiles where id = 'a0000000-0000-0000-0000-000000000000' $$,
  $$ values (null::text, 'New user', 'INR') $$, 'details sent before the email is verified are ignored');
select results_eq($$ select username, display_name, avatar from profiles where id = 'c0000000-0000-0000-0000-000000000000' $$,
  $$ values (null::text, 'Chitra K', 'https://lh3.googleusercontent.com/a/x=s96-c') $$, 'a Google account gets its name and picture');
select is((select avatar from profiles where id = 'd0000000-0000-0000-0000-000000000000'), null, 'a picture from another site is dropped');

-- First verification ---------------------------------------------------------
select throws_ok($$ update auth.users set email_confirmed_at = now() where email = 'zz_asha@example.com' $$, '23514', 'email_confirmation_required',
  'an address is never accepted without an emailed code, even if Confirm email is off');
update auth.users set confirmation_sent_at = now(), email_confirmed_at = now() where email = 'zz_asha@example.com';
select is((select encrypted_password from auth.users where email = 'zz_asha@example.com'), null, 'a password set before verification is discarded');
select lives_ok($$ update auth.users set email_confirmed_at = now() where email = 'zz_chitra@gmail.com' $$, 'Google accounts are verified by Google');

-- Username sign-in -----------------------------------------------------------
update profiles set username = 'zz_asha', display_name = 'Asha R' where id = 'a0000000-0000-0000-0000-000000000000';
update profiles set username = 'zz_bala', display_name = 'zz_bala' where id = 'b0000000-0000-0000-0000-000000000000';
update auth.users set encrypted_password = extensions.crypt('right', extensions.gen_salt('bf', 4)) where email = 'zz_asha@example.com';

select is(public.login_email(' ZZ_ASHA ', 'right'), 'zz_asha@example.com', 'the right password gives the email');
select is(public.login_email('zz_asha', 'wrong'), null, 'a wrong password gives nothing');
select is(public.login_email('zz_nobody', 'right'), null, 'an unknown username gives nothing');
select is(public.login_email('zz_bala', ''), null, 'an account without a password cannot be opened');
do $$ begin for i in 1..9 loop perform public.login_email('zz_asha', 'wrong'); end loop; end $$;
select throws_ok($$ select public.login_email('zz_asha', 'right') $$, 'SK429', 'too_many_attempts', 'the 11th try is refused, even with the right password');
update private.login_attempts set window_start = now() - interval '16 minutes' where user_id = 'a0000000-0000-0000-0000-000000000000';
select is(public.login_email('zz_asha', 'right'), 'zz_asha@example.com', 'it works again after 15 minutes');
select is((select count(*)::int from private.login_attempts where user_id = 'a0000000-0000-0000-0000-000000000000'), 0, 'signing in clears the count');

-- Name changes ---------------------------------------------------------------
insert into groups (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'Goa'), ('20000000-0000-0000-0000-000000000000', 'Solo');
insert into group_members (id, group_id, user_id, display_name, role, left_at, created_at) values
  ('a1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Asha R', 'owner', null, '2026-01-01'),
  ('91000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', null, 'Guest', 'member', null, '2026-01-02'),
  ('d1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'd0000000-0000-0000-0000-000000000000', 'Dev', 'member', '2026-02-01', '2026-01-03'),
  ('b1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-000000000000', 'zz_bala', 'member', null, '2026-01-04'),
  ('c1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000000', 'Chitra K', 'member', null, '2026-01-05'),
  ('a2000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Asha R', 'owner', null, '2026-01-01'),
  ('92000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', null, 'Guest', 'member', null, '2026-01-01');

update profiles set display_name = 'Balaji' where username = 'zz_bala';
update profiles set display_name = 'Devan' where id = 'd0000000-0000-0000-0000-000000000000';
select is((select display_name from group_members where id = 'b1000000-0000-0000-0000-000000000000'), 'Balaji', 'a new name shows in the group');
select is((select display_name from group_members where id = 'd1000000-0000-0000-0000-000000000000'), 'Dev', 'a former member keeps the old name');

-- Deleting an account --------------------------------------------------------
insert into expenses (id, group_id, created_by_member_id, description, amount, currency, spent_on, category_id, split_method)
select v.id::uuid, v.g::uuid, v.m::uuid, 'Hotel', 9000, 'INR', '2026-12-01', (select id from categories where name = 'Travel' and owner_id is null), 'equal'
from (values ('e1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000000'),
             ('e2000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', 'a2000000-0000-0000-0000-000000000000')) v(id, g, m);
insert into expense_payers (expense_id, group_id, member_id, amount)
select id, group_id, created_by_member_id, 9000 from expenses where group_id in ('10000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000');
insert into expense_splits (expense_id, group_id, member_id, amount) values
  ('e1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000000', 4500),
  ('e1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'b1000000-0000-0000-0000-000000000000', 4500),
  ('e2000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', '92000000-0000-0000-0000-000000000000', 9000);
insert into categories (id, owner_id, name) values ('ca000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Pets');
insert into expenses (id, owner_id, amount, currency, spent_on, category_id) values
  ('e3000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 100, 'INR', '2026-12-01', 'ca000000-0000-0000-0000-000000000000');
insert into budgets (user_id, category_id, amount) values ('a0000000-0000-0000-0000-000000000000', 'ca000000-0000-0000-0000-000000000000', 100);
set constraints all immediate;
set constraints all deferred;

select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000000","role":"authenticated"}', true);
set local role authenticated;
select public.delete_my_account();
reset role;

select lives_ok('set constraints all immediate', 'deleting an account breaks no constraint');
select is((select count(*)::int from auth.users where id = 'a0000000-0000-0000-0000-000000000000'), 0, 'the sign-in is removed');
select is((select count(*)::int from profiles where id = 'a0000000-0000-0000-0000-000000000000'), 0, 'the profile is removed');
select results_eq($$ select user_id, display_name, role::text from group_members where id = 'a1000000-0000-0000-0000-000000000000' $$,
  $$ values (null::uuid, 'Deleted user', 'member') $$, 'the member row stays, without a name');
select results_eq($$ select member_id, amount from expense_splits where expense_id = 'e1000000-0000-0000-0000-000000000000' order by member_id $$,
  $$ values ('a1000000-0000-0000-0000-000000000000'::uuid, 4500::bigint), ('b1000000-0000-0000-0000-000000000000', 4500) $$,
  'shared history and amounts are unchanged');
select is((select display_name from group_members where group_id = '10000000-0000-0000-0000-000000000000' and role = 'owner'), 'Balaji',
  'the longest-standing active account becomes owner, not a guest or a former member');
select is((select count(*)::int from groups where id = '20000000-0000-0000-0000-000000000000'), 0, 'a group nobody can open any more is removed');
select is((select count(*)::int from expenses where id in ('e2000000-0000-0000-0000-000000000000', 'e3000000-0000-0000-0000-000000000000')), 0,
  'its expenses and the personal expenses are removed');

select set_config('request.jwt.claims', '{}', true);
select throws_ok('select public.delete_my_account()', '42501', 'not_signed_in', 'the function refuses a caller without a user');

select * from finish();
rollback;
