-- Budget, usual split, reminders, friends across groups, one payment for several groups, importing
-- and numbers. Asha and Bala share Goa (with the guest Ravi) and Flat. Dev left Goa. Chitra is a stranger.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(85);

create function pg_temp.id(p_short text) returns uuid language sql as $$ select (p_short || '000000-0000-0000-0000-000000000000')::uuid $$;
create function pg_temp.sign_in(p_short text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p_short), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_admin() returns void language sql as $$ select set_config('role', 'postgres', true) $$;
create function pg_temp.category(p_name text) returns uuid language sql as $$ select id from public.categories where name = p_name and owner_id is null $$;
create function pg_temp.parts(p_parts jsonb) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('member_id', pg_temp.id(key), 'amount', value)) from jsonb_each(p_parts) $$;
create function pg_temp.spend(p_id text, p_group text, p_paid jsonb, p_owed jsonb, p_on date default '2026-12-01', p_category text default 'Travel') returns integer language sql as $$
  select public.save_group_expense(pg_temp.id(p_id), pg_temp.id(p_group), 'Expense ' || p_id, t.total, p_on, pg_temp.category(p_category), 'exact',
    pg_temp.parts(p_paid), pg_temp.parts(p_owed))
  from (select sum(value::bigint)::bigint as total from jsonb_each_text(p_owed)) t $$;
create function pg_temp.last_entry(p_group text default '10') returns public.activity_log language sql security definer as $$
  select a.* from public.activity_log a where a.group_id = pg_temp.id(p_group) order by a.id desc limit 1 $$;
create function pg_temp.split(p_method text, p_values jsonb) returns jsonb language sql as $$
  select jsonb_build_object('method', p_method, 'values', (select jsonb_object_agg(pg_temp.id(key), value) from jsonb_each(p_values))) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into auth.users (id, email, raw_app_meta_data)
select pg_temp.id(short), name || '@users.invalid', '{"provider":"email"}'
from (values ('a0', 'asha'), ('b0', 'bala'), ('c0', 'chitra'), ('d0', 'dev')) v(short, name);
update profiles set display_name = initcap(split_part(u.email, '@', 1)), upi_id = split_part(u.email, '@', 1) || '@upi'
from auth.users u where u.id = profiles.id and u.email like '%@users.invalid';
insert into groups (id, name, simplify_debts) values (pg_temp.id('10'), 'Goa', true), (pg_temp.id('20'), 'Flat', false);
insert into group_members (id, group_id, user_id, display_name, role, left_at) values
  (pg_temp.id('a1'), pg_temp.id('10'), pg_temp.id('a0'), 'Asha', 'owner', null),
  (pg_temp.id('b1'), pg_temp.id('10'), pg_temp.id('b0'), 'Bala', 'member', null),
  (pg_temp.id('f1'), pg_temp.id('10'), null, 'Ravi', 'member', null),
  (pg_temp.id('d1'), pg_temp.id('10'), pg_temp.id('d0'), 'Dev', 'member', now()),
  (pg_temp.id('a2'), pg_temp.id('20'), pg_temp.id('a0'), 'Asha', 'owner', null),
  (pg_temp.id('b2'), pg_temp.id('20'), pg_temp.id('b0'), 'Bala', 'member', null);

-- Budget ----------------------------------------------------------------------
select pg_temp.sign_in('b0');
select lives_ok($$ select set_group_budget(pg_temp.id('10'), 5000000, '2027-01-10') $$, 'any member can set a budget');
select results_eq($$ select budget, budget_until from groups where id = pg_temp.id('10') $$, $$ values (5000000::bigint, '2027-01-10'::date) $$, 'it is saved');
select is((select summary from pg_temp.last_entry()), '{"budget": 5000000}'::jsonb, 'the feed says so');
select set_group_budget(pg_temp.id('10'), 5000000, '2027-01-10');
select is((select count(*)::int from activity_log where group_id = pg_temp.id('10')), 1, 'the same again is no news');
select lives_ok($$ select set_group_budget(pg_temp.id('10'), null, '2027-01-10') $$, 'it can be removed');
select results_eq($$ select budget, budget_until from groups where id = pg_temp.id('10') $$, $$ values (null::bigint, null::date) $$, 'with its date');
select throws_ok($$ select set_group_budget(pg_temp.id('10'), 0) $$, '23514', null, 'zero is not a budget');
select throws_ok($$ update groups set budget = 1 where id = pg_temp.id('10') $$, '42501', null, 'only through the function');

