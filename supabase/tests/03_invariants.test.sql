-- Money and membership rules that hold even if an RPC has a bug.
-- The local database may hold real accounts and groups, so every statement names its own rows.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(20);

insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000000', 'asha@users.invalid', '{"provider":"email"}'),
  ('b0000000-0000-0000-0000-000000000000', 'bala@users.invalid', '{"provider":"email"}');
insert into groups (id, name) values
  ('10000000-0000-0000-0000-000000000000', 'Goa'), ('20000000-0000-0000-0000-000000000000', 'Flat');
insert into group_members (id, group_id, user_id, display_name, role) values
  ('a1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Asha', 'owner'),
  ('b1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-000000000000', 'Bala', 'member'),
  ('a2000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Asha', 'owner');

-- Writes one group expense and runs the commit-time checks.
create function pg_temp.add_expense(
  p_total bigint, p_paid bigint, p_owed_a bigint, p_owed_b bigint,
  p_currency currency_code default 'INR', p_payer uuid default 'a1000000-0000-0000-0000-000000000000'
) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid(); g uuid := '10000000-0000-0000-0000-000000000000';
begin
  set constraints all deferred;
  insert into expenses (id, group_id, created_by_member_id, description, amount, currency, spent_on, category_id, split_method)
  values (v_id, g, 'a1000000-0000-0000-0000-000000000000', 'Dinner', p_total, p_currency, '2026-12-01',
          (select id from categories where name = 'Travel' and owner_id is null), 'exact');
  insert into expense_payers (expense_id, group_id, member_id, amount) values (v_id, g, p_payer, p_paid);
  insert into expense_splits (expense_id, group_id, member_id, amount) values
    (v_id, g, 'a1000000-0000-0000-0000-000000000000', p_owed_a),
    (v_id, g, 'b1000000-0000-0000-0000-000000000000', p_owed_b);
  set constraints all immediate;
  return v_id;
end $$;

select lives_ok('select pg_temp.add_expense(10001, 10001, 5001, 5000)', 'balanced expense is accepted');
select lives_ok('select pg_temp.add_expense(10000, 10000, 10000, 0)', 'a zero share is accepted');
select throws_ok('select pg_temp.add_expense(10000, 9999, 5000, 5000)', '23514', 'expense_totals_mismatch', 'payments below the total are refused');
select throws_ok('select pg_temp.add_expense(10000, 10000, 5000, 4999)', '23514', 'expense_totals_mismatch', 'shares one paisa short are refused');
select throws_ok('select pg_temp.add_expense(10000, 10000, 5000, 5001)', '23514', 'expense_totals_mismatch', 'shares one paisa over are refused');
select throws_ok('select pg_temp.add_expense(10000, 10000, 10001, -1)', '23514', null, 'a negative share is refused');
select throws_ok('select pg_temp.add_expense(0, 0, 0, 0)', '23514', null, 'a zero expense is refused');
select throws_ok($$ select pg_temp.add_expense(10000, 10000, 5000, 5000, 'USD') $$, '23503', null, 'another currency is refused');
select throws_ok($$ select pg_temp.add_expense(10000, 10000, 5000, 5000, 'INR', 'a2000000-0000-0000-0000-000000000000') $$,
  '23503', null, 'a payer from another group is refused');

set constraints all immediate;
select throws_ok($$ update expenses set amount = amount + 1 where group_id = '10000000-0000-0000-0000-000000000000' $$, '23514', 'expense_totals_mismatch', 'changing only the total is refused');
select throws_ok($$ delete from expense_splits where group_id = '10000000-0000-0000-0000-000000000000' $$, '23514', 'expense_totals_mismatch', 'removing shares is refused');
select throws_ok($$ update groups set currency = 'USD' where id = '10000000-0000-0000-0000-000000000000' $$, '23503', null, 'currency is locked once used');
select lives_ok($$ update groups set currency = 'USD' where id = '20000000-0000-0000-0000-000000000000' $$, 'currency can change while the group is empty');

select throws_ok($$ insert into settlements (id, group_id, currency, from_member_id, to_member_id, amount, method, settled_on, created_by_member_id)
  values (gen_random_uuid(), '10000000-0000-0000-0000-000000000000', 'INR', 'a1000000-0000-0000-0000-000000000000',
  'a1000000-0000-0000-0000-000000000000', 100, 'cash', '2026-12-01', 'a1000000-0000-0000-0000-000000000000') $$,
  '23514', null, 'paying yourself is refused');
select throws_ok($$ update group_members set role = 'owner' where id = 'b1000000-0000-0000-0000-000000000000' $$, '23505', null, 'a second owner is refused');
select throws_ok($$ insert into group_members (group_id, user_id, display_name) values
  ('10000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-000000000000', 'Bala again') $$,
  '23505', null, 'joining twice is refused');

select throws_ok($$ insert into expenses (id, owner_id, group_id, amount, currency, spent_on, category_id)
  select gen_random_uuid(), 'a0000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 1, 'INR', '2026-12-01', id
  from categories limit 1 $$, '23514', null, 'an expense cannot be both personal and in a group');

insert into recurring_expenses (id, user_id, amount, category_id, frequency, start_on, next_on)
select 'f0000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 100, id, 'monthly', '2026-12-01', '2026-12-01'
from categories where name = 'Travel' and owner_id is null;
prepare occurrence as
  insert into expenses (id, owner_id, amount, currency, spent_on, category_id, recurring_id, recurring_on, deleted_at)
  select gen_random_uuid(), 'a0000000-0000-0000-0000-000000000000', 100, 'INR', '2026-12-01', id,
         'f0000000-0000-0000-0000-000000000000', '2026-12-01', now()
  from categories where name = 'Travel' and owner_id is null;
select lives_ok('occurrence', 'a recurring occurrence is created once');
select throws_ok('occurrence', '23505', null, 'the same occurrence is refused, even after it was deleted');

-- Back to normal: these checks wait for the commit.
set constraints all deferred;
delete from groups where id = '10000000-0000-0000-0000-000000000000';
select lives_ok('set constraints all immediate', 'a group with expenses can be removed as a whole');

select * from finish();
rollback;
