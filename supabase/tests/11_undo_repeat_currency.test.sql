-- Undo, bills that repeat, and expenses in another currency. Asha owns Goa with Bala and the
-- guest Ravi. Dev has left. Chitra is a stranger.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(88);

create function pg_temp.id(p_short text) returns uuid language sql as $$ select (p_short || '000000-0000-0000-0000-000000000000')::uuid $$;
create function pg_temp.sign_in(p_short text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p_short), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_admin() returns void language sql as $$ select set_config('role', 'postgres', true) $$;
create function pg_temp.travel() returns uuid language sql as $$ select id from public.categories where name = 'Travel' and owner_id is null $$;
create function pg_temp.parts(p_parts jsonb) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('member_id', pg_temp.id(key), 'amount', value)) from jsonb_each(p_parts) $$;
/* The payer pays the sum of what is owed. */
create function pg_temp.spend(p_id text, p_paid_by text, p_owed jsonb, p_on date default '2026-12-01', p_name text default 'Rent', p_version integer default null)
returns integer language sql as $$
  select public.save_group_expense(pg_temp.id(p_id), pg_temp.id('10'), p_name, t.total, p_on, pg_temp.travel(), 'exact',
    pg_temp.parts(jsonb_build_object(p_paid_by, t.total)), pg_temp.parts(p_owed), p_version => p_version)
  from (select sum(value::bigint)::bigint as total from jsonb_each_text(p_owed)) t $$;
create function pg_temp.balance(p_member text) returns bigint language sql as $$
  select balance from public.group_balances(pg_temp.id('10')) where member_id = pg_temp.id(p_member) $$;
create function pg_temp.last_action() returns text language sql security definer as $$
  select action::text from public.activity_log where group_id = pg_temp.id('10') order by id desc limit 1 $$;
create function pg_temp.dates(p_rule text) returns date[] language sql security definer as $$
  select array_agg(recurring_on order by recurring_on) from public.expenses where group_recurring_id = pg_temp.id(p_rule) $$;
create function pg_temp.newest(p_rule text) returns public.expenses language sql security definer as $$
  select e.* from public.expenses e where e.group_recurring_id = pg_temp.id(p_rule) order by recurring_on desc limit 1 $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into auth.users (id, email, raw_app_meta_data)
select pg_temp.id(short), name || '@users.invalid', '{"provider":"email"}'
from (values ('a0', 'asha'), ('b0', 'bala'), ('c0', 'chitra'), ('d0', 'dev')) v(short, name);
update profiles set display_name = initcap(split_part(u.email, '@', 1)) from auth.users u where u.id = profiles.id and u.email like '%@users.invalid';
insert into groups (id, name) values (pg_temp.id('10'), 'Goa');
insert into group_members (id, group_id, user_id, display_name, role, left_at) values
  (pg_temp.id('a1'), pg_temp.id('10'), pg_temp.id('a0'), 'Asha', 'owner', null),
  (pg_temp.id('b1'), pg_temp.id('10'), pg_temp.id('b0'), 'Bala', 'member', null),
  (pg_temp.id('f1'), pg_temp.id('10'), null, 'Ravi', 'member', null),
  (pg_temp.id('d1'), pg_temp.id('10'), pg_temp.id('d0'), 'Dev', 'member', null);

-- Undo: a group expense -------------------------------------------------------
select pg_temp.sign_in('a0');
select pg_temp.spend('e1', 'a1', '{"a1": 500, "b1": 500}');
select delete_expense(pg_temp.id('e1'), 1);
select is(pg_temp.balance('a1'), 0::bigint, 'a deleted expense does not count');
select pg_temp.sign_in('b0');
select lives_ok($$ select restore_expense(pg_temp.id('e1')) $$, 'any member can bring it back');
select is(pg_temp.balance('a1'), 500::bigint, 'and it counts again');
select results_eq($$ select version, description from expenses where id = pg_temp.id('e1') $$, $$ values (3, 'Rent') $$, 'with a new version, because it changed twice');
select is(pg_temp.last_action(), 'expense_restored', 'the feed says so');
select restore_expense(pg_temp.id('e1'));
select is((select version from expenses where id = pg_temp.id('e1')), 3, 'once more changes nothing');
select throws_ok($$ select delete_expense(pg_temp.id('e1'), 1) $$, 'SK001', null, 'an old version still cannot delete it');

