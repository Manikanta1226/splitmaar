-- Personal expenses, recurring expenses, and one user's own spending.
-- "Spending" is personal expenses plus the user's own share of group expenses.
-- Payments between friends are not spending, so settlements never count.

-- Lists show the newest entry first within a day, and pages continue from there.
drop index public.expenses_by_owner;
create index expenses_by_owner on public.expenses (owner_id, spent_on desc, created_at desc)
  where owner_id is not null and deleted_at is null;

-- Spending also counts groups that someone has left, so this one covers every membership.
drop index public.group_members_active_user;
create index group_members_by_user on public.group_members (user_id);

alter table public.recurring_expenses add constraint sensible_dates check (start_on >= '2000-01-01' and end_on <= '2100-01-01');

-- Personal expenses ----------------------------------------------------------

/*
 * Adds a personal expense, or changes it when p_version is the version that was opened.
 * Returns the new version. Saving the same content again changes nothing, so the app
 * can safely retry after a lost reply.
 */
create function public.save_personal_expense(
  p_id uuid,
  p_amount bigint,
  p_currency public.currency_code,
  p_spent_on date,
  p_category_id uuid,
  p_description text default '',
  p_payment_method public.payment_method default null,
  p_version integer default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.expenses;
  v_version integer;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  -- An archived category can stay on an expense that already has it.
  if not exists (
    select 1 from public.categories c
    where c.id = p_category_id and (c.owner_id is null or c.owner_id = auth.uid())
      and (c.archived_at is null or exists (select 1 from public.expenses e where e.id = p_id and e.category_id = c.id))
  ) then
    raise exception 'category_not_yours' using errcode = 'check_violation';
  end if;

  if p_version is null then
    insert into public.expenses (id, owner_id, description, amount, currency, spent_on, category_id, payment_method)
    values (p_id, auth.uid(), btrim(p_description), p_amount, p_currency, p_spent_on, p_category_id, p_payment_method)
    on conflict (id) do nothing;
    if found then
      return 1;
    end if;
  end if;

  select * into v_old from public.expenses where id = p_id for update;
  if v_old.id is not null and v_old.owner_id is distinct from auth.uid() then
    raise exception 'not_your_expense' using errcode = 'insufficient_privilege';
  end if;
  if v_old.id is null or v_old.deleted_at is not null then
    raise exception 'expense_deleted' using errcode = 'SK009';
  end if;
  if (v_old.description, v_old.amount, v_old.currency, v_old.spent_on, v_old.category_id, v_old.payment_method)
     is not distinct from (btrim(p_description), p_amount, p_currency, p_spent_on, p_category_id, p_payment_method) then
    return v_old.version;
  end if;
  -- Without a version, this is the first save being retried after the user changed something.
  if v_old.version <> coalesce(p_version, 1) then
    raise exception 'expense_changed' using errcode = 'SK001';
  end if;

  update public.expenses set description = btrim(p_description), amount = p_amount, currency = p_currency, spent_on = p_spent_on,
    category_id = p_category_id, payment_method = p_payment_method, version = version + 1
  where id = p_id returning version into v_version;
  return v_version;
end $$;

/* Hides an expense: a personal one of the caller, or one in a group of the caller. */
create or replace function public.delete_expense(p_id uuid, p_version integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid;
  v_old public.expenses;
begin
  select * into v_old from public.expenses where id = p_id;
  if v_old.owner_id is distinct from auth.uid() or v_old.owner_id is null then
    -- Someone else's personal expense has no group, and gets the same answer as an unknown one.
    v_me := private.lock_group(v_old.group_id);
  end if;
  -- Read again after waiting for other changes.
  select * into v_old from public.expenses where id = p_id for update;
  if v_old.deleted_at is not null then
    return;
  end if;
  if v_old.version is distinct from p_version then
    raise exception 'expense_changed' using errcode = 'SK001';
  end if;
  update public.expenses set deleted_at = now(), version = version + 1 where id = p_id;
  if v_old.group_id is not null then
    perform private.log_activity(v_old.group_id, v_me, 'expense_deleted', p_id,
      jsonb_build_object('description', left(v_old.description, 100), 'amount', v_old.amount));
    perform private.check_former_members(v_old.group_id);
  end if;
end $$;

-- Recurring expenses ---------------------------------------------------------

/* The first is number 0. Counted from the start each time, so 31 January is followed by 28 February and 31 March. */
create function private.occurrence(p_start date, p_frequency public.recurrence, p_number integer) returns date
language sql immutable set search_path = '' as $$
  select (p_start + p_number * case p_frequency when 'weekly' then interval '7 days' else interval '1 month' end)::date
$$;

/*
 * Creates the caller's recurring expenses that are due by today, including dates that
 * were missed, and returns how many. The app calls it when it opens. A date is never
 * created twice, not even on two devices at once or after the user deleted it.
 * The caller says what "today" is, because the server does not know the time zone.
 */
create function public.generate_recurring(p_today date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_rule public.recurring_expenses;
  v_on date;
  v_number integer;
  v_created integer := 0;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_today is null or p_today not between current_date - 1 and current_date + 1 then
    raise exception 'today_invalid' using errcode = 'check_violation';
  end if;

  for v_rule in
    select * from public.recurring_expenses
    where user_id = auth.uid() and active and next_on <= least(p_today, coalesce(end_on, p_today))
    for update
  loop
    v_number := 0;
    loop
      v_on := private.occurrence(v_rule.start_on, v_rule.frequency, v_number);
      exit when v_on > least(p_today, coalesce(v_rule.end_on, p_today));
      if v_on >= v_rule.next_on then
        insert into public.expenses (id, owner_id, description, amount, currency, spent_on, category_id, payment_method,
          recurring_id, recurring_on, created_at)
        values (gen_random_uuid(), v_rule.user_id, v_rule.description, v_rule.amount, v_rule.currency, v_on, v_rule.category_id,
          v_rule.payment_method, v_rule.id, v_on, clock_timestamp()) -- Pages of a list need times that differ.
        on conflict (recurring_id, recurring_on) do nothing;
        if found then
          v_created := v_created + 1;
        end if;
      end if;
      v_number := v_number + 1;
    end loop;
    update public.recurring_expenses set next_on = v_on where id = v_rule.id;
  end loop;
  return v_created;
end $$;

-- Spending -------------------------------------------------------------------

/*
 * Every expense that cost the caller something. It includes shares in groups they have
 * left, because that money was still spent. Without that, leaving a group would lower
 * the totals of earlier months.
 */
create function private.my_spending(p_from date, p_to date) returns table (
  expense_id uuid, spent_on date, created_at timestamptz, category_id uuid, currency public.currency_code,
  my_share bigint, group_id uuid, has_left boolean
)
language sql stable security definer set search_path = '' as $$
  select e.id, e.spent_on, e.created_at, e.category_id, e.currency, e.amount, null::uuid, false
  from public.expenses e
  where e.owner_id = auth.uid() and e.deleted_at is null and e.spent_on between p_from and p_to
  union all
  select e.id, e.spent_on, e.created_at, e.category_id, e.currency, s.amount, e.group_id, m.left_at is not null
  from public.group_members m
  join public.expense_splits s on s.group_id = m.group_id and s.member_id = m.id and s.amount > 0
  join public.expenses e on e.id = s.expense_id
  where m.user_id = auth.uid() and e.deleted_at is null and e.spent_on between p_from and p_to
$$;

/* The caller's spending per month, currency and category. Currencies are never added together. */
create function public.monthly_spending(p_from date, p_to date)
returns table (month date, currency public.currency_code, category_id uuid, amount bigint)
language sql stable security definer set search_path = '' as $$
  select date_trunc('month', s.spent_on)::date, s.currency, s.category_id, sum(s.my_share)::bigint
  from private.my_spending(p_from, p_to) s
  group by 1, 2, 3 order by 1, 2, 3
$$;

/*
 * The same expenses one by one, for a CSV file. Someone who left a group keeps their own
 * date, category and share, but no longer reads what belongs to the group.
 */
create function public.export_spending(p_from date, p_to date) returns table (
  spent_on date, description text, category text, in_group boolean, group_name text,
  payment_method public.payment_method, currency public.currency_code, total bigint, my_share bigint
)
language sql stable security definer set search_path = '' as $$
  select s.spent_on, case when s.has_left then '' else e.description end, c.name, s.group_id is not null,
    case when s.has_left then null else g.name end, e.payment_method, s.currency,
    case when s.has_left then null else e.amount end, s.my_share
  from private.my_spending(p_from, p_to) s
  join public.expenses e on e.id = s.expense_id
  join public.categories c on c.id = s.category_id
  left join public.groups g on g.id = s.group_id
  order by s.spent_on, s.created_at, s.expense_id
$$;

-- Who may call them ----------------------------------------------------------

revoke execute on function
  public.save_personal_expense(uuid, bigint, public.currency_code, date, uuid, text, public.payment_method, integer),
  public.generate_recurring(date),
  public.monthly_spending(date, date),
  public.export_spending(date, date)
from public, anon;

grant execute on function
  public.save_personal_expense(uuid, bigint, public.currency_code, date, uuid, text, public.payment_method, integer),
  public.generate_recurring(date),
  public.monthly_spending(date, date),
  public.export_spending(date, date)
to authenticated;
