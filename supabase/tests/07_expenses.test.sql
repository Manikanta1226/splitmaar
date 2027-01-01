-- Shared expenses and comments. Asha, Bala and the guest Ravi are in the group, Dev
-- has left it, Chitra is a stranger.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(59);

create function pg_temp.sign_in(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.sign_in(uuid) to authenticated;

insert into auth.users (id, email, raw_app_meta_data)
select id::uuid, name || '@users.invalid', '{"provider":"email"}'
from (values ('a0000000-0000-0000-0000-000000000000', 'asha'), ('b0000000-0000-0000-0000-000000000000', 'bala'),
             ('c0000000-0000-0000-0000-000000000000', 'chitra'), ('d0000000-0000-0000-0000-000000000000', 'dev')) v(id, name);
insert into groups (id, name) values ('10000000-0000-0000-0000-000000000000', 'Goa'), ('20000000-0000-0000-0000-000000000000', 'Flat');
insert into group_members (id, group_id, user_id, display_name, role) values
  ('a1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-000000000000', 'Asha', 'owner'),
  ('b1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-000000000000', 'Bala', 'member'),
  ('d1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'd0000000-0000-0000-0000-000000000000', 'Dev', 'member'),
  ('f1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', null, 'Ravi', 'member'),
  ('c2000000-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000000', 'Chitra', 'owner');

-- save('e1', 10000, payers, splits, ...). Members are written as letters: {"a": 5000}.
create function pg_temp.rows(p_amounts jsonb) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('member_id', case when length(key) > 1 then key
    else key || case key when 'c' then '2' else '1' end || '000000-0000-0000-0000-000000000000' end, 'amount', value)), '[]')
  from jsonb_each(p_amounts) $$;
create function pg_temp.save(
  p_id text, p_amount bigint, p_payers jsonb, p_splits jsonb, p_version integer default null, p_description text default 'Dinner',
  p_method split_method default 'exact', p_items jsonb default '[]', p_receipt text default null, p_on date default '2026-12-01',
  p_category text default 'Travel', p_group uuid default '10000000-0000-0000-0000-000000000000'
) returns integer language sql as $$
  select public.save_group_expense((p_id || '000000-0000-0000-0000-000000000000')::uuid, p_group, p_description, p_amount, p_on,
    coalesce((select id from public.categories where name = p_category), 'ca000000-0000-0000-0000-000000000000'), p_method, pg_temp.rows(p_payers), pg_temp.rows(p_splits), p_items, p_receipt, p_version) $$;
create function pg_temp.balances() returns text language sql security definer as $$
  select string_agg(m.display_name || ' ' || b.balance, ', ' order by m.display_name)
  from private.group_balances('10000000-0000-0000-0000-000000000000') b join public.group_members m on m.id = b.member_id $$;
grant execute on all functions in schema pg_temp to authenticated;

-- Adding ---------------------------------------------------------------------
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
select is(pg_temp.save('e1', 10000, '{"a":10000}', '{"a":3334,"b":3333,"f":3333}'), 1, 'an expense starts at version 1');
select is(pg_temp.balances(), 'Asha 6666, Bala -3333, Dev 0, Ravi -3333', 'balances follow the expense');
select results_eq('select description, amount, currency::text, created_by_member_id, version from expenses',
  $$ values ('Dinner', 10000::bigint, 'INR', 'a1000000-0000-0000-0000-000000000000'::uuid, 1) $$, 'the expense is saved with the group''s currency');
select is(pg_temp.save('e1', 10000, '{"a":10000}', '{"b":3333,"f":3333,"a":3334}'), 1, 'a retry returns the saved version');
select is((select count(*)::int from expenses) + (select count(*)::int from activity_log), 2, 'a retry adds nothing');
select is(pg_temp.save('e2', 9000, '{"a":4000,"f":5000}', '{"b":9000,"f":0}'), 1, 'several people can pay, one of them a guest, and a share can be zero');
select is(pg_temp.balances(), 'Asha 10666, Bala -12333, Dev 0, Ravi 1667', 'balances add up over both expenses');