select pg_temp.sign_in('a0');
select record_settlement(pg_temp.id('51'), pg_temp.id('10'), pg_temp.id('b1'), pg_temp.id('a1'), 500, 'cash', '2026-12-02', '');
select delete_settlement(pg_temp.id('51'));
select is(pg_temp.balance('b1'), -500::bigint, 'without the payment, Bala owes again');
select lives_ok($$ select restore_settlement(pg_temp.id('51')) $$, 'a payment can be brought back');
select is(pg_temp.balance('b1'), 0::bigint, 'and settles the debt again');
select is(pg_temp.last_action(), 'settlement_restored', 'the feed says so');
select restore_settlement(pg_temp.id('51'));
select is(pg_temp.balance('b1'), 0::bigint, 'once more changes nothing');

-- Someone who has left stays at zero.
select pg_temp.spend('e2', 'a1', '{"d1": 300}');
select delete_expense(pg_temp.id('e2'), 1);
select record_settlement(pg_temp.id('52'), pg_temp.id('10'), pg_temp.id('d1'), pg_temp.id('a1'), 200, 'cash', '2026-12-02', '');
select delete_settlement(pg_temp.id('52'));
select remove_member(pg_temp.id('d1'));
select throws_ok($$ select restore_expense(pg_temp.id('e2')) $$, 'SK005', null, 'an expense cannot come back into the balance of someone who left');
select throws_ok($$ select restore_settlement(pg_temp.id('52')) $$, 'SK005', null, 'nor can a payment');

-- Undo: a personal expense ----------------------------------------------------
select save_personal_expense(pg_temp.id('91'), 5000, 'INR', '2026-12-01', pg_temp.travel(), 'Bus');
select delete_expense(pg_temp.id('91'), 1);
select lives_ok($$ select restore_expense(pg_temp.id('91')) $$, 'a personal expense can be brought back');
select is((select version from expenses where id = pg_temp.id('91')), 3, 'and is there');
select delete_expense(pg_temp.id('91'), 3);
select pg_temp.sign_in('b0');
select throws_ok($$ select restore_expense(pg_temp.id('91')) $$, '42501', null, 'but not by someone else');
select throws_ok($$ select restore_expense(pg_temp.id('99')) $$, '42501', null, 'an unknown one gives the same answer');
select pg_temp.sign_in('c0');
select throws_ok($$ select restore_expense(pg_temp.id('e1')) $$, '42501', null, 'a stranger cannot bring back a group expense');
select throws_ok($$ select restore_settlement(pg_temp.id('51')) $$, '42501', null, 'or a payment');
select pg_temp.sign_in('d0');
select throws_ok($$ select restore_expense(pg_temp.id('e1')) $$, '42501', null, 'nor can someone who left');

-- Repeating ------------------------------------------------------------------
select pg_temp.sign_in('a0');
select pg_temp.spend('e3', 'a1', '{"a1": 600, "b1": 400}', current_date - 40);
select lives_ok($$ select repeat_expense(pg_temp.id('71'), pg_temp.id('e3'), 'weekly', current_date) $$, 'an expense can repeat');
select is((select next_on from group_recurring where id = pg_temp.id('71')), current_date + 2, 'from its own weekday, on the first date after today');
select is(pg_temp.dates('71'), array[current_date - 40], 'nothing is created for the weeks before');
select is(pg_temp.last_action(), 'repeat_started', 'the feed says so');
select lives_ok($$ select repeat_expense(pg_temp.id('71'), pg_temp.id('e3'), 'weekly', current_date) $$, 'a retry is fine');
select is((select count(*)::int from group_recurring where group_id = pg_temp.id('10')), 1, 'and adds no second rhythm');
select is((select count(*)::int from activity_log where action = 'repeat_started'), 1, 'or a second line in the feed');
select is(generate_recurring(current_date), 0, 'nothing is due yet');

