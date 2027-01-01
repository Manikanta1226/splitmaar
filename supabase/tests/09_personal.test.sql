-- Personal and recurring expenses, and spending. Asha and Bala share a group.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(64);

create function pg_temp.sign_in(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_admin() returns void language sql as $$ select set_config('role', 'postgres', true) $$;
create function pg_temp.id(p_short text) returns uuid language sql as $$ select (p_short || '000000-0000-0000-0000-000000000000')::uuid $$;
create function pg_temp.default_category(p_name text) returns uuid language sql as $$ select id from public.categories where name = p_name and owner_id is null $$;

insert into auth.users (id, email, raw_app_meta_data)
select pg_temp.id(short), name || '@users.invalid', '{"provider":"email"}' from (values ('a0', 'asha'), ('b0', 'bala')) v(short, name);
insert into groups (id, name) values (pg_temp.id('10'), 'Goa');
insert into group_members (id, group_id, user_id, display_name, role) values
  (pg_temp.id('a1'), pg_temp.id('10'), pg_temp.id('a0'), 'Asha', 'owner'), (pg_temp.id('b1'), pg_temp.id('10'), pg_temp.id('b0'), 'Bala', 'member');
insert into categories (id, owner_id, name, archived_at) values
  (pg_temp.id('ca'), pg_temp.id('a0'), 'Pets', null), (pg_temp.id('cb'), pg_temp.id('b0'), 'Bala private', null),
  (pg_temp.id('cc'), pg_temp.id('a0'), 'Old hobby', now());

create function pg_temp.save(
  p_id text, p_amount bigint, p_on date default '2026-12-05', p_category uuid default pg_temp.default_category('Travel'), p_version integer default null,
  p_description text default '', p_method payment_method default null, p_currency currency_code default 'INR'
) returns integer language sql as $$
  select public.save_personal_expense(pg_temp.id(p_id), p_amount, p_currency, p_on, p_category, p_description, p_method, p_version) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Adding and editing ---------------------------------------------------------
select pg_temp.sign_in(pg_temp.id('a0'));
select is(pg_temp.save('e1', 25000, p_description => '  Shoes ', p_method => 'upi'), 1, 'a personal expense starts at version 1');
select results_eq('select owner_id, group_id, description, amount, currency::text, payment_method::text from expenses',
  $$ values (pg_temp.id('a0'), null::uuid, 'Shoes', 25000::bigint, 'INR', 'upi') $$, 'it is saved for the person who added it');
select is(pg_temp.save('e1', 25000, p_description => 'Shoes', p_method => 'upi'), 1, 'a retry returns the saved version');
select is(pg_temp.save('e1', 26000, p_description => 'Shoes', p_method => 'upi'), 2, 'the first save can be changed after a lost reply');
select is(pg_temp.save('e1', 26000, '2026-12-06', p_version => 2), 3, 'an edit raises the version');
select is(pg_temp.save('e1', 26000, '2026-12-06', p_version => 2), 3, 'an edit can be retried');
select throws_ok($$ select pg_temp.save('e1', 100, p_version => 2) $$, 'SK001', 'expense_changed', 'an edit of an old version is refused');
select throws_ok($$ select pg_temp.save('e1', 100) $$, 'SK001', 'expense_changed', 'and so is a late first save');
select is(pg_temp.save('e2', 5000, p_category => pg_temp.id('ca')), 1, 'the user''s own category can be used');
select throws_ok($$ select pg_temp.save('e3', 100, p_category => pg_temp.id('cb')) $$, '23514', 'category_not_yours', 'someone else''s category cannot');
select throws_ok($$ select pg_temp.save('e3', 100, p_category => pg_temp.id('cc')) $$, '23514', 'category_not_yours', 'an archived category cannot be chosen');
update categories set archived_at = now() where id = pg_temp.id('ca');
select is(pg_temp.save('e2', 6000, p_category => pg_temp.id('ca'), p_version => 1), 2, 'but an expense can keep it');
select throws_ok($$ select pg_temp.save('e3', 0) $$, '23514', null, 'nothing spent is refused');
select throws_ok($$ select pg_temp.save('e3', -100) $$, '23514', null, 'a negative amount is refused');
select throws_ok($$ select pg_temp.save('e3', 100, '0026-12-05') $$, '23514', null, 'a mistyped year is refused');
select throws_ok($$ select pg_temp.save('e3', 100, p_version => 1) $$, 'SK009', 'expense_deleted', 'an edit of an expense that does not exist is refused');
select is((select count(*)::int from expenses), 2, 'none of them left anything behind');

-- Nobody else ----------------------------------------------------------------
select pg_temp.sign_in(pg_temp.id('b0'));
select is((select count(*)::int from expenses), 0, 'people in the same group do not see each other''s personal expenses');
select throws_ok($$ select pg_temp.save('e1', 100, p_version => 3) $$, '42501', 'not_your_expense', 'or change them');
select throws_ok($$ select pg_temp.save('e1', 100) $$, '42501', 'not_your_expense', 'or take over the id');
select throws_ok($$ select delete_expense(pg_temp.id('e1'), 3) $$, '42501', 'not_a_member', 'or delete them');
select throws_ok($$ select delete_expense(gen_random_uuid(), 1) $$, '42501', 'not_a_member', 'an unknown expense gives the same answer');
select throws_ok($$ insert into expenses (id, owner_id, amount, currency, spent_on, category_id)
  values (gen_random_uuid(), pg_temp.id('b0'), 1, 'INR', '2026-12-05', pg_temp.default_category('Travel')) $$, '42501', null, 'a direct insert is refused');
select set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select pg_temp.save('e3', 100) $$, '42501', null, 'a signed-out caller cannot save');
select throws_ok($$ select generate_recurring(current_date) $$, '42501', null, 'or create recurring expenses');
select throws_ok($$ select * from monthly_spending('2026-01-01', '2026-12-31') $$, '42501', null, 'or read spending');
select throws_ok($$ select * from export_spending('2026-01-01', '2026-12-31') $$, '42501', null, 'or export it');