-- What the server refuses -----------------------------------------------------
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":9999}', '{"a":10000}') $$, '23514', 'expense_totals_mismatch', 'payments below the total');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"a":5000,"b":5001}') $$, '23514', 'expense_totals_mismatch', 'shares above the total');
select throws_ok($$ select pg_temp.save('e3', 10000, '{}', '{"a":10000}') $$, '23514', 'expense_totals_mismatch', 'nobody paid');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"a":11000,"b":-1000}') $$, '23514', null, 'a negative share');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":11000,"b":-1000}', '{"a":10000}') $$, '23514', null, 'a negative payment');
select throws_ok($$ select pg_temp.save('e3', 0, '{"a":0}', '{"a":0}') $$, '23514', null, 'a zero total');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000.5}', '{"a":10000}') $$, null, null, 'half a paisa');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"c":10000}') $$, '23514', 'member_not_in_group', 'a member of another group');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"a":10000}', p_description => '  ') $$, '23514', null, 'an empty description');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"a":10000}', p_on => '0026-12-01') $$, '23514', null, 'a mistyped year');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"a":10000}', p_category => 'No such category') $$, '23514', 'category_not_shared', 'an unknown or private category');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"a":10000}',
  p_receipt => '20000000-0000-0000-0000-000000000000/e3000000-0000-0000-0000-000000000000/x.webp') $$, '23514', 'receipt_path_invalid', 'a receipt from another group''s folder');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"a":10000}', p_version => 1) $$, 'SK009', 'expense_deleted', 'an edit of an expense that does not exist');
select is((select count(*)::int from expenses), 2, 'none of them left anything behind');

-- Itemised -------------------------------------------------------------------
select is(pg_temp.save('e4', 11000, '{"a":11000}', '{"a":5500,"b":5500}', p_method => 'itemised', p_description => 'Lunch',
  p_receipt => '10000000-0000-0000-0000-000000000000/e4000000-0000-0000-0000-000000000000/bill.webp',
  p_items => '[{"name":" Thali ","amount":4000,"member_ids":["a1000000-0000-0000-0000-000000000000"]},
              {"name":"Dosa","amount":6000,"member_ids":["b1000000-0000-0000-0000-000000000000","a1000000-0000-0000-0000-000000000000"]}]'),
  1, 'an itemised bill with tax and a receipt is saved');
select results_eq('select name, amount, cardinality(member_ids) from expense_items order by position',
  $$ values ('Thali', 4000::bigint, 1), ('Dosa', 6000::bigint, 2) $$, 'the items are kept in order');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"a":10000}', p_method => 'itemised') $$, '23514', 'items_invalid', 'an itemised bill needs items');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"a":10000}', p_method => 'itemised',
  p_items => '[{"name":"x","amount":10001,"member_ids":["a1000000-0000-0000-0000-000000000000"]}]') $$, '23514', 'items_invalid', 'items cannot cost more than the bill');
select throws_ok($$ select pg_temp.save('e3', 10000, '{"a":10000}', '{"a":10000}', p_method => 'itemised',
  p_items => '[{"name":"x","amount":100,"member_ids":["b1000000-0000-0000-0000-000000000000"]}]') $$, '23514', 'items_invalid', 'an item for someone without a share is refused');

-- Editing --------------------------------------------------------------------
select pg_temp.sign_in('b0000000-0000-0000-0000-000000000000');
select is(pg_temp.save('e1', 12000, '{"a":12000}', '{"a":4000,"b":4000,"f":4000}', 1), 2, 'any member can edit, and the version goes up');
select is((select summary from activity_log order by id desc limit 1),
  '{"description":"Dinner","amount":12000,"changed":["amount","payers","splits"],"old_description":"Dinner","old_amount":10000}'::jsonb,
  'the log keeps the old amount and what changed');
select is((select actor_member_id from activity_log order by id desc limit 1), 'b1000000-0000-0000-0000-000000000000'::uuid, 'the log says who did it');
select is(pg_temp.save('e1', 12000, '{"a":12000}', '{"a":4000,"b":4000,"f":4000}', 1), 2, 'an edit can be retried after a lost reply');
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
select throws_ok($$ select pg_temp.save('e1', 15000, '{"a":15000}', '{"a":15000}', 1) $$, 'SK001', 'expense_changed', 'an edit based on an old version is refused');
select is((select amount from expenses where description = 'Dinner' and version = 2), 12000::bigint, 'the refused edit changed nothing');
select throws_ok($$ select delete_expense('e1000000-0000-0000-0000-000000000000', 1) $$, 'SK001', 'expense_changed', 'a delete based on an old version is refused');
select is(pg_temp.save('e4', 11000, '{"a":11000}', '{"a":11000}'), 2, 'the creator can change a first save whose reply was lost');
select is((select count(*)::int from expense_items), 0, 'items go away when the split is no longer itemised');
select pg_temp.sign_in('b0000000-0000-0000-0000-000000000000');
select throws_ok($$ select pg_temp.save('e2', 100, '{"b":100}', '{"b":100}') $$, 'SK001', 'expense_changed', 'someone else cannot overwrite an expense by reusing its id');