select pg_temp.as_admin();
update group_recurring set next_on = start_on + 28 where id = pg_temp.id('71');
select pg_temp.sign_in('c0');
select is(generate_recurring(current_date), 0, 'a stranger creates nothing in this group');
select pg_temp.sign_in('b0');
select is(generate_recurring(current_date), 2, 'any member who opens the app creates what is due, missed dates too');
select is(pg_temp.dates('71'), array[current_date - 40, current_date - 12, current_date - 5], 'one for each date');
select is((select next_on from group_recurring where id = pg_temp.id('71')), current_date + 2, 'the next one is in the future');
select is(generate_recurring(current_date), 0, 'nobody creates them again');
select pg_temp.sign_in('a0');
select is(generate_recurring(current_date), 0, 'not even another member');
select results_eq(
  $$ select n.description, n.amount, n.spent_on, n.split_method::text, n.created_by_member_id, n.version from pg_temp.newest('71') n $$,
  $$ values ('Rent', 1000::bigint, current_date - 5, 'exact', pg_temp.id('a1'), 1) $$, 'each is a full copy');
select results_eq(
  $$ select member_id, amount from expense_splits where expense_id = (select id from pg_temp.newest('71')) order by 1 $$,
  $$ values (pg_temp.id('a1'), 600::bigint), (pg_temp.id('b1'), 400::bigint) $$, 'with the same shares');
select is(pg_temp.balance('b1'), -1200::bigint, 'and they count in the balance');
select is((select count(*)::int from activity_log where group_id = pg_temp.id('10') and summary ? 'repeats'), 2, 'the feed has each of them');
select is((select unread from my_groups() where id = pg_temp.id('10')) >= 2, true, 'and they are news to everyone, also to who set it up');
select is((select count(*)::int from my_notifications() where summary ? 'repeats'), 2, 'who finds them in the notifications');

-- The next one copies the latest that was not deleted.
select pg_temp.as_admin();
update group_recurring set next_on = current_date - 5 where id = pg_temp.id('71');
delete from expenses where group_recurring_id = pg_temp.id('71') and recurring_on = current_date - 5;
select pg_temp.sign_in('a0');
select is(pg_temp.dates('71'), array[current_date - 40, current_date - 12], 'the last one is taken away for this test');
select save_group_expense((select id from pg_temp.newest('71')), pg_temp.id('10'), 'Rent 2027', 2000, current_date - 12, pg_temp.travel(), 'equal',
  pg_temp.parts('{"b1": 2000}'), pg_temp.parts('{"a1": 1000, "b1": 1000}'), p_version => 1);
select is(generate_recurring(current_date), 1, 'the next one is due');
select results_eq($$ select n.description, n.amount from pg_temp.newest('71') n $$, $$ values ('Rent 2027', 2000::bigint) $$, 'it follows the latest change');

select delete_expense((select id from pg_temp.newest('71')), 1);
select is(generate_recurring(current_date), 0, 'a deleted one is not created again');
select results_eq($$ select expense_id, is_deleted, description, amount, my_share, is_paused, next_on from group_repeats() $$,
  $$ select id, false, 'Rent 2027', 2000::bigint, 1000::bigint, false, current_date + 2 from expenses where group_recurring_id = pg_temp.id('71') order by recurring_on desc limit 1 $$,
  'the list shows what comes next, with the own share');
select is_empty($$ select id from group_repeats(pg_temp.id('99')) $$, 'and only for the group that was asked for');

-- Someone on it leaves.
select pg_temp.spend('e5', 'f1', '{"f1": 100, "a1": 100}', current_date - 3, 'Milk');
select repeat_expense(pg_temp.id('72'), pg_temp.id('e5'), 'weekly', current_date);
select pg_temp.spend('e6', 'a1', '{"f1": 100}', current_date - 3, 'Only owes');
select pg_temp.spend('e7', 'f1', '{"a1": 100}', current_date - 3, 'Only paid');
select pg_temp.spend('e8', 'a1', '{"a1": 100, "f1": 0}', current_date - 3, 'Neither');
select repeat_expense(pg_temp.id('77'), pg_temp.id('e8'), 'weekly', current_date);
select record_settlement(pg_temp.id('53'), pg_temp.id('10'), pg_temp.id('a1'), pg_temp.id('f1'), 100, 'cash', '2026-12-02', '');
select lives_ok($$ select remove_member(pg_temp.id('f1')) $$, 'a guest on a repeating bill can leave');
select pg_temp.as_admin();
select results_eq($$ select id, private.has_former_member(id) from expenses where id in (pg_temp.id('e3'), pg_temp.id('e6'), pg_temp.id('e7'), pg_temp.id('e8')) order by id $$,
  $$ values (pg_temp.id('e3'), false), (pg_temp.id('e6'), true), (pg_temp.id('e7'), true), (pg_temp.id('e8'), false) $$, 'whoever owes or paid counts, a share of nothing does not');
