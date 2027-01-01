-- Balances, who owes whom, and recorded payments (settlements).
-- The app never moves money. A settlement is a note that somebody has paid somebody.
--
-- New error code:
--   SK010 this payment was already recorded with other details

-- Lists show the newest entry first within a day.
drop index public.settlements_by_group;
create index settlements_by_group on public.settlements (group_id, settled_on desc, created_at desc) where deleted_at is null;

alter table public.settlements add constraint sensible_date check (settled_on between '2000-01-01' and '2100-01-01');

-- Groups ---------------------------------------------------------------------

/*
 * Any member can switch "Simplify debts", because it only changes which payments are
 * suggested. Everything else is for the owner. A setting that is left out stays as it is.
 */
create or replace function public.update_group(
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
  if num_nonnulls(p_name, p_type, p_currency, p_archived) > 0 then
    perform private.require_owner(v_me);
  end if;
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

-- Reading --------------------------------------------------------------------

/* The caller's groups, each with the caller's own balance in it. */
create function public.my_groups() returns table (
  id uuid, name text, type public.group_type, currency public.currency_code, archived_at timestamptz, member_count integer, balance bigint
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, g.type, g.currency, g.archived_at,
    (select count(*)::integer from public.group_members m where m.group_id = g.id and m.left_at is null),
    (select b.balance from private.group_balances(g.id) b where b.member_id = mine.id)
  from public.group_members mine join public.groups g on g.id = mine.group_id
  where mine.user_id = auth.uid() and mine.left_at is null
  order by g.created_at desc, g.id
$$;

/* Every member past and present. Above zero: the group owes them. Below zero: they owe. */
create function public.group_balances(p_group_id uuid) returns table (member_id uuid, balance bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.my_member_id(p_group_id);
  return query select b.member_id, b.balance from private.group_balances(p_group_id) b;
end $$;

/*
 * Who owes whom, expense by expense, less what has been paid. Within an expense, the
 * people who owe and the people who are owed are lined up in member id order, and the
 * overlaps are the debts, so nothing is rounded. Same rule as src/domain/debts.ts.
 */
create function public.group_debts(p_group_id uuid) returns table (from_member_id uuid, to_member_id uuid, amount bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.my_member_id(p_group_id);
  return query
    with nets as (
      select t.expense_id, t.member_id, sum(t.amount) as net
      from (
        select p.expense_id, p.member_id, p.amount from public.expense_payers p where p.group_id = p_group_id
        union all
        select s.expense_id, s.member_id, -s.amount from public.expense_splits s where s.group_id = p_group_id
      ) t
      join public.expenses e on e.id = t.expense_id and e.deleted_at is null
      group by t.expense_id, t.member_id
      having sum(t.amount) <> 0
    ), lined_up as (
      select n.expense_id, n.member_id, n.net > 0 as is_owed, abs(n.net) as size,
        sum(abs(n.net)) over (partition by n.expense_id, n.net > 0 order by n.member_id) as upto
      from nets n
    ), debts as (
      select o.member_id as from_id, c.member_id as to_id, least(o.upto, c.upto) - greatest(o.upto - o.size, c.upto - c.size) as size
      from lined_up o join lined_up c on c.expense_id = o.expense_id and c.is_owed and not o.is_owed
        and o.upto - o.size < c.upto and c.upto - c.size < o.upto
      union all
      select s.from_member_id, s.to_member_id, -s.amount from public.settlements s
      where s.group_id = p_group_id and s.deleted_at is null
    ), pairs as (
      -- Above zero: the first owes the second.
      select least(d.from_id, d.to_id) as first_id, greatest(d.from_id, d.to_id) as second_id,
        sum(case when d.from_id < d.to_id then d.size else -d.size end) as size
      from debts d group by 1, 2
    )
    select case when p.size > 0 then p.first_id else p.second_id end,
      case when p.size > 0 then p.second_id else p.first_id end, abs(p.size)::bigint
    from pairs p where p.size <> 0
    order by 1, 2;
end $$;

-- Settlements ----------------------------------------------------------------

/*
 * Records that one member has paid another, in part or in full. Any member can record
 * it, because guests cannot, and the activity feed shows who did. Sending the same
 * payment again changes nothing, so the app can safely retry after a lost reply.
 */
create function public.record_settlement(
  p_id uuid,
  p_group_id uuid,
  p_from_member_id uuid,
  p_to_member_id uuid,
  p_amount bigint,
  p_method public.settlement_method,
  p_settled_on date,
  p_note text default ''
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group(p_group_id);
  v_old public.settlements;
begin
  select * into v_old from public.settlements where id = p_id;
  if v_old.id is not null then
    if v_old.group_id <> p_group_id then
      raise exception 'not_in_this_group' using errcode = 'insufficient_privilege';
    end if;
    if (v_old.from_member_id, v_old.to_member_id, v_old.amount, v_old.method, v_old.settled_on, v_old.note)
       is distinct from (p_from_member_id, p_to_member_id, p_amount, p_method, p_settled_on, btrim(p_note)) then
      raise exception 'settlement_differs' using errcode = 'SK010';
    end if;
    return;
  end if;

  if (select count(*) from public.group_members
      where group_id = p_group_id and left_at is null and id in (p_from_member_id, p_to_member_id)) <> 2 then
    raise exception 'member_not_in_group' using errcode = 'check_violation';
  end if;

  insert into public.settlements (id, group_id, currency, from_member_id, to_member_id, amount, method, settled_on, note, created_by_member_id)
  values (p_id, p_group_id, (select currency from public.groups where id = p_group_id), p_from_member_id, p_to_member_id,
    p_amount, p_method, p_settled_on, btrim(p_note), v_me);
  perform private.log_activity(p_group_id, v_me, 'settlement_added', p_id,
    jsonb_build_object('from', p_from_member_id, 'to', p_to_member_id, 'amount', p_amount, 'method', p_method));
end $$;

/* Hides the payment and brings the debt back. */
create function public.delete_settlement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group((select group_id from public.settlements where id = p_id));
  v_old public.settlements;
begin
  update public.settlements set deleted_at = now() where id = p_id and deleted_at is null returning * into v_old;
  if not found then
    return;
  end if;
  perform private.log_activity(v_old.group_id, v_me, 'settlement_deleted', p_id,
    jsonb_build_object('from', v_old.from_member_id, 'to', v_old.to_member_id, 'amount', v_old.amount, 'method', v_old.method));
  perform private.check_former_members(v_old.group_id);
end $$;

-- Who may call them ----------------------------------------------------------

revoke execute on function
  public.my_groups(),
  public.group_balances(uuid),
  public.group_debts(uuid),
  public.record_settlement(uuid, uuid, uuid, uuid, bigint, public.settlement_method, date, text),
  public.delete_settlement(uuid)
from public, anon;

grant execute on function
  public.my_groups(),
  public.group_balances(uuid),
  public.group_debts(uuid),
  public.record_settlement(uuid, uuid, uuid, uuid, bigint, public.settlement_method, date, text),
  public.delete_settlement(uuid)
to authenticated;