-- Deleting -------------------------------------------------------------------
select pg_temp.sign_in(pg_temp.id('a0'));
select throws_ok($$ select delete_expense(pg_temp.id('e1'), 2) $$, 'SK001', 'expense_changed', 'a delete of an old version is refused');
select lives_ok($$ select delete_expense(pg_temp.id('e1'), 3) $$, 'the owner can delete');
select lives_ok($$ select delete_expense(pg_temp.id('e1'), 3) $$, 'a delete can be retried');
select results_eq('select id from expenses', $$ values (pg_temp.id('e2')) $$, 'a deleted expense is hidden');
select throws_ok($$ select pg_temp.save('e1', 100, p_version => 4) $$, 'SK009', 'expense_deleted', 'and cannot be edited');

-- Spending -------------------------------------------------------------------
create function pg_temp.spend(p_id text, p_amount bigint, p_a bigint, p_b bigint) returns integer language sql as $$
  select public.save_group_expense(pg_temp.id(p_id), pg_temp.id('10'), 'Hotel', p_amount, '2026-11-20', pg_temp.default_category('Travel'), 'exact',
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.id('b1'), 'amount', p_amount)),
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.id('a1'), 'amount', p_a), jsonb_build_object('member_id', pg_temp.id('b1'), 'amount', p_b))) $$;
create function pg_temp.spending(p_from date default '2026-01-01', p_to date default '2026-12-31') returns text language sql as $$
  select string_agg(to_char(month, 'MM') || ' ' || currency || ' ' || c.name || ' ' || amount, ', ' order by month, currency, c.name)
  from public.monthly_spending(p_from, p_to) s join public.categories c on c.id = s.category_id $$;
select pg_temp.spend('91', 10000, 7000, 3000);
select pg_temp.spend('92', 500, 0, 500);
select pg_temp.save('e4', 1500, '2026-11-30');
select pg_temp.save('e5', 900, '2026-11-01', p_currency => 'USD');
select is(pg_temp.spending(), '11 INR Travel 8500, 11 USD Travel 900, 12 INR Pets 6000',
  'spending is personal expenses plus one''s own share, per currency');
select is(pg_temp.spending('2026-11-02', '2026-11-29'), '11 INR Travel 7000', 'both ends of the period are respected');
select record_settlement(gen_random_uuid(), pg_temp.id('10'), pg_temp.id('a1'), pg_temp.id('b1'), 7000, 'cash', '2026-11-25');
select is(pg_temp.spending('2026-11-02', '2026-11-29'), '11 INR Travel 7000', 'a payment to a friend is not spending');
select pg_temp.spend('93', 300, 300, 0);
select delete_expense(pg_temp.id('93'), 1);
select is(pg_temp.spending('2026-11-02', '2026-11-29'), '11 INR Travel 7000', 'neither is a deleted group expense');
select results_eq($$ select spent_on, description, category, in_group, group_name, currency::text, total, my_share from export_spending('2026-11-01', '2026-12-31') $$,
  $$ values ('2026-11-01'::date, '', 'Travel', false, null, 'USD', 900::bigint, 900::bigint), ('2026-11-20', 'Hotel', 'Travel', true, 'Goa', 'INR', 10000, 7000),
    ('2026-11-30', '', 'Travel', false, null, 'INR', 1500, 1500), ('2026-12-05', '', 'Pets', false, null, 'INR', 6000, 6000) $$,
  'the export lists the same expenses, oldest first');
select pg_temp.sign_in(pg_temp.id('b0'));
select is(pg_temp.spending(), '11 INR Travel 3500', 'someone else in the group has their own share, and nothing personal of others');
select pg_temp.sign_in(pg_temp.id('a0'));
select remove_member(pg_temp.id('a1'));
select is(pg_temp.spending('2026-11-02', '2026-11-29'), '11 INR Travel 7000', 'leaving a group does not change what was spent');
select results_eq($$ select description, group_name, total, my_share, in_group from export_spending('2026-11-20', '2026-11-20') $$,
  $$ values ('', null::text, null::bigint, 7000::bigint, true) $$, 'but the details of the group are no longer readable');