-- Usual split -----------------------------------------------------------------
select lives_ok($$ select set_usual_split(pg_temp.id('10'), pg_temp.split('percentage', '{"a1": 6000, "b1": 4000}')) $$, 'a 60/40 split can be kept');
select is((select usual_split from groups where id = pg_temp.id('10')), pg_temp.split('percentage', '{"a1": 6000, "b1": 4000}'), 'it is saved');
select is((select summary from pg_temp.last_entry()), '{"usual_split": true}'::jsonb, 'the feed says so');
select lives_ok($$ select set_usual_split(pg_temp.id('10'), pg_temp.split('shares', '{"a1": 2, "b1": 1, "f1": 0}')) $$, 'or shares');
select throws_ok($$ select set_usual_split(pg_temp.id('10'), pg_temp.split('percentage', '{"a1": 6000, "b1": 3000}')) $$, '23514', null, 'percentages add up to 100');
select throws_ok($$ select set_usual_split(pg_temp.id('10'), pg_temp.split('shares', '{"a1": 0}')) $$, '23514', null, 'somebody has a share');
select throws_ok($$ select set_usual_split(pg_temp.id('10'), pg_temp.split('shares', '{"a1": -1, "b1": 2}')) $$, '23514', null, 'nobody has less than none');
select throws_ok($$ select set_usual_split(pg_temp.id('10'), pg_temp.split('shares', '{"a1": 1.5}')) $$, '23514', null, 'shares are whole');
select throws_ok($$ select set_usual_split(pg_temp.id('10'), pg_temp.split('shares', '{"a2": 1}')) $$, '23514', null, 'only members of this group');
select throws_ok($$ select set_usual_split(pg_temp.id('10'), pg_temp.split('shares', '{"d1": 1}')) $$, '23514', null, 'who are still in it');
select throws_ok($$ select set_usual_split(pg_temp.id('10'), pg_temp.split('exact', '{"a1": 1}')) $$, '23514', null, 'exact amounts cannot be usual');
select throws_ok($$ select set_usual_split(pg_temp.id('10'), '{"method": "shares"}') $$, '23514', null, 'an empty one is refused');
select throws_ok($$ select set_usual_split(pg_temp.id('10'), '{"method": "shares", "values": [1]}') $$, '23514', null, 'and one that is not a list of members');
select lives_ok($$ select set_usual_split(pg_temp.id('10')) $$, 'it can be removed');
select is((select usual_split from groups where id = pg_temp.id('10')), null, 'and is gone');
select is((select summary from pg_temp.last_entry()), '{"usual_split": false}'::jsonb, 'the feed says that too');

