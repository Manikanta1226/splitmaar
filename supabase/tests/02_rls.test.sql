-- Asha and Bala share a group. Chitra is a stranger. Dev has left the group.
-- The local database may hold real accounts and groups, so every statement names its own rows.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(50);

create function pg_temp.sign_in(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.sign_in(uuid) to authenticated, anon;

insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000000', 'zz_asha@users.invalid', '{"provider":"email"}'),
  ('b0000000-0000-0000-0000-000000000000', 'zz_bala@users.invalid', '{"provider":"email"}'),
  ('c0000000-0000-0000-0000-000000000000', 'zz_chitra@users.invalid', '{"provider":"email"}'),
  ('d0000000-0000-0000-0000-000000000000', 'zz_dev@users.invalid', '{"provider":"email"}');
update profiles p set username = split_part(u.email, '@', 1), display_name = split_part(u.email, '@', 1) from auth.users u where u.id = p.id;
update profiles set upi_id = 'asha@okbank' where id = 'a0000000-0000-0000-0000-000000000000';

insert into groups (id, name) values ('10000000-0000-0000-0000-000000000000', 'Goa');
insert into group_members (id, group_id, user_id, display_name, role, left_at) values
  ('a1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Asha', 'owner', null),
  ('b1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-000000000000', 'Bala', 'member', null),
  ('d1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'd0000000-0000-0000-0000-000000000000', 'Dev', 'member', now());
insert into group_invites (group_id, code, created_by_member_id) values
  ('10000000-0000-0000-0000-000000000000', 'ABCDEFGHJK', 'a1000000-0000-0000-0000-000000000000');

insert into categories (id, owner_id, name) values
  ('ca000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Asha private');

insert into expenses (id, group_id, created_by_member_id, description, amount, currency, spent_on, category_id, split_method, deleted_at)
select v.id::uuid, '10000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000000', v.d, 10000, 'INR', '2026-12-01',
       (select id from categories where name = 'Travel' and owner_id is null), 'equal', v.del::timestamptz
from (values ('e1000000-0000-0000-0000-000000000000', 'Taxi', null),
             ('e2000000-0000-0000-0000-000000000000', 'Deleted taxi', '2026-12-02')) v(id, d, del);
insert into expense_payers (expense_id, group_id, member_id, amount)
select id, group_id, 'a1000000-0000-0000-0000-000000000000', 10000 from expenses where group_id = '10000000-0000-0000-0000-000000000000';
insert into expense_splits (expense_id, group_id, member_id, amount)
select e.id, e.group_id, m.id, 5000 from expenses e join group_members m on m.group_id = e.group_id and m.left_at is null where e.group_id = '10000000-0000-0000-0000-000000000000';
insert into expense_items (expense_id, group_id, name, amount, member_ids) values
  ('e1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'Fare', 10000, array['a1000000-0000-0000-0000-000000000000'::uuid]);
insert into expenses (id, owner_id, description, amount, currency, spent_on, category_id) values
  ('e3000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Secret gift', 5000, 'INR', '2026-12-01',
   'ca000000-0000-0000-0000-000000000000');
insert into settlements (id, group_id, currency, from_member_id, to_member_id, amount, method, settled_on, created_by_member_id) values
  ('51000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'INR', 'b1000000-0000-0000-0000-000000000000',
   'a1000000-0000-0000-0000-000000000000', 1000, 'upi', '2026-12-03', 'b1000000-0000-0000-0000-000000000000');
insert into comments (expense_id, group_id, member_id, body) values
  ('e1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000000', 'hi');
insert into activity_log (group_id, actor_member_id, action) values
  ('10000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000000', 'group_created');
insert into budgets (user_id, amount) values ('a0000000-0000-0000-0000-000000000000', 100000);
insert into recurring_expenses (user_id, amount, category_id, frequency, start_on, next_on) values
  ('a0000000-0000-0000-0000-000000000000', 100, 'ca000000-0000-0000-0000-000000000000', 'monthly', '2026-12-01', '2026-12-01');
set constraints all immediate;

-- A member sees the group ---------------------------------------------------
select pg_temp.sign_in('b0000000-0000-0000-0000-000000000000');
select is((select count(*)::int from groups), 1, 'member sees the group');
select is((select count(*)::int from group_members), 3, 'member sees all members, with no policy recursion');
select results_eq('select description from expenses', array['Taxi'], 'member sees live group expenses, not deleted or personal ones');
select is((select count(*)::int from expense_payers where expense_id = 'e1000000-0000-0000-0000-000000000000'), 1, 'member sees payers');
select is((select count(*)::int from expense_splits where expense_id = 'e1000000-0000-0000-0000-000000000000'), 2, 'member sees shares');
select is((select count(*)::int from expense_items), 1, 'member sees items');
select is((select count(*)::int from settlements), 1, 'member sees settlements');
select is((select count(*)::int from comments), 1, 'member sees comments');
select is((select count(*)::int from activity_log), 1, 'member sees activity');
select is((select upi_id from profiles where username = 'zz_asha'), 'asha@okbank', 'member sees the UPI ID of someone in the group');
select throws_ok('select * from group_invites', '42501', null, 'even a member cannot list invites');
select is((select count(*)::int from budgets), 0, 'member cannot see another member''s budgets');
select is((select count(*)::int from recurring_expenses), 0, 'member cannot see another member''s recurring expenses');
select is((select count(*)::int from categories where owner_id is not null), 0, 'member cannot see another member''s categories');

-- A member still cannot write around the RPCs -------------------------------
select throws_ok($$ update groups set name = 'x' $$, '42501', null, 'member cannot update groups directly');
select throws_ok($$ update group_members set role = 'owner' $$, '42501', null, 'member cannot promote themselves');
select throws_ok($$ delete from expenses $$, '42501', null, 'member cannot delete expenses directly');
select throws_ok($$ update expense_splits set amount = 0 $$, '42501', null, 'member cannot change shares directly');
select throws_ok($$ update settlements set amount = 1 $$, '42501', null, 'member cannot change settlements directly');
select throws_ok($$ insert into activity_log (group_id, actor_member_id, action) values
  ('10000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000000', 'group_updated') $$,
  '42501', null, 'member cannot forge activity');

-- Own profile only ----------------------------------------------------------
select lives_ok($$ update profiles set upi_id = 'bala@upi' where username = 'zz_bala' $$, 'user can change own UPI ID');
update profiles set display_name = 'Hacked' where username = 'zz_asha';
select is((select display_name from profiles where username = 'zz_asha'), 'zz_asha', 'user cannot change another profile');
select throws_ok($$ update profiles set username = 'zz_asha' where username = 'zz_bala' $$, '23505', null, 'a username in use cannot be taken');
select throws_ok($$ update profiles set id = gen_random_uuid() $$, '42501', null, 'the profile id cannot be changed');
select throws_ok($$ update profiles set avatar = 'https://tracker.example/x.png' where username = 'zz_bala' $$, '23514', null,
  'avatar cannot point to an arbitrary site');
select throws_ok($$ update profiles set avatar = 'a0000000-0000-0000-0000-000000000000/x.webp' where username = 'zz_bala' $$, '23514', null,
  'avatar cannot use another user''s folder');

-- Personal settings cannot reach other people's rows ------------------------
select throws_ok($$ insert into budgets (user_id, amount) values ('a0000000-0000-0000-0000-000000000000', 1) $$,
  '42501', null, 'cannot add a budget for someone else');
select throws_ok($$ insert into budgets (user_id, category_id, amount) values
  ('b0000000-0000-0000-0000-000000000000', 'ca000000-0000-0000-0000-000000000000', 1) $$,
  '42501', null, 'cannot use someone else''s category');
select throws_ok($$ insert into categories (owner_id, name) values (null, 'Fake default') $$, '42501', null, 'cannot add a default category');
select lives_ok($$ insert into categories (owner_id, name) values ('b0000000-0000-0000-0000-000000000000', 'Pets') $$, 'can add own category');
update categories set name = 'Renamed' where name = 'Travel';
select is((select count(*)::int from categories where name = 'Travel'), 1, 'cannot change a default category');

-- A stranger sees and does nothing ------------------------------------------
select pg_temp.sign_in('c0000000-0000-0000-0000-000000000000');
select is((select count(*)::int from groups), 0, 'stranger sees no groups');
select is((select count(*)::int from group_members), 0, 'stranger sees no members');
select is((select count(*)::int from expenses), 0, 'stranger sees no expenses');
select is((select count(*)::int from expense_payers), 0, 'stranger sees no payers');
select is((select count(*)::int from expense_splits), 0, 'stranger sees no shares');
select is((select count(*)::int from expense_items), 0, 'stranger sees no items');
select is((select count(*)::int from settlements), 0, 'stranger sees no settlements');
select is((select count(*)::int from comments), 0, 'stranger sees no comments');
select is((select count(*)::int from activity_log), 0, 'stranger sees no activity');
select results_eq('select username from profiles', array['zz_chitra'], 'stranger sees only their own profile and UPI ID');
select throws_ok('select * from group_invites', '42501', null, 'stranger cannot list invites');
select throws_ok($$ insert into group_members (group_id, user_id, display_name) values
  ('10000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000000', 'Chitra') $$,
  '42501', null, 'stranger cannot add themselves to a group');
select throws_ok($$ insert into expenses (id, group_id, amount, currency, spent_on, category_id) select gen_random_uuid(),
  '10000000-0000-0000-0000-000000000000', 1, 'INR', '2026-12-01', id from categories limit 1 $$,
  '42501', null, 'stranger cannot add a group expense');

-- Someone who left loses access ---------------------------------------------
select pg_temp.sign_in('d0000000-0000-0000-0000-000000000000');
select is((select count(*)::int from expenses) + (select count(*)::int from groups), 0, 'former member sees nothing');
select results_eq('select username from profiles', array['zz_dev'], 'former member no longer sees UPI IDs');

-- Signed out ----------------------------------------------------------------
select set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok('select * from profiles', '42501', null, 'signed-out caller cannot read profiles');
select throws_ok('select * from categories', '42501', null, 'signed-out caller cannot read even default categories');
select throws_ok('select public.delete_my_account()', '42501', null, 'signed-out caller cannot call account functions');
select is(public.ping(), 1, 'signed-out caller can ping');

select * from finish();
rollback;