-- Recurring ------------------------------------------------------------------
select pg_temp.as_admin();
select is((select array_agg(private.occurrence('2026-01-31', 'monthly', n) order by n) from unnest(array[0, 1, 2, 3, 12, 25]) n),
  array['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2027-01-31', '2028-02-29']::date[], 'the 31st falls on the last day of shorter months');
select is(private.occurrence('2026-12-28', 'weekly', 2), '2027-01-11'::date, 'weekly is every seven days');

select pg_temp.sign_in(pg_temp.id('a0'));
insert into recurring_expenses (id, user_id, description, amount, category_id, payment_method, frequency, start_on, next_on) values
  (pg_temp.id('71'), pg_temp.id('a0'), 'Milk', 700, pg_temp.default_category('Groceries'), 'cash', 'weekly', current_date - 15, current_date - 15);
create function pg_temp.milk() returns text language sql as $$
  select string_agg((current_date - spent_on)::text, ' ' order by spent_on) from public.expenses where recurring_id = pg_temp.id('71') $$;
select throws_ok($$ select generate_recurring(current_date + 2) $$, '23514', 'today_invalid', 'nobody can pull expenses out of the future');
select throws_ok($$ select generate_recurring(null) $$, '23514', 'today_invalid', 'today is required');
select is(generate_recurring(current_date), 3, 'missed dates are created');
select is(pg_temp.milk(), '15 8 1', 'on the right days');
select results_eq($$ select distinct description, amount, currency::text, payment_method::text, owner_id, version from expenses where recurring_id = pg_temp.id('71') $$,
  $$ values ('Milk', 700::bigint, 'INR', 'cash', pg_temp.id('a0'), 1) $$, 'with the details of the rule');
select is((select count(distinct created_at)::int from expenses where recurring_id = pg_temp.id('71')), 3, 'and with different times, for the pages of a list');
select is((select next_on from recurring_expenses), current_date + 6, 'the next date is known');
select is(generate_recurring(current_date), 0, 'asking again creates nothing');
select delete_expense(id, 1) from expenses where recurring_id = pg_temp.id('71') and spent_on = current_date - 1;
update recurring_expenses set next_on = start_on;
select is(generate_recurring(current_date), 0, 'a deleted date stays deleted, even when all dates are gone through again');
select is(pg_temp.milk(), '15 8', 'the others are still there once');
update recurring_expenses set amount = 800, start_on = current_date - 15, end_on = current_date - 5, next_on = current_date - 15;
select is(generate_recurring(current_date), 0, 'nothing after the end date');
insert into recurring_expenses (id, user_id, amount, category_id, frequency, start_on, next_on, end_on) values
  (pg_temp.id('72'), pg_temp.id('a0'), 100, pg_temp.default_category('Travel'), 'weekly', current_date - 14, current_date - 14, current_date - 7),
  (pg_temp.id('73'), pg_temp.id('a0'), 100, pg_temp.default_category('Travel'), 'monthly', current_date + 1, current_date + 1, null);
select is(generate_recurring(current_date), 2, 'the end date itself still counts, and a future start waits');
select is((select amount from expenses where recurring_id = pg_temp.id('71') limit 1), 700::bigint, 'changing the rule leaves earlier expenses alone');

select is(generate_recurring(current_date + 1), 1, 'tomorrow, the next one is created');

select pg_temp.sign_in(pg_temp.id('b0'));
select is(generate_recurring(current_date), 0, 'nobody creates expenses from someone else''s rule');
select is((select count(*)::int from recurring_expenses), 0, 'or sees it');
select pg_temp.sign_in(pg_temp.id('a0'));
delete from recurring_expenses where id = pg_temp.id('71');
select is((select count(*)::int from expenses where description = 'Milk'), 2, 'deleting a rule keeps the expenses it created');

-- Budgets --------------------------------------------------------------------
insert into budgets (user_id, amount) values (pg_temp.id('a0'), 100000);
select throws_ok($$ insert into budgets (user_id, amount) values (pg_temp.id('a0'), 200000) $$, '23505', null, 'there is one overall budget');
insert into budgets (user_id, category_id, amount) values (pg_temp.id('a0'), null, 200000)
  on conflict (user_id, category_id) do update set amount = excluded.amount;
select results_eq('select amount from budgets', array[200000::bigint], 'setting it again replaces it');
select throws_ok($$ update budgets set category_id = pg_temp.id('cb') $$, '42501', null, 'a budget cannot use someone else''s category');
select throws_ok($$ update budgets set user_id = pg_temp.id('b0') $$, '42501', null, 'or be moved to someone else');
select pg_temp.sign_in(pg_temp.id('b0'));
select is((select count(*)::int from budgets), 0, 'budgets are private');

select * from finish();
rollback;