-- Reminders -------------------------------------------------------------------
select pg_temp.sign_in('a0');
select throws_ok($$ select remind(pg_temp.id('b1')) $$, 'SK012', null, 'someone who owes nothing cannot be reminded');
select pg_temp.spend('e1', '10', '{"a1": 1000}', '{"b1": 600, "f1": 400}');
select mark_read();
select pg_temp.sign_in('b0');
select mark_read();
select pg_temp.sign_in('a0');
select lives_ok($$ select remind(pg_temp.id('b1')) $$, 'someone who owes can');
select results_eq('select action::text, actor_member_id, entity_id from pg_temp.last_entry()', $$ values ('reminder_sent', pg_temp.id('a1'), pg_temp.id('b1')) $$, 'it is written down');
select throws_ok($$ select remind(pg_temp.id('b1')) $$, 'SK011', null, 'only once a day');
select throws_ok($$ select remind(pg_temp.id('f1')) $$, '23514', null, 'a guest reads nothing, so cannot be reminded');
select throws_ok($$ select remind(pg_temp.id('a1')) $$, '23514', null, 'nor can I remind myself');
select throws_ok($$ select remind(pg_temp.id('d1')) $$, '23514', null, 'nor someone who left');
select pg_temp.sign_in('b0');
select is((select unread from my_groups() where id = pg_temp.id('10')), 1, 'Bala has a new notification');
select results_eq('select action::text, names ->> actor_member_id::text from my_notifications() limit 1', $$ values ('reminder_sent', 'Asha') $$, 'from Asha');
-- Somebody else in the group does not see it.
select pg_temp.as_admin();
insert into group_members (id, group_id, user_id, display_name, created_at) values (pg_temp.id('c1'), pg_temp.id('10'), pg_temp.id('c0'), 'Chitra', now() - interval '1 day');
update group_members set last_read_activity_id = 0 where id = pg_temp.id('c1');
select pg_temp.sign_in('c0');
select is((select count(*)::int from activity_log where action = 'reminder_sent'), 0, 'the others do not see it in the feed');
select is((select count(*)::int from activity_log where group_id = pg_temp.id('10')) > 0, true, 'which they can read otherwise');
select is((select count(*)::int from my_notifications() where action = 'reminder_sent'), 0, 'or in their notifications');
select is((select unread from my_groups()), (select count(*)::int from activity_log where group_id = pg_temp.id('10')), 'or in the number of new ones');
select pg_temp.sign_in('a0');
select is((select count(*)::int from activity_log where action = 'reminder_sent'), 1, 'who sent it sees it');
select pg_temp.as_admin();
delete from group_members where id = pg_temp.id('c1');
update activity_log set created_at = now() - interval '21 hours' where action = 'reminder_sent';
select pg_temp.sign_in('a0');
select lives_ok($$ select remind(pg_temp.id('b1')) $$, 'the next day is fine');
-- Ravi has an account for a moment.
select pg_temp.as_admin();
update group_members set user_id = pg_temp.id('c0') where id = pg_temp.id('f1');
select pg_temp.sign_in('a0');
select lives_ok($$ select remind(pg_temp.id('f1')) $$, 'and so is another person on the same day');
select pg_temp.as_admin();
update group_members set user_id = null where id = pg_temp.id('f1');
select pg_temp.sign_in('c0');
select throws_ok($$ select remind(pg_temp.id('b1')) $$, '42501', null, 'a stranger can remind nobody');
select pg_temp.sign_in('d0');
select throws_ok($$ select remind(pg_temp.id('b1')) $$, '42501', null, 'nor can someone who left');

-- Friends across groups -------------------------------------------------------
select pg_temp.as_admin();
update profiles set avatar = 'https://lh3.googleusercontent.com/' || id;
select pg_temp.sign_in('b0');
select pg_temp.spend('e2', '20', '{"b2": 900}', '{"a2": 500, "b2": 400}');
select results_eq($$ select group_id, name, currency::text, simplify_debts, is_archived, my_member_id, debts from my_circle() order by name $$,
  $$ values (pg_temp.id('20'), 'Flat', 'INR', false, false, pg_temp.id('b2'), jsonb_build_array(jsonb_build_object('from', pg_temp.id('a2'), 'to', pg_temp.id('b2'), 'amount', 500))),
            (pg_temp.id('10'), 'Goa', 'INR', true, false, pg_temp.id('b1'), '[]'::jsonb) $$, 'all groups, with debts where they are not simplified');
