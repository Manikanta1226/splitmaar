-- Notifications and how far each person has read. Asha owns Goa, Bala joins it, Ravi is a
-- guest, Dev has left, Chitra is a stranger with a group of her own.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(43);

create function pg_temp.id(p_short text) returns uuid language sql as $$ select (p_short || '000000-0000-0000-0000-000000000000')::uuid $$;
create function pg_temp.sign_in(p_short text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p_short), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_admin() returns void language sql as $$ select set_config('role', 'postgres', true) $$;
create function pg_temp.spend(p_id text, p_group text, p_paid_by text, p_owed_by text) returns void language sql as $$
  select public.save_group_expense(pg_temp.id(p_id), pg_temp.id(p_group), 'Expense ' || p_id, 1000, '2026-12-01',
    (select id from public.categories where name = 'Travel' and owner_id is null), 'exact',
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.id(p_paid_by), 'amount', 1000)),
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.id(p_owed_by), 'amount', 1000))) $$;
create function pg_temp.unread(p_group text default '10') returns integer language sql as $$ select unread from public.my_groups() where id = pg_temp.id(p_group) $$;
create function pg_temp.entry(p_expense text) returns bigint language sql security definer as $$
  select max(id) from public.activity_log where entity_id = pg_temp.id(p_expense) $$;
create temporary table codes (name text primary key, code text);
grant all on codes to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email, raw_app_meta_data)
select pg_temp.id(short), name || '@users.invalid', '{"provider":"email"}'
from (values ('a0', 'asha'), ('b0', 'bala'), ('c0', 'chitra'), ('d0', 'dev'), ('e0', 'esha')) v(short, name);
update profiles set display_name = initcap(split_part(u.email, '@', 1)) from auth.users u where u.id = profiles.id and u.email like '%@users.invalid';
insert into groups (id, name) values (pg_temp.id('10'), 'Goa'), (pg_temp.id('20'), 'Flat'), (pg_temp.id('30'), 'Office');
insert into group_members (id, group_id, user_id, display_name, role, left_at) values
  (pg_temp.id('a1'), pg_temp.id('10'), pg_temp.id('a0'), 'Asha', 'owner', null),
  (pg_temp.id('f1'), pg_temp.id('10'), null, 'Ravi', 'member', null),
  (pg_temp.id('d1'), pg_temp.id('10'), pg_temp.id('d0'), 'Dev', 'member', now()),
  (pg_temp.id('c2'), pg_temp.id('20'), pg_temp.id('c0'), 'Chitra', 'owner', null),
  (pg_temp.id('a3'), pg_temp.id('30'), pg_temp.id('a0'), 'Asha', 'owner', null),
  (pg_temp.id('b3'), pg_temp.id('30'), pg_temp.id('b0'), 'Bala', 'member', null);
update profiles set avatar = pg_temp.id('a0') || '/1.webp' where id = pg_temp.id('a0');

-- Joining ---------------------------------------------------------------------
select pg_temp.sign_in('a0');
select pg_temp.spend('e1', '10', 'a1', 'f1');
insert into codes select 'open', code from create_invite(pg_temp.id('10'));
insert into codes select 'claim', code from create_invite(pg_temp.id('10'), pg_temp.id('f1'));
select pg_temp.as_admin();
-- Everything in this test happens at the same instant, so say what came first.
update activity_log set created_at = created_at - interval '1 hour';
select pg_temp.sign_in('b0');
select lives_ok($$ select join_group((select code from codes where name = 'open')) $$, 'Bala joins');
select is(pg_temp.unread(), 0, 'someone new starts with everything read');
select is_empty('select id from my_notifications()', 'and what happened before is not news');
select pg_temp.as_admin();
-- A name that is easy to use below, instead of a random id.
update activity_log set actor_member_id = pg_temp.id('b1'), entity_id = pg_temp.id('b1') where action = 'member_joined';
update group_members set id = pg_temp.id('b1') where group_id = pg_temp.id('10') and user_id = pg_temp.id('b0');
select pg_temp.sign_in('a0');
select is(pg_temp.unread(), 1, 'the others hear that Bala joined');
select results_eq('select action::text, names ->> pg_temp.id(''b1'')::text from my_notifications()', $$ values ('member_joined', 'Bala') $$, 'by name');

-- Something new ---------------------------------------------------------------
select pg_temp.spend('e2', '10', 'a1', 'b1');
select is(pg_temp.unread(), 1, 'my own expense is not news to me');
select pg_temp.sign_in('b0');
select is(pg_temp.unread(), 1, 'but it is to Bala');
select results_eq(
  $$ select group_id, group_name, currency::text, my_member_id, actor_member_id, actor_avatar, action::text, entity_id, summary ->> 'description', names, is_unread
     from my_notifications() $$,
  $$ values (pg_temp.id('10'), 'Goa', 'INR', pg_temp.id('b1'), pg_temp.id('a1'), pg_temp.id('a0') || '/1.webp', 'expense_added', pg_temp.id('e2'), 'Expense e2',
             jsonb_build_object(pg_temp.id('a1'), 'Asha'), true) $$,
  'with all that the sentence needs, and nobody else''s name');
select record_settlement(pg_temp.id('51'), pg_temp.id('10'), pg_temp.id('b1'), pg_temp.id('a1'), 400, 'cash', '2026-12-02', '');
select pg_temp.sign_in('a0');
select results_eq('select action::text, names from my_notifications() limit 1',
  $$ values ('settlement_added', jsonb_build_object(pg_temp.id('a1'), 'Asha', pg_temp.id('b1'), 'Bala')) $$, 'a payment names both sides');