update group_recurring set next_on = start_on + 1 where id = pg_temp.id('72');
select pg_temp.sign_in('a0');
select is(generate_recurring(current_date), 0, 'the bill then waits, instead of putting them in debt');
select is((select is_paused from group_repeats(pg_temp.id('10')) where id = pg_temp.id('72')), true, 'and the list says so');

select pg_temp.as_admin();
update group_recurring set next_on = start_on + 1 where id = pg_temp.id('77');
select pg_temp.sign_in('a0');
select is(generate_recurring(current_date), 1, 'a bill in which they had no part goes on');
select results_eq($$ select member_id, amount from expense_splits where expense_id = (select id from pg_temp.newest('77')) $$, $$ values (pg_temp.id('a1'), 100::bigint) $$, 'without them');
select stop_repeating(pg_temp.id('e8'));

-- Changing and stopping.
select repeat_expense(pg_temp.id('73'), pg_temp.id('e3'), 'monthly', current_date);
select is((select array_agg(id order by id) from group_recurring where group_id = pg_temp.id('10')), array[pg_temp.id('72'), pg_temp.id('73')], 'a new rhythm replaces the old one');
select is((select next_on from group_recurring where id = pg_temp.id('73')),
  (select min(d)::date from generate_series(0, 3) n, lateral (select (current_date - 40 + n * interval '1 month')::date as d) x where d > current_date), 'monthly keeps the day of the month');
select pg_temp.sign_in('b0');
select lives_ok($$ select stop_repeating(pg_temp.id('e3')) $$, 'any member can stop it');
select is((select count(*)::int from group_recurring where id = pg_temp.id('73')), 0, 'it is gone');
select isnt_empty($$ select id from expenses where id = pg_temp.id('e3') $$, 'the expenses stay');
select is(pg_temp.last_action(), 'repeat_stopped', 'the feed says so');
select lives_ok($$ select stop_repeating(pg_temp.id('e3')) $$, 'stopping twice is fine');
select is((select count(*)::int from activity_log where entity_id = pg_temp.id('e3') and action = 'repeat_stopped'), 1, 'and no news');

select pg_temp.sign_in('a0');
select throws_ok($$ select repeat_expense(pg_temp.id('74'), pg_temp.id('e2'), 'weekly', current_date) $$, 'SK009', null, 'a deleted expense cannot repeat');
select throws_ok($$ select repeat_expense(pg_temp.id('74'), pg_temp.id('e1'), 'weekly', current_date - 30) $$, '23514', null, 'today must be today');
select throws_ok($$ insert into group_recurring (id, group_id, frequency, start_on, next_on, created_by_member_id)
  values (pg_temp.id('75'), pg_temp.id('10'), 'weekly', '2026-01-01', '2026-01-08', pg_temp.id('a1')) $$, '42501', null, 'the table cannot be written directly');
select pg_temp.sign_in('c0');
select throws_ok($$ select repeat_expense(pg_temp.id('74'), pg_temp.id('e1'), 'weekly', current_date) $$, '42501', null, 'a stranger cannot make it repeat');
select throws_ok($$ select stop_repeating(pg_temp.id('e5')) $$, '42501', null, 'or stop it');
select is_empty('select id from group_repeats()', 'or see what repeats');
select is_empty($$ select id from group_repeats(pg_temp.id('10')) $$, 'also not by asking for the group');
select is_empty('select id from group_recurring', 'or read the table');
select pg_temp.sign_in('a0');
select is((select count(*)::int from group_recurring), 1, 'a member can');
select update_group(pg_temp.id('10'), p_archived => true);
select is((select count(*)::int from group_recurring), 0, 'archiving a group stops what repeats in it');
select throws_ok($$ select restore_expense(pg_temp.id('e2')) $$, 'SK002', null, 'and nothing can be brought back in it');
select update_group(pg_temp.id('10'), p_archived => false);