select results_eq(
  $$ select m ->> 'name', (m ->> 'balance')::int, (m ->> 'has_left')::boolean, m ->> 'upi_id', m ->> 'user_id'
     from my_circle() c, jsonb_array_elements(c.members) m where c.name = 'Goa' order by 1 $$,
  $$ values ('Asha', 1000, false, 'asha@upi', pg_temp.id('a0')::text), ('Bala', -600, false, 'bala@upi', pg_temp.id('b0')::text),
            ('Dev', 0, true, null, pg_temp.id('d0')::text), ('Ravi', -400, false, null, null) $$, 'everyone''s balance, and the UPI ID only of people who are in the group');
select results_eq($$ select m ->> 'name' from my_circle() c, jsonb_array_elements(c.members) m where c.name = 'Goa' and m ->> 'avatar' is not null order by 1 $$,
  $$ values ('Asha'), ('Bala') $$, 'the same for pictures');
select pg_temp.sign_in('c0');
select is_empty('select * from my_circle()', 'a stranger gets nothing');
select pg_temp.sign_in('d0');
select is_empty('select * from my_circle()', 'nor does someone who left');

-- One payment for several groups ----------------------------------------------
create function pg_temp.payments(p_flat_amount bigint default 500) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('id', pg_temp.id('52'), 'group_id', pg_temp.id('20'), 'from_member_id', pg_temp.id('a2'), 'to_member_id', pg_temp.id('b2'), 'amount', p_flat_amount, 'method', 'upi', 'settled_on', '2026-12-05'),
    jsonb_build_object('id', pg_temp.id('51'), 'group_id', pg_temp.id('10'), 'from_member_id', pg_temp.id('b1'), 'to_member_id', pg_temp.id('a1'), 'amount', 600, 'method', 'upi', 'settled_on', '2026-12-05', 'note', 'All groups')) $$;
select pg_temp.sign_in('a0');
select lives_ok('select record_settlements(pg_temp.payments())', 'both are recorded together');
select results_eq($$ select id, amount, note, method::text from settlements order by id $$,
  $$ values (pg_temp.id('51'), 600::bigint, 'All groups', 'upi'), (pg_temp.id('52'), 500::bigint, '', 'upi') $$, 'each in its own group');
select is((select sum(balance)::int from my_groups()), 400, 'only Ravi still owes Asha');
select lives_ok('select record_settlements(pg_temp.payments())', 'a retry is fine');
select is((select count(*)::int from settlements), 2, 'and records nothing twice');
select delete_settlement(pg_temp.id('51'));
select throws_ok('select record_settlements(pg_temp.payments(501))', 'SK010', null, 'other details under the same id are refused');
select throws_ok($$ select record_settlements('[]') $$, '23514', null, 'nothing is not a payment');
select pg_temp.sign_in('c0');
select throws_ok('select record_settlements(pg_temp.payments())', '42501', null, 'a stranger cannot');
select pg_temp.as_admin();
update group_members set left_at = now() where id = pg_temp.id('b2');
delete from settlements;
select pg_temp.sign_in('a0');
select throws_ok('select record_settlements(pg_temp.payments())', '23514', null, 'when one of them is not possible');
select is((select count(*)::int from settlements), 0, 'none is recorded');

-- Importing -------------------------------------------------------------------
create function pg_temp.record(p_id text, p_paid jsonb, p_owed jsonb, p_method text default 'exact') returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.id(p_id), 'description', ' Old ' || p_id || ' ', 'amount', (select sum(value::bigint) from jsonb_each_text(p_owed)),
    'spent_on', '2026-10-01', 'category_id', pg_temp.category('Travel'), 'split_method', p_method, 'payers', pg_temp.parts(p_paid), 'splits', pg_temp.parts(p_owed)) $$;
create function pg_temp.old_payment(p_id text, p_from text, p_to text) returns jsonb language sql as $$
  select jsonb_build_object('id', pg_temp.id(p_id), 'from_member_id', pg_temp.id(p_from), 'to_member_id', pg_temp.id(p_to), 'amount', 50, 'settled_on', '2026-10-02') $$;
