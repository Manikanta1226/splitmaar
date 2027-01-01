-- Groups, invites, guests, shared expenses and comments.
-- Clients cannot write these tables. Every function here checks who is calling, and
-- locks the group first, so two changes at once cannot break a balance.
--
-- Error codes the app explains to the user:
--   SK001 changed by someone else   SK005 would change the balance of someone who left
--   SK002 group is archived         SK006 invite is not valid
--   SK003 only the owner may        SK007 already in the group, so cannot claim a guest
--   SK004 balance is not zero       SK008 currency is locked
--                                   SK009 expense was deleted

-- Lists show the newest entry first within a day.
drop index public.expenses_by_group;
create index expenses_by_group on public.expenses (group_id, spent_on desc, created_at desc)
  where group_id is not null and deleted_at is null;

-- Stops a mistyped year, such as 0026, from hiding an expense.
alter table public.expenses add constraint sensible_date check (spent_on between '2000-01-01' and '2100-01-01');

-- Helpers --------------------------------------------------------------------
-- These live in the private schema and nobody can call them through the API.

create function private.my_member_id(p_group_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  select id into v_id from public.group_members
  where group_id = p_group_id and user_id = auth.uid() and left_at is null;
  if v_id is null then
    raise exception 'not_a_member' using errcode = 'insufficient_privilege';
  end if;
  return v_id;
end $$;

/* Waits for other changes to this group to finish, then returns the caller's member id. */
create function private.lock_group(p_group_id uuid, p_even_if_archived boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_archived_at timestamptz;
  v_me uuid;
begin
  select archived_at into v_archived_at from public.groups where id = p_group_id for no key update;
  v_me := private.my_member_id(p_group_id);
  if v_archived_at is not null and not p_even_if_archived then
    raise exception 'group_archived' using errcode = 'SK002';
  end if;
  return v_me;
end $$;

create function private.require_owner(p_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.group_members where id = p_member_id and role = 'owner') then
    raise exception 'owner_only' using errcode = 'SK003';
  end if;
end $$;

create function private.log_activity(
  p_group_id uuid, p_actor uuid, p_action public.activity_action, p_entity_id uuid, p_summary jsonb default '{}'
) returns void
language sql security definer set search_path = '' as $$
  insert into public.activity_log (group_id, actor_member_id, action, entity_id, summary)
  values (p_group_id, p_actor, p_action, p_entity_id, p_summary)
$$;

/* Paid - owed + settlements sent - settlements received, for every member past and present. */
create function private.group_balances(p_group_id uuid) returns table (member_id uuid, balance bigint)
language sql stable security definer set search_path = '' as $$
  select m.id, coalesce(sum(t.amount), 0)::bigint
  from public.group_members m
  left join (
    select p.member_id, p.amount from public.expense_payers p
      join public.expenses e on e.id = p.expense_id where p.group_id = p_group_id and e.deleted_at is null
    union all
    select s.member_id, -s.amount from public.expense_splits s
      join public.expenses e on e.id = s.expense_id where s.group_id = p_group_id and e.deleted_at is null
    union all
    select from_member_id, amount from public.settlements where group_id = p_group_id and deleted_at is null
    union all
    select to_member_id, -amount from public.settlements where group_id = p_group_id and deleted_at is null
  ) t on t.member_id = m.id
  where m.group_id = p_group_id
  group by m.id
$$;

/* People who left were settled up. No later change may put them back in debt or credit. */
create function private.check_former_members(p_group_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from private.group_balances(p_group_id) b
    join public.group_members m on m.id = b.member_id
    where m.left_at is not null and b.balance <> 0
  ) then
    raise exception 'former_member_balance' using errcode = 'SK005';
  end if;
end $$;

-- Groups ---------------------------------------------------------------------

create function public.create_group(
  p_id uuid, p_name text, p_type public.group_type, p_currency public.currency_code
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_me uuid;
begin
  select display_name into v_name from public.profiles where id = auth.uid();
  if v_name is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  insert into public.groups (id, name, type, currency) values (p_id, btrim(p_name), p_type, p_currency)
  on conflict (id) do nothing;
  if not found then
    -- Either the caller is trying again after a lost reply, or this is not their group.
    perform private.my_member_id(p_id);
    return;
  end if;

  insert into public.group_members (group_id, user_id, display_name, role)
  values (p_id, auth.uid(), v_name, 'owner') returning id into v_me;
  perform private.log_activity(p_id, v_me, 'group_created', p_id);
end $$;

/* Owner only. A setting that is left out stays as it is. */
create function public.update_group(
  p_group_id uuid,
  p_name text default null,
  p_type public.group_type default null,
  p_currency public.currency_code default null,
  p_simplify_debts boolean default null,
  p_archived boolean default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group(p_group_id, true);
  v_old public.groups;
  v_new public.groups;
  v_changes jsonb;
begin
  perform private.require_owner(v_me);
  select * into v_old from public.groups where id = p_group_id;
  -- An archived group can only be brought back.
  if v_old.archived_at is not null and p_archived is distinct from false then
    raise exception 'group_archived' using errcode = 'SK002';
  end if;
  if p_currency <> v_old.currency and (
    exists (select 1 from public.expenses where group_id = p_group_id)
    or exists (select 1 from public.settlements where group_id = p_group_id)
  ) then
    raise exception 'currency_locked' using errcode = 'SK008';
  end if;

  update public.groups set
    name = coalesce(btrim(p_name), name),
    type = coalesce(p_type, type),
    currency = coalesce(p_currency, currency),
    simplify_debts = coalesce(p_simplify_debts, simplify_debts),
    archived_at = case when p_archived is null then archived_at when p_archived then coalesce(archived_at, now()) end
  where id = p_group_id returning * into v_new;

  select jsonb_object_agg(n.key, n.value) into v_changes
  from jsonb_each(jsonb_build_object('name', v_new.name, 'type', v_new.type, 'currency', v_new.currency,
    'simplify_debts', v_new.simplify_debts, 'archived', v_new.archived_at is not null)) n
  where n.value is distinct from jsonb_build_object('name', v_old.name, 'type', v_old.type, 'currency', v_old.currency,
    'simplify_debts', v_old.simplify_debts, 'archived', v_old.archived_at is not null) -> n.key;
  if v_changes is not null then
    perform private.log_activity(p_group_id, v_me, 'group_updated', p_group_id, v_changes);
  end if;
end $$;

create function public.add_guest(p_id uuid, p_group_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group(p_group_id);
begin
  -- A retry finds its own row and changes nothing.
  if exists (select 1 from public.group_members where id = p_id and group_id = p_group_id) then
    return;
  end if;
  insert into public.group_members (id, group_id, display_name) values (p_id, p_group_id, btrim(p_name));
  perform private.log_activity(p_group_id, v_me, 'guest_added', p_id);
end $$;

/* Leaves the group, or lets the owner remove someone else. */
create function public.remove_member(p_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_group_id uuid := (select group_id from public.group_members where id = p_member_id);
  -- Allowed in an archived group too: with a zero balance it changes no money.
  v_me uuid := private.lock_group(v_group_id, true);
  v_target public.group_members;
  v_next_owner uuid;
begin
  if p_member_id <> v_me then
    perform private.require_owner(v_me);
  end if;
  select * into v_target from public.group_members where id = p_member_id;
  if v_target.left_at is not null then
    return;
  end if;
  if (select balance from private.group_balances(v_group_id) where member_id = p_member_id) <> 0 then
    raise exception 'balance_not_zero' using errcode = 'SK004';
  end if;

  update public.group_members set left_at = now(), role = 'member' where id = p_member_id;

  if v_target.role = 'owner' then
    -- The longest-standing member with an account becomes the owner.
    select id into v_next_owner from public.group_members
    where group_id = v_group_id and user_id is not null and left_at is null
    order by created_at, id limit 1;
    if v_next_owner is null then
      -- Only guests are left, and nobody could open the group again.
      delete from public.groups where id = v_group_id;
      return;
    end if;
    update public.group_members set role = 'owner' where id = v_next_owner;
  end if;

  if p_member_id <> v_me then
    -- The removed person may still have an invite link.
    update public.group_invites set revoked_at = now() where group_id = v_group_id and revoked_at is null;
  end if;
  perform private.log_activity(v_group_id, v_me,
    case when p_member_id = v_me then 'member_left'::public.activity_action else 'member_removed' end, p_member_id);
end $$;

-- Invites --------------------------------------------------------------------

/* Ten characters from 32 that are hard to confuse: no I, O, 0 or 1. About 10^15 codes. */
create function private.new_invite_code() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(r.bytes, i) % 32 + 1, 1), '')
  from (select extensions.gen_random_bytes(10) as bytes) r, generate_series(0, 9) i
$$;

/*
 * Any member can invite. With p_claim_member_id, whoever joins takes over that guest.
 * Asking again returns the caller's own invite while it still has a day left.
 */
create function public.create_invite(p_group_id uuid, p_claim_member_id uuid default null)
returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group(p_group_id);
begin
  if p_claim_member_id is not null and not exists (
    select 1 from public.group_members m
    where m.id = p_claim_member_id and m.group_id = p_group_id and m.user_id is null and m.left_at is null
  ) then
    raise exception 'not_a_guest' using errcode = 'check_violation';
  end if;

  return query
    select i.code, i.expires_at from public.group_invites i
    where i.group_id = p_group_id and i.created_by_member_id = v_me
      and i.claim_member_id is not distinct from p_claim_member_id
      and i.revoked_at is null and i.expires_at > now() + interval '1 day'
    order by i.expires_at desc limit 1;
  if not found then
    return query
      insert into public.group_invites as i (group_id, code, claim_member_id, created_by_member_id)
      values (p_group_id, private.new_invite_code(), p_claim_member_id, v_me)
      returning i.code, i.expires_at;
  end if;
end $$;

/* Any member can stop all open links, because any member may be the one who sees a leak. */
create function public.revoke_invites(p_group_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_group(p_group_id, true);
  update public.group_invites set revoked_at = now() where group_id = p_group_id and revoked_at is null;
end $$;

/* What someone sees before joining. A wrong, expired and revoked code all look the same. */
create function public.preview_invite(p_code text)
returns table (group_id uuid, group_name text, group_type public.group_type, member_count integer, guest_name text, is_member boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  return query
    select g.id, g.name, g.type,
      (select count(*)::integer from public.group_members m where m.group_id = g.id and m.left_at is null),
      (select m.display_name from public.group_members m where m.id = i.claim_member_id),
      exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = auth.uid() and m.left_at is null)
    from public.group_invites i join public.groups g on g.id = i.group_id
    where i.code = upper(btrim(p_code)) and i.revoked_at is null and i.expires_at > now();
  if not found then
    raise exception 'invite_not_valid' using errcode = 'SK006';
  end if;
end $$;

/* Returns the id of the group. */
create function public.join_group(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_group public.groups;
  v_invite public.group_invites;
  v_mine public.group_members;
begin
  select display_name into v_name from public.profiles where id = auth.uid();
  if v_name is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  select g.* into v_group from public.groups g
  where g.id = (select i.group_id from public.group_invites i where i.code = upper(btrim(p_code)))
  for no key update;
  -- Read after the lock, so an invite that was just revoked or used does not count.
  select * into v_invite from public.group_invites
  where code = upper(btrim(p_code)) and revoked_at is null and expires_at > now();
  if not found then
    raise exception 'invite_not_valid' using errcode = 'SK006';
  end if;

  select * into v_mine from public.group_members where group_id = v_group.id and user_id = auth.uid();
  if v_mine.left_at is null and v_mine.id is not null and v_invite.claim_member_id is null then
    return v_group.id;
  end if;
  if v_group.archived_at is not null then
    raise exception 'group_archived' using errcode = 'SK002';
  end if;

  if v_invite.claim_member_id is not null then
    if v_mine.id is not null then
      raise exception 'already_in_group' using errcode = 'SK007';
    end if;
    -- The guest's row becomes theirs, with all of its history.
    update public.group_members set user_id = auth.uid(), display_name = v_name
    where id = v_invite.claim_member_id and user_id is null and left_at is null
    returning * into v_mine;
    if not found then
      raise exception 'invite_not_valid' using errcode = 'SK006';
    end if;
    update public.group_invites set revoked_at = now()
    where claim_member_id = v_mine.id and revoked_at is null;
    perform private.log_activity(v_group.id, v_mine.id, 'guest_claimed', v_mine.id);
    return v_group.id;
  end if;

  if v_mine.id is not null then
    update public.group_members set left_at = null, display_name = v_name where id = v_mine.id;
  else
    insert into public.group_members (group_id, user_id, display_name)
    values (v_group.id, auth.uid(), v_name) returning * into v_mine;
  end if;
  perform private.log_activity(v_group.id, v_mine.id, 'member_joined', v_mine.id);
  return v_group.id;
end $$;

-- Shared expenses ------------------------------------------------------------

/* Everything the user can edit, in a form that can be compared before and after. */
create function private.expense_content(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'description', e.description, 'amount', e.amount, 'spent_on', e.spent_on, 'category', e.category_id,
    'method', e.split_method, 'receipt', e.receipt_path,
    'payers', (select jsonb_object_agg(p.member_id, p.amount) from public.expense_payers p where p.expense_id = e.id),
    'splits', (select jsonb_object_agg(s.member_id, jsonb_build_array(s.amount, s.input_value))
               from public.expense_splits s where s.expense_id = e.id),
    'items', (select jsonb_agg(jsonb_build_array(i.name, i.amount, i.member_ids) order by i.position)
              from public.expense_items i where i.expense_id = e.id))
  from public.expenses e where e.id = p_id
$$;

/*
 * Adds an expense, or replaces it when p_version is the version that was opened.
 * Returns the new version. Saving the same content again changes nothing, so the app
 * can safely retry after a lost reply.
 *
 *   p_payers  [{"member_id", "amount"}]
 *   p_splits  [{"member_id", "amount", "input_value"}]
 *   p_items   [{"name", "amount", "member_ids": []}], for itemised bills
 */
create function public.save_group_expense(
  p_id uuid,
  p_group_id uuid,
  p_description text,
  p_amount bigint,
  p_spent_on date,
  p_category_id uuid,
  p_split_method public.split_method,
  p_payers jsonb,
  p_splits jsonb,
  p_items jsonb default '[]',
  p_receipt_path text default null,
  p_version integer default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group(p_group_id);
  v_old public.expenses;
  v_before jsonb;
  v_after jsonb;
  v_items jsonb := case when p_split_method = 'itemised' then p_items else '[]' end;
  v_changed jsonb;
  v_version integer := 1;
begin
  select * into v_old from public.expenses where id = p_id;
  if v_old.id is not null and v_old.group_id is distinct from p_group_id then
    raise exception 'not_in_this_group' using errcode = 'insufficient_privilege';
  end if;
  if v_old.deleted_at is not null or (v_old.id is null and p_version is not null) then
    raise exception 'expense_deleted' using errcode = 'SK009';
  end if;

  if not exists (select 1 from public.categories where id = p_category_id and owner_id is null) then
    raise exception 'category_not_shared' using errcode = 'check_violation';
  end if;
  if p_receipt_path !~ format('^%s/%s/[A-Za-z0-9-]+\.(webp|jpg)$', p_group_id, p_id) then
    raise exception 'receipt_path_invalid' using errcode = 'check_violation';
  end if;
  if (select sum(x.amount) from jsonb_to_recordset(p_payers) as x (amount bigint)) is distinct from p_amount
     or (select sum(x.amount) from jsonb_to_recordset(p_splits) as x (amount bigint)) is distinct from p_amount then
    raise exception 'expense_totals_mismatch' using errcode = 'check_violation';
  end if;
  -- Someone who left can stay on an old expense, but cannot be added to one.
  if exists (
    select 1 from (
      select x.member_id from jsonb_to_recordset(p_payers) as x (member_id uuid)
      union select x.member_id from jsonb_to_recordset(p_splits) as x (member_id uuid)
    ) used
    where not exists (
      select 1 from public.group_members m
      where m.id = used.member_id and m.group_id = p_group_id
        and (m.left_at is null
          or exists (select 1 from public.expense_payers p where p.expense_id = p_id and p.member_id = m.id)
          or exists (select 1 from public.expense_splits s where s.expense_id = p_id and s.member_id = m.id)))
  ) then
    raise exception 'member_not_in_group' using errcode = 'check_violation';
  end if;
  if p_split_method = 'itemised' and (
    coalesce((select sum(x.amount) from jsonb_to_recordset(v_items) as x (amount bigint)), 0) not between 1 and p_amount
    or exists (
      select 1 from jsonb_to_recordset(v_items) as x (member_ids uuid[]), unnest(x.member_ids) as item_member
      where item_member is null
        or item_member not in (select s.member_id from jsonb_to_recordset(p_splits) as s (member_id uuid)))
  ) then
    raise exception 'items_invalid' using errcode = 'check_violation';
  end if;

  if v_old.id is null then
    insert into public.expenses (id, group_id, created_by_member_id, description, amount, currency, spent_on,
      category_id, split_method, receipt_path)
    values (p_id, p_group_id, v_me, btrim(p_description), p_amount, (select currency from public.groups where id = p_group_id),
      p_spent_on, p_category_id, p_split_method, p_receipt_path);
  else
    v_before := private.expense_content(p_id);
    update public.expenses set description = btrim(p_description), amount = p_amount, spent_on = p_spent_on,
      category_id = p_category_id, split_method = p_split_method, receipt_path = p_receipt_path
    where id = p_id;
    delete from public.expense_payers where expense_id = p_id;
    delete from public.expense_splits where expense_id = p_id;
    delete from public.expense_items where expense_id = p_id;
  end if;

  insert into public.expense_payers (expense_id, group_id, member_id, amount)
  select p_id, p_group_id, x.member_id, x.amount from jsonb_to_recordset(p_payers) as x (member_id uuid, amount bigint);
  insert into public.expense_splits (expense_id, group_id, member_id, amount, input_value)
  select p_id, p_group_id, x.member_id, x.amount, x.input_value
  from jsonb_to_recordset(p_splits) as x (member_id uuid, amount bigint, input_value bigint);
  insert into public.expense_items (expense_id, group_id, name, amount, member_ids, position)
  select p_id, p_group_id, btrim(x.item ->> 'name'), (x.item ->> 'amount')::bigint,
    array(select distinct m.id::uuid from jsonb_array_elements_text(x.item -> 'member_ids') as m (id) order by 1), x.position
  from jsonb_array_elements(v_items) with ordinality as x (item, position);

  if v_old.id is null then
    perform private.log_activity(p_group_id, v_me, 'expense_added', p_id,
      jsonb_build_object('description', left(btrim(p_description), 100), 'amount', p_amount));
  else
    v_after := private.expense_content(p_id);
    if v_after = v_before then
      return v_old.version;
    end if;
    -- Without a version, this is the first save being retried after the user changed something.
    if v_old.version is distinct from coalesce(p_version, case when v_old.created_by_member_id = v_me then 1 end) then
      raise exception 'expense_changed' using errcode = 'SK001';
    end if;
    update public.expenses set version = version + 1 where id = p_id returning version into v_version;

    select jsonb_agg(n.key order by n.key) into v_changed
    from jsonb_each(v_after) n where n.value is distinct from v_before -> n.key;
    perform private.log_activity(p_group_id, v_me, 'expense_edited', p_id, jsonb_build_object(
      'description', left(btrim(p_description), 100), 'amount', p_amount, 'changed', v_changed,
      'old_description', left(v_old.description, 100), 'old_amount', v_old.amount));
  end if;

  perform private.check_former_members(p_group_id);
  return v_version;
end $$;

/* Hides the expense and takes it out of the balances. */
create function public.delete_expense(p_id uuid, p_version integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group((select group_id from public.expenses where id = p_id));
  v_old public.expenses;
begin
  select * into v_old from public.expenses where id = p_id;
  if v_old.deleted_at is not null then
    return;
  end if;
  if v_old.version is distinct from p_version then
    raise exception 'expense_changed' using errcode = 'SK001';
  end if;
  update public.expenses set deleted_at = now(), version = version + 1 where id = p_id;
  perform private.log_activity(v_old.group_id, v_me, 'expense_deleted', p_id,
    jsonb_build_object('description', left(v_old.description, 100), 'amount', v_old.amount));
  perform private.check_former_members(v_old.group_id);
end $$;

-- Comments -------------------------------------------------------------------

create function public.add_comment(p_id uuid, p_expense_id uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_expense public.expenses;
  v_me uuid;
begin
  select * into v_expense from public.expenses where id = p_expense_id;
  v_me := private.lock_group(v_expense.group_id);
  if v_expense.deleted_at is not null then
    raise exception 'expense_deleted' using errcode = 'SK009';
  end if;
  insert into public.comments (id, expense_id, group_id, member_id, body)
  values (p_id, p_expense_id, v_expense.group_id, v_me, btrim(p_body))
  on conflict (id) do nothing;
  if found then
    -- The text stays out of the log, so that deleting a comment really removes it.
    perform private.log_activity(v_expense.group_id, v_me, 'comment_added', p_expense_id,
      jsonb_build_object('description', left(v_expense.description, 100)));
  end if;
end $$;

/* People delete only their own comments. */
create function public.delete_comment(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group((select group_id from public.comments where id = p_id));
begin
  update public.comments set deleted_at = now(), body = 'Deleted' where id = p_id and member_id = v_me and deleted_at is null;
  if not found and not exists (select 1 from public.comments where id = p_id and member_id = v_me) then
    raise exception 'not_your_comment' using errcode = 'insufficient_privilege';
  end if;
end $$;

-- Who may call them ----------------------------------------------------------

revoke execute on function
  public.create_group(uuid, text, public.group_type, public.currency_code),
  public.update_group(uuid, text, public.group_type, public.currency_code, boolean, boolean),
  public.add_guest(uuid, uuid, text),
  public.remove_member(uuid),
  public.create_invite(uuid, uuid),
  public.revoke_invites(uuid),
  public.preview_invite(text),
  public.join_group(text),
  public.save_group_expense(uuid, uuid, text, bigint, date, uuid, public.split_method, jsonb, jsonb, jsonb, text, integer),
  public.delete_expense(uuid, integer),
  public.add_comment(uuid, uuid, text),
  public.delete_comment(uuid)
from public, anon;

grant execute on function
  public.create_group(uuid, text, public.group_type, public.currency_code),
  public.update_group(uuid, text, public.group_type, public.currency_code, boolean, boolean),
  public.add_guest(uuid, uuid, text),
  public.remove_member(uuid),
  public.create_invite(uuid, uuid),
  public.revoke_invites(uuid),
  public.preview_invite(text),
  public.join_group(text),
  public.save_group_expense(uuid, uuid, text, bigint, date, uuid, public.split_method, jsonb, jsonb, jsonb, text, integer),
  public.delete_expense(uuid, integer),
  public.add_comment(uuid, uuid, text),
  public.delete_comment(uuid)
to authenticated;
