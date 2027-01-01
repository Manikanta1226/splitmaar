-- Balances, debts and payments. Asha owns the group, Bala and the guest Ravi are in it,
-- Dev has left it, Chitra is a stranger with a group of her own.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(63);

create function pg_temp.sign_in(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

insert into auth.users (id, email, raw_app_meta_data)
select id::uuid, name || '@users.invalid', '{"provider":"email"}'
from (values ('a0000000-0000-0000-0000-000000000000', 'asha'), ('b0000000-0000-0000-0000-000000000000', 'bala'),
             ('c0000000-0000-0000-0000-000000000000', 'chitra'), ('d0000000-0000-0000-0000-000000000000', 'dev')) v(id, name);
insert into groups (id, name) values ('10000000-0000-0000-0000-000000000000', 'Goa'), ('20000000-0000-0000-0000-000000000000', 'Flat');
insert into group_members (id, group_id, user_id, display_name, role, left_at) values
  ('a1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Asha', 'owner', null),
  ('b1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-000000000000', 'Bala', 'member', null),
  ('d1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'd0000000-0000-0000-0000-000000000000', 'Dev', 'member', now()),
  ('f1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', null, 'Ravi', 'member', null),
  ('c2000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000000', 'Chitra', 'owner', null);

-- Members and records are written with two letters: a1, e1, 51.
create function pg_temp.id(p_short text) returns uuid language sql as $$ select (p_short || '000000-0000-0000-0000-000000000000')::uuid $$;
create function pg_temp.spend(p_id text, p_paid jsonb, p_owed jsonb, p_version integer default null) returns integer language sql as $$
  select public.save_group_expense(pg_temp.id(p_id), pg_temp.id('10'), 'Dinner',
    (select sum(value::bigint)::bigint from jsonb_each_text(p_paid)), '2026-12-01',
    (select id from public.categories where name = 'Travel' and owner_id is null), 'exact',
    (select jsonb_agg(jsonb_build_object('member_id', pg_temp.id(key), 'amount', value)) from jsonb_each(p_paid)),
    (select jsonb_agg(jsonb_build_object('member_id', pg_temp.id(key), 'amount', value)) from jsonb_each(p_owed)), p_version => p_version) $$;
create function pg_temp.pay(p_id text, p_from text, p_to text, p_amount bigint, p_method settlement_method default 'cash',
  p_note text default '', p_on date default '2026-12-02', p_group text default '10') returns void language sql as $$
  select public.record_settlement(pg_temp.id(p_id), pg_temp.id(p_group), pg_temp.id(p_from), pg_temp.id(p_to), p_amount, p_method, p_on, p_note) $$;
-- "a1 20000, b1 -10000", through the functions that the app calls.
create function pg_temp.balances() returns text language sql as $$
  select string_agg(left(member_id::text, 2) || ' ' || balance, ', ' order by member_id) from public.group_balances(pg_temp.id('10')) where balance <> 0 $$;
create function pg_temp.debts() returns text language sql as $$
  select string_agg(left(from_member_id::text, 2) || '>' || left(to_member_id::text, 2) || ' ' || amount, ', ' order by from_member_id, to_member_id)
  from public.group_debts(pg_temp.id('10')) $$;
grant execute on all functions in schema pg_temp to authenticated;

-- Reading balances -----------------------------------------------------------
select pg_temp.sign_in(pg_temp.id('a0'));
select is(pg_temp.balances(), null, 'a new group is even');
select is(pg_temp.debts(), null, 'and nobody owes anybody');
select pg_temp.spend('e1', '{"a1":30000}', '{"a1":10000,"b1":10000,"f1":10000}');
select is(pg_temp.balances(), 'a1 20000, b1 -10000, f1 -10000', 'balances follow an expense');
select is(pg_temp.debts(), 'b1>a1 10000, f1>a1 10000', 'debts go to the person who paid');
select is((select count(*)::int from group_balances(pg_temp.id('10'))), 4, 'someone who left is listed too, for old records');
select pg_temp.spend('e2', '{"a1":7000,"b1":3000}', '{"f1":10000}');
select is(pg_temp.debts(), 'b1>a1 10000, f1>a1 17000, f1>b1 3000', 'an expense with two payers is owed to both');
select pg_temp.spend('e3', '{"b1":4000}', '{"a1":4000}');
select is(pg_temp.debts(), 'b1>a1 6000, f1>a1 17000, f1>b1 3000', 'debts between the same two people cancel out');
select is(pg_temp.balances(), 'a1 23000, b1 -3000, f1 -20000', 'balances say the same as the debts');
select results_eq('select id, name, currency::text, member_count, balance from my_groups()',
  $$ values (pg_temp.id('10'), 'Goa', 'INR', 3, 23000::bigint) $$, 'the list of groups shows the caller''s own balance');
select pg_temp.sign_in(pg_temp.id('b0'));
select results_eq('select id, balance from my_groups()', $$ values (pg_temp.id('10'), -3000::bigint) $$, 'each person sees their own');

-- Recording payments ---------------------------------------------------------
select lives_ok($$ select pg_temp.pay('51', 'b1', 'a1', 2000, 'upi', '  for the hotel ') $$, 'a member can record a payment');
select results_eq('select from_member_id, to_member_id, amount, currency::text, method::text, settled_on, note, created_by_member_id from settlements',
  $$ values (pg_temp.id('b1'), pg_temp.id('a1'), 2000::bigint, 'INR', 'upi', '2026-12-02'::date, 'for the hotel', pg_temp.id('b1')) $$,
  'it is saved with the group''s currency');
select is(pg_temp.balances(), 'a1 21000, b1 -1000, f1 -20000', 'a partial payment leaves the rest');
select is(pg_temp.debts(), 'b1>a1 4000, f1>a1 17000, f1>b1 3000', 'and comes off what the two owe each other');
select results_eq('select action::text, actor_member_id, entity_id, summary from activity_log order by id desc limit 1',
  $$ values ('settlement_added', pg_temp.id('b1'), pg_temp.id('51'),
    jsonb_build_object('from', pg_temp.id('b1'), 'to', pg_temp.id('a1'), 'amount', 2000, 'method', 'upi')) $$, 'the feed says who paid whom');
select lives_ok($$ select pg_temp.pay('51', 'b1', 'a1', 2000, 'upi', 'for the hotel') $$, 'a retry is accepted');
select is((select count(*)::int from settlements) + (select count(*)::int from activity_log where action = 'settlement_added'), 2, 'a retry adds nothing');
select throws_ok($$ select pg_temp.pay('51', 'b1', 'a1', 2500, 'upi', 'for the hotel') $$, 'SK010', 'settlement_differs', 'the same payment cannot come back with another amount');
select throws_ok($$ select pg_temp.pay('51', 'f1', 'a1', 2000, 'upi', 'for the hotel') $$, 'SK010', 'settlement_differs', 'or from someone else');
select lives_ok($$ select pg_temp.pay('52', 'f1', 'a1', 17000) $$, 'a member can record a payment between two others, one of them a guest');
select is(pg_temp.balances(), 'a1 4000, b1 -1000, f1 -3000', 'it counts for those two, not for the person who recorded it');

select is((select created_by_member_id from settlements where id = pg_temp.id('52')), pg_temp.id('b1'), 'and the payment says who that was');

-- What the server refuses ----------------------------------------------------
select throws_ok($$ select pg_temp.pay('5f', 'b1', 'a1', 0) $$, '23514', null, 'a payment of nothing');
select throws_ok($$ select pg_temp.pay('5f', 'b1', 'a1', -100) $$, '23514', null, 'a negative payment');
select throws_ok($$ select pg_temp.pay('5f', 'b1', 'a1', 100000000001) $$, '23514', null, 'more than the limit');
select throws_ok($$ select pg_temp.pay('5f', 'b1', 'b1', 100) $$, '23514', null, 'a payment to oneself');
select throws_ok($$ select pg_temp.pay('5f', 'b1', 'c2', 100) $$, '23514', 'member_not_in_group', 'a member of another group');
select throws_ok($$ select pg_temp.pay('5f', 'b1', 'd1', 100) $$, '23514', 'member_not_in_group', 'someone who left');
select throws_ok($$ select pg_temp.pay('5f', 'b1', null, 100) $$, '23514', 'member_not_in_group', 'nobody');
select throws_ok($$ select pg_temp.pay('5f', 'b1', 'a1', 100, p_on => '0026-12-01') $$, '23514', null, 'a mistyped year');
select throws_ok($$ select pg_temp.pay('5f', 'b1', 'a1', 100, p_note => repeat('x', 201)) $$, '23514', null, 'a note that is too long');
select throws_ok($$ insert into settlements (id, group_id, currency, from_member_id, to_member_id, amount, method, settled_on, created_by_member_id)
  values (pg_temp.id('5f'), pg_temp.id('10'), 'INR', pg_temp.id('b1'), pg_temp.id('a1'), 1, 'cash', '2026-12-02', pg_temp.id('b1')) $$, '42501', null, 'a direct insert');
select throws_ok($$ update settlements set amount = 1 $$, '42501', null, 'a direct change');
select throws_ok($$ delete from settlements $$, '42501', null, 'a direct delete');
select is((select count(*)::int from settlements), 2, 'none of them left anything behind');

-- Changes after a payment ----------------------------------------------------
select is(pg_temp.spend('e1', '{"a1":36000}', '{"a1":12000,"b1":12000,"f1":12000}', 1), 2, 'an expense can be edited after a payment');
select is(pg_temp.balances(), 'a1 8000, b1 -3000, f1 -5000', 'the difference is owed');
select delete_expense(pg_temp.id('e1'), 2);
select is(pg_temp.balances(), 'a1 -16000, b1 9000, f1 7000', 'after deleting the expense, what was paid is owed back');
select is(pg_temp.debts(), 'a1>b1 6000, a1>f1 10000, f1>b1 3000', 'the debts turn around with it');
select lives_ok($$ select delete_settlement(pg_temp.id('52')) $$, 'any member can delete a payment');
select is(pg_temp.balances(), 'a1 1000, b1 9000, f1 -10000', 'the debt comes back');
select is(pg_temp.debts(), 'a1>b1 6000, f1>a1 7000, f1>b1 3000', 'for the two people it was between');
select lives_ok($$ select delete_settlement(pg_temp.id('52')) $$, 'a delete can be retried');
select is((select array_agg(action::text || ' ' || (summary ->> 'amount')) from activity_log where action = 'settlement_deleted'),
  array['settlement_deleted 17000'], 'the feed says it once');
select is((select count(*)::int from settlements), 1, 'a deleted payment is hidden');
select lives_ok($$ select pg_temp.pay('52', 'f1', 'a1', 17000) $$, 'a late retry of a deleted payment is accepted');
select is(pg_temp.balances(), 'a1 1000, b1 9000, f1 -10000', 'but does not bring it back');

-- Settling to zero, and leaving ----------------------------------------------
select pg_temp.pay('53', 'f1', 'b1', 9000);
select pg_temp.pay('54', 'f1', 'a1', 1000);
select is(pg_temp.balances(), null, 'full payments bring everyone to zero');
select lives_ok($$ select remove_member(pg_temp.id('b1')) $$, 'then a member can leave');
select pg_temp.sign_in(pg_temp.id('a0'));
select throws_ok($$ select delete_settlement(pg_temp.id('53')) $$, 'SK005', 'former_member_balance', 'a payment of someone who left cannot be deleted');
select is(pg_temp.balances(), null, 'the refused delete changed nothing');

-- Simplify debts -------------------------------------------------------------
select pg_temp.sign_in(pg_temp.id('c0'));
select throws_ok($$ select update_group(pg_temp.id('10'), p_simplify_debts => false) $$, '42501', 'not_a_member', 'a stranger cannot switch it');
select set_config('role', 'postgres', true);
update group_members set left_at = null where id = pg_temp.id('b1');
select pg_temp.sign_in(pg_temp.id('b0'));
select lives_ok($$ select update_group(pg_temp.id('10'), p_simplify_debts => false) $$, 'any member can switch it off');
select throws_ok($$ select update_group(pg_temp.id('10'), p_simplify_debts => true, p_name => 'x') $$, 'SK003', 'owner_only', 'but not change anything else along with it');
select results_eq('select simplify_debts, name from groups', $$ values (false, 'Goa') $$, 'only the switch has changed');

-- Two people paid for two others ---------------------------------------------
select add_guest(pg_temp.id('71'), pg_temp.id('10'), 'Gita');
select pg_temp.spend('e4', '{"a1":70,"b1":30}', '{"71":50,"f1":50}');
select is(pg_temp.debts(), '71>a1 50, a1>b1 6000, b1>f1 5970, f1>a1 6020', 'the shares are lined up in member id order');
select pg_temp.pay('55', '71', 'a1', 50);
select is(pg_temp.debts(), 'a1>b1 6000, b1>f1 5970, f1>a1 6020', 'a debt that is paid off is no longer listed');

-- A stranger gets nowhere ----------------------------------------------------
select pg_temp.sign_in(pg_temp.id('c0'));
select is((select array_agg(id) from my_groups()), array[pg_temp.id('20')], 'a stranger does not see the group in the list');
select throws_ok($$ select * from group_balances(pg_temp.id('10')) $$, '42501', 'not_a_member', 'or its balances');
select throws_ok($$ select * from group_debts(pg_temp.id('10')) $$, '42501', 'not_a_member', 'or its debts');
select throws_ok($$ select pg_temp.pay('5f', 'b1', 'a1', 100) $$, '42501', 'not_a_member', 'cannot record a payment');
select throws_ok($$ select delete_settlement(pg_temp.id('54')) $$, '42501', 'not_a_member', 'cannot delete one');
select throws_ok($$ select pg_temp.pay('54', 'c2', 'c2', 1000, p_group => '20') $$, '42501', 'not_in_this_group', 'cannot pull one into their own group');

select * from finish();
rollback;