select is(import_records(pg_temp.id('10'),
  jsonb_build_array(pg_temp.record('31', '{"a1": 300}', '{"a1": 100, "b1": 100, "f1": 100}', 'equal'), pg_temp.record('32', '{"a1": 50, "b1": 50}', '{"f1": 100}')),
  jsonb_build_array(pg_temp.old_payment('33', 'f1', 'a1'))), 3, 'three records come in');
select results_eq($$ select id, description, amount, split_method::text, created_by_member_id from expenses where spent_on = '2026-10-01' order by id $$,
  $$ values (pg_temp.id('31'), 'Old 31', 300::bigint, 'equal', pg_temp.id('a1')), (pg_temp.id('32'), 'Old 32', 100::bigint, 'exact', pg_temp.id('a1')) $$, 'as normal expenses');
select is((select count(distinct created_at)::int from expenses where spent_on = '2026-10-01'), 2, 'with different times, for the pages of the list');
select is((select balance from group_balances(pg_temp.id('10')) where member_id = pg_temp.id('f1')), (-400 - 200 + 50)::bigint, 'they count in the balances');
select is((select summary from pg_temp.last_entry()), '{"count": 3}'::jsonb, 'the feed gets one line');
select is(import_records(pg_temp.id('10'), jsonb_build_array(pg_temp.record('31', '{"a1": 300}', '{"b1": 300}')), jsonb_build_array(pg_temp.old_payment('33', 'f1', 'a1'))), 0,
  'the same ones again add nothing');
select is((select count(*)::int from activity_log where action = 'expenses_imported'), 1, 'and are no news');
select throws_ok($$ select import_records(pg_temp.id('10')) $$, '23514', null, 'an empty import is refused');
select throws_ok($$ select import_records(pg_temp.id('10'), jsonb_build_array(pg_temp.record('34', '{"a2": 1}', '{"a1": 1}'))) $$, '23514', null, 'so is a member of another group');
select throws_ok($$ select import_records(pg_temp.id('10'), jsonb_build_array(pg_temp.record('34', '{"a1": 1}', '{"d1": 1}'))) $$, '23514', null, 'or someone who left');
select throws_ok($$ select import_records(pg_temp.id('10'), jsonb_build_array(pg_temp.record('34', '{"a1": 1}', '{"a1": 1}', 'itemised'))) $$, '23514', null, 'or a split that needs more details');
select throws_ok($$ select import_records(pg_temp.id('10'), '[]', jsonb_build_array(pg_temp.old_payment('35', 'f1', 'b2'))) $$, '23514', null, 'or a payment to a stranger');
select throws_ok($$ select import_records(pg_temp.id('10'), '[]', jsonb_build_array(pg_temp.old_payment('35', 'b2', 'f1'))) $$, '23514', null, 'or from one');
insert into categories (id, owner_id, name, icon, color) select pg_temp.id('ca'), pg_temp.id('a0'), 'Mine', icon, color from categories where id = pg_temp.category('Travel');
select throws_ok($$ select import_records(pg_temp.id('10'), jsonb_build_array(pg_temp.record('34', '{"a1": 1}', '{"a1": 1}') || jsonb_build_object('category_id', pg_temp.id('ca')))) $$, '23514', null, 'or a private category');
select throws_ok($$ select import_records(pg_temp.id('10'), jsonb_build_array(pg_temp.record('34', '{"a1": 2}', '{"b1": 1}'))); set constraints all immediate $$, '23514', null, 'or sums that do not match');
select pg_temp.sign_in('c0');
select throws_ok($$ select import_records(pg_temp.id('10'), jsonb_build_array(pg_temp.record('36', '{"a1": 1}', '{"a1": 1}'))) $$, '42501', null, 'a stranger cannot import');