-- Another currency -----------------------------------------------------------
create function pg_temp.foreign_spend(p_id text, p_amount bigint, p_currency text, p_original bigint, p_rate numeric, p_version integer default null) returns integer language sql as $$
  select public.save_group_expense(pg_temp.id(p_id), pg_temp.id('10'), 'Pad thai', p_amount, '2026-12-01', pg_temp.travel(), 'equal',
    pg_temp.parts(jsonb_build_object('a1', p_amount)), pg_temp.parts(jsonb_build_object('b1', p_amount)), p_version => p_version,
    p_original_currency => p_currency, p_original_amount => p_original, p_exchange_rate => p_rate) $$;
select lives_ok($$ select pg_temp.foreign_spend('c1', 29160, 'THB', 12000, 2.43) $$, 'THB 120 at 2.43 is INR 291.60');
select results_eq($$ select amount, currency::text, original_currency, original_amount, exchange_rate from expenses where id = pg_temp.id('c1') $$,
  $$ values (29160::bigint, 'INR', 'THB', 12000::bigint, 2.43::numeric) $$, 'both amounts are kept');
select lives_ok($$ select pg_temp.foreign_spend('c2', 1, 'IDR', 100, 0.0054) $$, 'half a paisa and more is rounded up');
select throws_ok($$ select pg_temp.foreign_spend('c3', 29161, 'THB', 12000, 2.43) $$, '23514', null, 'the amount must follow from the rate');
select throws_ok($$ select pg_temp.foreign_spend('c3', 29160, 'THB', null, 2.43) $$, '23514', null, 'all three parts belong together');
select throws_ok($$ select pg_temp.foreign_spend('c3', 29160, 'baht', 12000, 2.43) $$, '23514', null, 'the currency is a code');
select is(pg_temp.foreign_spend('c1', 29160, 'THB', 12000, 2.43, 1), 1, 'saving the same again changes nothing');
select is(pg_temp.foreign_spend('c1', 30000, 'THB', 12000, 2.5, 1), 2, 'another rate is a change');
select is((select summary -> 'changed' from activity_log where entity_id = pg_temp.id('c1') order by id desc limit 1), '["amount", "original", "payers", "splits"]'::jsonb, 'the feed knows what changed');
select repeat_expense(pg_temp.id('76'), pg_temp.id('c1'), 'weekly', current_date);
select pg_temp.as_admin();
update group_recurring set next_on = current_date where id = pg_temp.id('76');
select pg_temp.sign_in('a0');
select is(generate_recurring(current_date), 1, 'it can repeat too');
select results_eq($$ select n.original_currency, n.original_amount, n.exchange_rate, n.amount from pg_temp.newest('76') n $$,
  $$ values ('THB', 12000::bigint, 2.5::numeric, 30000::bigint) $$, 'with both amounts');

-- Everyone in the group sees the category, so it cannot be a private one.
insert into categories (id, owner_id, name, icon, color) select pg_temp.id('ca'), pg_temp.id('a0'), 'Mine', icon, color from categories where id = pg_temp.travel();
select throws_ok($$ select save_group_expense(pg_temp.id('c4'), pg_temp.id('10'), 'Secret', 100, '2026-12-01', pg_temp.id('ca'), 'equal', pg_temp.parts('{"a1": 100}'), pg_temp.parts('{"a1": 100}')) $$,
  '23514', null, 'a private category stays private');
select is((select count(*)::int from expenses where id = pg_temp.id('c4')), 0, 'and nothing is saved');

-- Who may ask -----------------------------------------------------------------
select pg_temp.as_admin();
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('role', 'anon', true);
select throws_ok($$ select restore_expense(pg_temp.id('e1')) $$, '42501', null, 'signed-out callers cannot restore');
select throws_ok('select * from group_repeats()', '42501', null, 'or see what repeats');

-- All sums hold at commit.
select pg_temp.as_admin();
select lives_ok('set constraints all immediate', 'every copy adds up to its total');
select * from finish();
rollback;
