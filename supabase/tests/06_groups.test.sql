-- Groups, roles, invites and guests. Asha owns the group, Bala joins, Chitra stays a
-- stranger, Dev joins and is removed, Esha takes over the guest Ravi.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(63);

create function pg_temp.sign_in(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_admin() returns void language sql as $$ select set_config('role', 'postgres', true) $$;
-- The member id of a person in a group, whoever is signed in.
create function pg_temp.member(p_name text, p_group uuid default '10000000-0000-0000-0000-000000000000') returns uuid
language sql security definer as $$ select id from public.group_members where display_name = p_name and group_id = p_group $$;
grant execute on function pg_temp.sign_in(uuid), pg_temp.as_admin(), pg_temp.member(text, uuid) to authenticated;
create table pg_temp.codes (name text primary key, code text);
grant all on pg_temp.codes to authenticated;

insert into auth.users (id, email, raw_app_meta_data)
select id::uuid, name || '@users.invalid', '{"provider":"email"}'
from (values ('a0000000-0000-0000-0000-000000000000', 'asha'), ('b0000000-0000-0000-0000-000000000000', 'bala'),
             ('c0000000-0000-0000-0000-000000000000', 'chitra'), ('d0000000-0000-0000-0000-000000000000', 'dev'),
             ('e0000000-0000-0000-0000-000000000000', 'esha')) v(id, name);
update profiles p set display_name = initcap(split_part(u.email, '@', 1)) from auth.users u where u.id = p.id;

-- Creating ------------------------------------------------------------------
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
select lives_ok($$ select create_group('10000000-0000-0000-0000-000000000000', '  Goa  ', 'trip', 'INR') $$, 'a user can create a group');
select results_eq('select name, type::text, currency::text from groups', $$ values ('Goa', 'trip', 'INR') $$, 'the group is saved, with the name trimmed');
select results_eq('select display_name, role::text from group_members', $$ values ('Asha', 'owner') $$, 'the creator is the owner');
select lives_ok($$ select create_group('10000000-0000-0000-0000-000000000000', 'Goa', 'trip', 'INR') $$, 'a retry is accepted');
select is((select count(*)::int from group_members) + (select count(*)::int from activity_log), 2, 'a retry adds nothing');
select throws_ok($$ select create_group(gen_random_uuid(), '   ', 'trip', 'INR') $$, '23514', null, 'an empty name is refused');

-- A stranger is refused by every function ------------------------------------
select lives_ok($$ select add_guest('f1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'Ravi') $$, 'a member can add a guest');
select lives_ok($$ select add_guest('f1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'Ravi') $$, 'adding a guest can be retried');
select is((select count(*)::int from group_members where display_name = 'Ravi' and user_id is null), 1, 'the retry adds one guest only');

select pg_temp.sign_in('c0000000-0000-0000-0000-000000000000');
select throws_ok($$ select create_group('10000000-0000-0000-0000-000000000000', 'Mine now', 'trip', 'INR') $$, '42501', 'not_a_member', 'stranger cannot reuse a group id');
select throws_ok($$ select update_group('10000000-0000-0000-0000-000000000000', p_name => 'x') $$, '42501', 'not_a_member', 'stranger cannot rename the group');
select throws_ok($$ select add_guest(gen_random_uuid(), '10000000-0000-0000-0000-000000000000', 'x') $$, '42501', 'not_a_member', 'stranger cannot add a guest');
select throws_ok($$ select remove_member('f1000000-0000-0000-0000-000000000000') $$, '42501', 'not_a_member', 'stranger cannot remove a member');
select throws_ok($$ select remove_member(gen_random_uuid()) $$, '42501', 'not_a_member', 'an unknown member gives the same answer');
select throws_ok($$ select create_invite('10000000-0000-0000-0000-000000000000') $$, '42501', 'not_a_member', 'stranger cannot create an invite');
select throws_ok($$ select revoke_invites('10000000-0000-0000-0000-000000000000') $$, '42501', 'not_a_member', 'stranger cannot revoke invites');

-- Inviting ------------------------------------------------------------------
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
insert into codes select 'open', code from create_invite('10000000-0000-0000-0000-000000000000');
select matches((select code from codes where name = 'open'), '^[A-HJ-NP-Z2-9]{10}$', 'an invite code has ten clear characters');
select is((select code from create_invite('10000000-0000-0000-0000-000000000000')), (select code from codes where name = 'open'), 'asking again returns the same invite');
select throws_ok('select * from group_invites', '42501', null, 'the creator still cannot list invites');

select pg_temp.sign_in('b0000000-0000-0000-0000-000000000000');
select results_eq($$ select group_name, member_count, guest_name, is_member from preview_invite((select lower(code) || ' ' from codes where name = 'open')) $$,
  $$ values ('Goa', 2, null::text, false) $$, 'an invite can be previewed, in any letter case');
select throws_ok($$ select * from preview_invite('AAAAAAAAAA') $$, 'SK006', 'invite_not_valid', 'a wrong code is refused');
select throws_ok($$ select join_group('AAAAAAAAAA') $$, 'SK006', 'invite_not_valid', 'a wrong code cannot be used to join');
select is((select count(*)::int from groups), 0, 'a preview does not give access');
select is((select join_group(code) from codes where name = 'open'), '10000000-0000-0000-0000-000000000000'::uuid, 'joining returns the group');
select is((select join_group(code) from codes where name = 'open'), '10000000-0000-0000-0000-000000000000'::uuid, 'joining twice is harmless');
select results_eq($$ select display_name, role::text from group_members where user_id is not null order by 1 $$,
  $$ values ('Asha', 'owner'), ('Bala', 'member') $$, 'the new member is listed once and is not an owner');

-- Roles ---------------------------------------------------------------------
select throws_ok($$ select update_group('10000000-0000-0000-0000-000000000000', p_name => 'Bala''s') $$, 'SK003', 'owner_only', 'a member cannot change group settings');
select throws_ok($$ select remove_member('f1000000-0000-0000-0000-000000000000') $$, 'SK003', 'owner_only', 'a member cannot remove someone else');
select lives_ok($$ select create_invite('10000000-0000-0000-0000-000000000000') $$, 'a member can invite people');

-- Expired and revoked invites -----------------------------------------------
select pg_temp.as_admin();
update group_invites set expires_at = now() - interval '1 second' where code = (select code from codes where name = 'open');
select pg_temp.sign_in('d0000000-0000-0000-0000-000000000000');
select throws_ok($$ select join_group((select code from codes where name = 'open')) $$, 'SK006', 'invite_not_valid', 'an expired invite is refused');
select throws_ok($$ select * from preview_invite((select code from codes where name = 'open')) $$, 'SK006', 'invite_not_valid', 'an expired invite shows nothing');
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
insert into codes select 'second', code from create_invite('10000000-0000-0000-0000-000000000000');
select isnt((select code from codes where name = 'second'), (select code from codes where name = 'open'), 'an expired invite is replaced by a new one');
select pg_temp.sign_in('b0000000-0000-0000-0000-000000000000');
select lives_ok($$ select revoke_invites('10000000-0000-0000-0000-000000000000') $$, 'any member can stop all invites');
select pg_temp.sign_in('d0000000-0000-0000-0000-000000000000');
select throws_ok($$ select join_group((select code from codes where name = 'second')) $$, 'SK006', 'invite_not_valid', 'a revoked invite is refused');

-- Guests: Bala pays for Ravi, then Esha takes over Ravi -----------------------
select pg_temp.sign_in('b0000000-0000-0000-0000-000000000000');
select lives_ok(format($$ select save_group_expense('e1000000-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000000', 'Taxi', 10000,
  '2026-12-01', (select id from categories where name = 'Travel'), 'equal',
  '[{"member_id":"%1$s","amount":10000}]', '[{"member_id":"%1$s","amount":5000},{"member_id":"%2$s","amount":5000}]') $$,
  pg_temp.member('Bala'), pg_temp.member('Ravi')), 'a guest can share an expense');
insert into codes select 'claim', code from create_invite('10000000-0000-0000-0000-000000000000', 'f1000000-0000-0000-0000-000000000000');
select throws_ok(format($$ select create_invite('10000000-0000-0000-0000-000000000000', '%s') $$, pg_temp.member('Asha')),
  '23514', 'not_a_guest', 'a real member cannot be claimed');
select throws_ok($$ select join_group((select code from codes where name = 'claim')) $$, 'SK007', 'already_in_group', 'someone in the group cannot take over a guest');

select pg_temp.sign_in('e0000000-0000-0000-0000-000000000000');
select is((select guest_name from preview_invite((select code from codes where name = 'claim'))), 'Ravi', 'the preview says which guest it is for');
select lives_ok($$ select join_group((select code from codes where name = 'claim')) $$, 'a guest can be claimed');
select results_eq($$ select id, display_name from group_members where user_id = 'e0000000-0000-0000-0000-000000000000' $$,
  $$ values ('f1000000-0000-0000-0000-000000000000'::uuid, 'Esha') $$, 'the guest''s row now belongs to the user');
select is((select amount from expense_splits s join group_members m on m.id = s.member_id where m.user_id = 'e0000000-0000-0000-0000-000000000000'),
  5000::bigint, 'the history came along');
select pg_temp.sign_in('d0000000-0000-0000-0000-000000000000');
select throws_ok($$ select join_group((select code from codes where name = 'claim')) $$, 'SK006', 'invite_not_valid', 'a guest can be claimed only once');

-- Leaving and removing ------------------------------------------------------
select pg_temp.sign_in('b0000000-0000-0000-0000-000000000000');
select throws_ok(format('select remove_member(%L)', pg_temp.member('Bala')), 'SK004', 'balance_not_zero', 'someone who is owed money cannot leave');
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
select throws_ok(format('select remove_member(%L)', pg_temp.member('Esha')), 'SK004', 'balance_not_zero', 'someone who owes money cannot be removed');

select pg_temp.as_admin();
-- Everything in this test happens at the same instant, so say who came first.
update group_members set created_at = created_at - interval '1 hour' where id = 'f1000000-0000-0000-0000-000000000000';
insert into settlements (id, group_id, currency, from_member_id, to_member_id, amount, method, settled_on, created_by_member_id)
values (gen_random_uuid(), '10000000-0000-0000-0000-000000000000', 'INR', pg_temp.member('Esha'), pg_temp.member('Bala'), 5000, 'cash', '2026-12-02', pg_temp.member('Esha'));
select results_eq($$ select distinct balance from private.group_balances('10000000-0000-0000-0000-000000000000') $$, $$ values (0::bigint) $$,
  'a settlement brings the balances to zero');

select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
insert into codes select 'third', code from create_invite('10000000-0000-0000-0000-000000000000');
select pg_temp.sign_in('d0000000-0000-0000-0000-000000000000');
select lives_ok($$ select join_group((select code from codes where name = 'third')) $$, 'Dev joins');
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
select lives_ok(format('select remove_member(%L)', pg_temp.member('Dev')), 'the owner can remove a settled member');
select pg_temp.sign_in('d0000000-0000-0000-0000-000000000000');
select is((select count(*)::int from groups), 0, 'the removed person sees nothing');
select throws_ok($$ select join_group((select code from codes where name = 'third')) $$, 'SK006', 'invite_not_valid', 'and cannot come back with the old link');
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
insert into codes select 'fourth', code from create_invite('10000000-0000-0000-0000-000000000000');
select pg_temp.sign_in('d0000000-0000-0000-0000-000000000000');
select lives_ok($$ select join_group((select code from codes where name = 'fourth')) $$, 'a new invite lets them back in');
select is((select count(*)::int from group_members where user_id = 'd0000000-0000-0000-0000-000000000000' and left_at is null), 1, 'as the same member as before');

select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
select lives_ok(format('select remove_member(%L)', pg_temp.member('Asha')), 'the owner can leave');
select pg_temp.sign_in('b0000000-0000-0000-0000-000000000000');
-- Esha's row is older: it is the guest's.
select is((select display_name from group_members where role = 'owner'), 'Esha', 'the longest-standing member with an account becomes the owner');

-- Settings and archiving ----------------------------------------------------
select pg_temp.sign_in('e0000000-0000-0000-0000-000000000000');
select throws_ok($$ select update_group('10000000-0000-0000-0000-000000000000', p_currency => 'USD') $$, 'SK008', 'currency_locked', 'currency cannot change after an expense');
select lives_ok($$ select update_group('10000000-0000-0000-0000-000000000000', p_name => 'Goa 2026', p_archived => true) $$, 'the owner can rename and archive');
select is((select summary from activity_log order by id desc limit 1), '{"name": "Goa 2026", "archived": true}'::jsonb, 'the log says what changed, and only that');
select throws_ok($$ select add_guest(gen_random_uuid(), '10000000-0000-0000-0000-000000000000', 'x') $$, 'SK002', 'group_archived', 'an archived group is read-only');
select throws_ok($$ select update_group('10000000-0000-0000-0000-000000000000', p_name => 'x') $$, 'SK002', 'group_archived', 'an archived group cannot be renamed');
select throws_ok($$ select create_invite('10000000-0000-0000-0000-000000000000') $$, 'SK002', 'group_archived', 'an archived group cannot invite');
select throws_ok($$ select delete_expense('e1000000-0000-0000-0000-000000000000', 1) $$, 'SK002', 'group_archived', 'expenses in an archived group cannot be deleted');
select pg_temp.sign_in('a0000000-0000-0000-0000-000000000000');
select throws_ok($$ select join_group((select code from codes where name = 'fourth')) $$, 'SK002', 'group_archived', 'an archived group cannot be joined');
select pg_temp.sign_in('e0000000-0000-0000-0000-000000000000');
select lives_ok($$ select update_group('10000000-0000-0000-0000-000000000000', p_archived => false) $$, 'the owner can bring the group back');

-- The last person with an account ---------------------------------------------
select pg_temp.sign_in('c0000000-0000-0000-0000-000000000000');
select create_group('20000000-0000-0000-0000-000000000000', 'Flat', 'home', 'INR');
select add_guest(gen_random_uuid(), '20000000-0000-0000-0000-000000000000', 'Guest');
select remove_member(pg_temp.member('Chitra', '20000000-0000-0000-0000-000000000000'));
select pg_temp.as_admin();
select is((select count(*)::int from groups where id = '20000000-0000-0000-0000-000000000000'), 0, 'a group with only guests left is deleted');

select * from finish();
rollback;