-- Numbers ---------------------------------------------------------------------
select pg_temp.as_admin();
delete from expenses where group_id = pg_temp.id('10');
update group_members set left_at = null where id = pg_temp.id('b2');
select pg_temp.sign_in('a0');
select is(group_stats(pg_temp.id('10')),
  '{"total": 0, "count": 0, "from": null, "to": null, "unit": "month", "categories": [], "members": [], "periods": [], "biggest": null}'::jsonb, 'an empty group has zeros');
select pg_temp.spend('41', '10', '{"a1": 700}', '{"a1": 300, "b1": 400}', '2026-12-01');
select pg_temp.spend('42', '10', '{"a1": 100, "b1": 200}', '{"b1": 300}', '2026-12-01', 'Groceries');
select pg_temp.spend('43', '10', '{"a1": 50}', '{"b1": 50}', '2026-12-03');
select pg_temp.spend('44', '10', '{"a1": 9999}', '{"b1": 9999}', '2026-12-04');
select delete_expense(pg_temp.id('44'), 1);
select is(group_stats(pg_temp.id('10')), jsonb_build_object('total', 1050, 'count', 3, 'from', '2026-12-01', 'to', '2026-12-03', 'unit', 'day',
  'categories', jsonb_build_array(jsonb_build_object('id', pg_temp.category('Travel'), 'amount', 750), jsonb_build_object('id', pg_temp.category('Groceries'), 'amount', 300)),
  'members', jsonb_build_array(jsonb_build_object('id', pg_temp.id('b1'), 'share', 750, 'paid', 200), jsonb_build_object('id', pg_temp.id('a1'), 'share', 300, 'paid', 850)),
  'periods', '[{"start": "2026-12-01", "amount": 1000}, {"start": "2026-12-03", "amount": 50}]'::jsonb,
  'biggest', jsonb_build_object('id', pg_temp.id('41'), 'description', 'Expense 41', 'amount', 700, 'spent_on', '2026-12-01')), 'everything that was not deleted, added up in each way');
select pg_temp.spend('45', '10', '{"a1": 10}', '{"b1": 10}', '2026-09-15');
select is(group_stats(pg_temp.id('10')) -> 'periods', '[{"start": "2026-09-01", "amount": 10}, {"start": "2026-12-01", "amount": 1050}]'::jsonb, 'a long time is shown by month');
select pg_temp.sign_in('c0');
select throws_ok($$ select group_stats(pg_temp.id('10')) $$, '42501', null, 'a stranger gets no numbers');
select pg_temp.sign_in('d0');
select throws_ok($$ select group_stats(pg_temp.id('10')) $$, '42501', null, 'nor does someone who left');

select pg_temp.sign_in('a0');
select save_personal_expense(pg_temp.id('91'), 40, 'INR', '2026-12-01', pg_temp.category('Travel'), 'Bus');
select save_personal_expense(pg_temp.id('92'), 70, 'USD', '2026-12-01', pg_temp.category('Travel'), 'Book');
select results_eq($$ select spent_on, currency::text, amount from daily_spending('2026-11-30', '2026-12-31') $$,
  $$ values ('2026-12-01'::date, 'INR', 840::bigint), ('2026-12-01', 'USD', 70) $$, 'my own part of each day in all groups, for each currency');
select pg_temp.sign_in('b0');
select is((select sum(amount)::int from daily_spending('2026-12-03', '2026-12-31')), 50, 'each person has their own numbers');
select pg_temp.sign_in('c0');
select is_empty($$ select * from daily_spending('2000-01-01', '2100-01-01') $$, 'and a stranger none');

select pg_temp.as_admin();
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('role', 'anon', true);
select throws_ok('select * from my_circle()', '42501', null, 'signed-out callers cannot see friends');
select throws_ok($$ select group_stats(pg_temp.id('10')) $$, '42501', null, 'or numbers');
select throws_ok($$ select remind(pg_temp.id('b1')) $$, '42501', null, 'or remind anyone');
select pg_temp.as_admin();
select lives_ok('set constraints all immediate', 'every sum still holds');
select * from finish();
rollback;