-- Deleting -------------------------------------------------------------------
select lives_ok($$ select delete_expense('e2000000-0000-0000-0000-000000000000', 1) $$, 'any member can delete');
select lives_ok($$ select delete_expense('e2000000-0000-0000-0000-000000000000', 1) $$, 'a delete can be retried');
select is((select count(*)::int from expenses where id = 'e2000000-0000-0000-0000-000000000000'), 0, 'a deleted expense is hidden');
select is(pg_temp.balances(), 'Asha 8000, Bala -4000, Dev 0, Ravi -4000', 'and no longer counts');
select results_eq($$ select actor_member_id::text, summary from activity_log where action = 'expense_deleted' $$,
  $$ values ('b1000000-0000-0000-0000-000000000000', (select jsonb_build_object('description', summary->'description', 'amount', summary->'amount')
    from activity_log where action = 'expense_added' and entity_id = 'e2000000-0000-0000-0000-000000000000')) $$, 'the activity shows once who deleted what');
select throws_ok($$ select pg_temp.save('e2', 100, '{"b":100}', '{"b":100}', 2) $$, 'SK009', 'expense_deleted', 'a deleted expense cannot be edited');

-- Someone who left -----------------------------------------------------------
select pg_temp.save('e5', 1000, '{"d":1000}', '{"d":1000}', p_description => 'Snacks');
-- Together, these two leave Dev at zero.
select pg_temp.save('e8', 500, '{"d":500}', '{"a":500}');
select pg_temp.save('e9', 500, '{"a":500}', '{"d":500}');
select set_config('role', 'postgres', true);
update group_members set left_at = now() where display_name = 'Dev';
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
select throws_ok($$ select pg_temp.save('e6', 1000, '{"d":1000}', '{"d":1000}') $$, '23514', 'member_not_in_group', 'a new expense cannot include someone who left');
select throws_ok($$ select pg_temp.save('e5', 1000, '{"d":1000}', '{"a":1000}', 1) $$, 'SK005', 'former_member_balance', 'an edit cannot change the balance of someone who left');
select is(pg_temp.save('e5', 1000, '{"d":1000}', '{"d":1000}', 1, 'Tea and snacks'), 2, 'other details can still be edited');
select throws_ok($$ select delete_expense('e8000000-0000-0000-0000-000000000000', 1) $$, 'SK005', 'former_member_balance', 'nor can a delete');
select lives_ok($$ select delete_expense('e5000000-0000-0000-0000-000000000000', 2) $$, 'an expense that leaves their balance at zero can be deleted');

-- Comments -------------------------------------------------------------------
select lives_ok($$ select add_comment('c1000000-0000-0000-0000-000000000000', 'e1000000-0000-0000-0000-000000000000', ' Was this with drinks? ') $$, 'a member can comment');
select lives_ok($$ select add_comment('c1000000-0000-0000-0000-000000000000', 'e1000000-0000-0000-0000-000000000000', 'again') $$, 'a comment can be retried');
select results_eq('select body from comments', array['Was this with drinks?'], 'the comment is saved once');
select throws_ok($$ select add_comment(gen_random_uuid(), 'e2000000-0000-0000-0000-000000000000', 'x') $$, 'SK009', 'expense_deleted', 'a deleted expense takes no comments');
select pg_temp.sign_in('b0000000-0000-0000-0000-000000000000');
select throws_ok($$ select delete_comment('c1000000-0000-0000-0000-000000000000') $$, '42501', 'not_your_comment', 'nobody can delete someone else''s comment');
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
select lives_ok($$ select delete_comment('c1000000-0000-0000-0000-000000000000') $$, 'people can delete their own');
select is((select count(*)::int from comments), 0, 'a deleted comment is hidden');

-- A stranger, and someone who left, get nowhere --------------------------------
select pg_temp.sign_in('c0000000-0000-0000-0000-000000000000');
select throws_ok($$ select pg_temp.save('e7', 100, '{"c":100}', '{"c":100}') $$, '42501', 'not_a_member', 'stranger cannot add an expense');
select throws_ok($$ select pg_temp.save('e1', 100, '{"c":100}', '{"c":100}', 2, p_group => '20000000-0000-0000-0000-000000000000') $$,
  '42501', 'not_in_this_group', 'stranger cannot pull an expense into their own group');
select throws_ok($$ select delete_expense('e1000000-0000-0000-0000-000000000000', 2) $$, '42501', 'not_a_member', 'stranger cannot delete an expense');
select throws_ok($$ select add_comment(gen_random_uuid(), 'e1000000-0000-0000-0000-000000000000', 'x') $$, '42501', 'not_a_member', 'stranger cannot comment');
select pg_temp.sign_in('d0000000-0000-0000-0000-000000000000');
select throws_ok($$ select delete_expense('e1000000-0000-0000-0000-000000000000', 2) $$, '42501', 'not_a_member', 'someone who left cannot delete an expense');

select * from finish();
rollback;