-- Reading ---------------------------------------------------------------------
select lives_ok($$ select mark_read(pg_temp.id('10')) $$, 'Asha opens the group');
select is(pg_temp.unread(), 0, 'it is read');
select is((select bool_or(is_unread) from my_notifications()), false, 'the list says so too, and still has the entries');
select pg_temp.sign_in('b0');
select is(pg_temp.unread(), 1, 'reading is each person''s own');

select pg_temp.sign_in('a0');
select pg_temp.spend('e3', '10', 'a1', 'b1');
select pg_temp.spend('e4', '10', 'a1', 'b1');
select pg_temp.spend('e5', '30', 'a3', 'b3');
select pg_temp.sign_in('b0');
select is(pg_temp.unread(), 3, 'three are waiting in Goa');
select is(pg_temp.unread('30'), 1, 'and one in Office');
select is((select array_agg(entity_id) from my_notifications()), array[pg_temp.id('e5'), pg_temp.id('e4'), pg_temp.id('e3'), pg_temp.id('e2')],
  'all groups come in one list, the newest first');
select mark_read(p_up_to => pg_temp.entry('e3'));
select is(pg_temp.unread(), 1, 'what arrived after the list was loaded stays unread');
select mark_read(p_up_to => pg_temp.entry('e2'));
select is(pg_temp.unread(), 1, 'an older list does not make things unread again');
select mark_read(pg_temp.id('10'));
select is(pg_temp.unread('30'), 1, 'one group leaves the others alone');
select mark_read();
select is(pg_temp.unread('30'), 0, 'without a group, all are read');

-- Pages -----------------------------------------------------------------------
select pg_temp.as_admin();
insert into activity_log (group_id, actor_member_id, action, entity_id) select pg_temp.id('30'), pg_temp.id('a3'), 'expense_added', gen_random_uuid() from generate_series(1, 31);
select pg_temp.sign_in('b0');
select is((select count(*)::int from my_notifications()), 30, 'a page has 30');
select is((select count(*)::int from my_notifications((select min(id) from my_notifications()))), 5, 'the next page has the rest');
select is((select max(id) < (select min(id) from my_notifications()) from my_notifications((select min(id) from my_notifications()))), true, 'without repeating any');

-- Other people ----------------------------------------------------------------
select pg_temp.sign_in('c0');
select is_empty('select id from my_notifications()', 'a stranger gets nothing');
select lives_ok($$ select mark_read(pg_temp.id('10')) $$, 'and marking a group they are not in does nothing');
select pg_temp.sign_in('d0');
select is_empty('select id from my_notifications()', 'someone who left gets nothing');
select is_empty('select id from my_groups()', 'and sees no group');
select mark_read();
select pg_temp.as_admin();
select is((select last_read_activity_id from group_members where id = pg_temp.id('d1')), 0::bigint, 'and marks nothing');
select is((select last_read_activity_id < (select max(id) from activity_log where group_id = pg_temp.id('30')) from group_members where id = pg_temp.id('b3')), true,
  'nobody moved what Bala has read');

update group_invites set revoked_at = null;
select pg_temp.sign_in('d0');
select lives_ok($$ select join_group((select code from codes where name = 'open')) $$, 'Dev comes back');
select is(pg_temp.unread(), 0, 'and starts with everything read');
select pg_temp.sign_in('e0');
select lives_ok($$ select join_group((select code from codes where name = 'claim')) $$, 'Esha takes over the guest');
select is(pg_temp.unread(), 0, 'and starts with everything read');

-- Names of people who did not do it themselves --------------------------------
select pg_temp.sign_in('b0');
select add_guest(pg_temp.id('f5'), pg_temp.id('10'), 'Meera');
select record_settlement(pg_temp.id('52'), pg_temp.id('10'), pg_temp.id('f5'), pg_temp.id('a1'), 100, 'cash', '2026-12-02', '');
select pg_temp.sign_in('a0');
select results_eq('select action::text, names ->> pg_temp.id(''f5'')::text from my_notifications() limit 2',
  $$ values ('settlement_added', 'Meera'), ('guest_added', 'Meera') $$, 'the guest is named in both');
select is((select names ->> pg_temp.id('b1')::text from my_notifications() limit 1), 'Bala', 'next to the person who wrote it down');

-- Who may ask -----------------------------------------------------------------
select throws_ok('select last_read_activity_id from group_members', '42501', null, 'how far others have read is private');
select throws_ok('select updated_at from group_members', '42501', null, 'and so is when they read');
select isnt_empty('select id, group_id, user_id, display_name, role, left_at, created_at from group_members', 'the other columns are for all members');
select pg_temp.as_admin();
select set_config('request.jwt.claims', '{"role":"authenticated"}', true), set_config('role', 'authenticated', true);
select is_empty('select id from my_notifications()', 'a token without a user gets nothing');
select is_empty('select id from my_groups()', 'and has no groups');
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('role', 'anon', true);
select throws_ok('select * from my_notifications()', '42501', null, 'signed-out callers cannot read notifications');
select throws_ok('select * from my_groups()', '42501', null, 'or groups');
select throws_ok('select mark_read()', '42501', null, 'or mark anything');

select * from finish();
rollback;
