-- Undo, bills that repeat, expenses in another currency, a budget and a usual split for a group,
-- reminders, one payment for several groups, importing, and numbers for the new screens.
--
-- New error codes:
--   SK011 already reminded today      SK012 owes nothing

-- Undo -----------------------------------------------------------------------

/* Brings back a deleted expense: a personal one of the caller, or one in a group of the caller. */
create function public.restore_expense(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid;
  v_old public.expenses;
begin
  select * into v_old from public.expenses where id = p_id;
  if v_old.owner_id is distinct from auth.uid() or v_old.owner_id is null then
    v_me := private.lock_group(v_old.group_id);
  end if;
  -- Read again after waiting for other changes.
  select * into v_old from public.expenses where id = p_id for update;
  if v_old.deleted_at is null then
    return;
  end if;
  update public.expenses set deleted_at = null, version = version + 1 where id = p_id;
  if v_old.group_id is not null then
    perform private.log_activity(v_old.group_id, v_me, 'expense_restored', p_id,
      jsonb_build_object('description', left(v_old.description, 100), 'amount', v_old.amount));
    perform private.check_former_members(v_old.group_id);
  end if;
end $$;

create function public.restore_settlement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group((select group_id from public.settlements where id = p_id));
  v_old public.settlements;
begin
  update public.settlements set deleted_at = null where id = p_id and deleted_at is not null returning * into v_old;
  if not found then
    return;
  end if;
  perform private.log_activity(v_old.group_id, v_me, 'settlement_restored', p_id,
    jsonb_build_object('from', v_old.from_member_id, 'to', v_old.to_member_id, 'amount', v_old.amount, 'method', v_old.method));
  perform private.check_former_members(v_old.group_id);
end $$;

-- Bills that repeat ----------------------------------------------------------
-- A rule holds only the rhythm. Each new expense is a copy of the latest one, so a rent that
-- goes up is changed in one place: the latest expense.

create table public.group_recurring (
  id uuid primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  frequency public.recurrence not null,
  start_on date not null check (start_on >= '2000-01-01'),
  next_on date not null,
  created_by_member_id uuid not null,
  created_at timestamptz not null default now(),
  unique (id, group_id),
  foreign key (group_id, created_by_member_id) references public.group_members (group_id, id) deferrable initially deferred,
  check (next_on > start_on)
);
create index group_recurring_by_group on public.group_recurring (group_id, next_on);

alter table public.group_recurring enable row level security;
grant select on public.group_recurring to authenticated;
create policy "members read" on public.group_recurring for select to authenticated
  using (group_id in (select private.my_group_ids()));

alter table public.expenses
  add column group_recurring_id uuid,
  -- What was really paid, when that was in another currency. In hundredths, like every amount.
  add column original_currency text check (original_currency ~ '^[A-Z]{3}$'),
  add column original_amount bigint check (original_amount between 1 and 100000000000),
  add column exchange_rate numeric(18, 8) check (exchange_rate > 0),
  add foreign key (group_recurring_id, group_id) references public.group_recurring (id, group_id) on delete set null (group_recurring_id),
  -- Deleted rows count too, so a deleted bill is not created again.
  add unique (group_recurring_id, recurring_on),
  -- The group's currency stays the only one that counts, and it is always original x rate.
  add constraint converted_amount check (
    num_nonnulls(original_currency, original_amount, exchange_rate) = 0
    or (num_nonnulls(original_currency, original_amount, exchange_rate) = 3 and amount = round(original_amount * exchange_rate))
  ),
  drop constraint personal_fields,
  add constraint personal_fields check (
    group_id is not null
    or (created_by_member_id is null and split_method is null and receipt_path is null and group_recurring_id is null and original_currency is null)
  ),
  drop constraint group_fields,
  add constraint group_fields check (
    group_id is null
    or (created_by_member_id is not null and split_method is not null and btrim(description) <> ''
        and payment_method is null and recurring_id is null)
  );

/* The first date of a rhythm after the given one. */
create function private.occurrence_after(p_start date, p_frequency public.recurrence, p_after date) returns date
language plpgsql immutable set search_path = '' as $$
declare
  v_number integer := 0;
begin
  while private.occurrence(p_start, p_frequency, v_number) <= p_after loop
    v_number := v_number + 1;
  end loop;
  return private.occurrence(p_start, p_frequency, v_number);
end $$;

create function private.check_today(p_today date) returns void
language plpgsql set search_path = '' as $$
begin
  if p_today is null or p_today not between current_date - 1 and current_date + 1 then
    raise exception 'today_invalid' using errcode = 'check_violation';
  end if;
end $$;

/*
 * Repeats an expense from its own date on. Dates up to today are not created afterwards,
 * so an old expense does not fill the group. A rhythm that it already had is replaced.
 */
create function public.repeat_expense(p_id uuid, p_expense_id uuid, p_frequency public.recurrence, p_today date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group((select group_id from public.expenses where id = p_expense_id));
  v_expense public.expenses;
begin
  perform private.check_today(p_today);
  select * into v_expense from public.expenses where id = p_expense_id;
  if v_expense.deleted_at is not null then
    raise exception 'expense_deleted' using errcode = 'SK009';
  end if;
  -- A retry after a lost reply.
  if v_expense.group_recurring_id = p_id then
    return;
  end if;
  delete from public.group_recurring where id = v_expense.group_recurring_id;
  insert into public.group_recurring (id, group_id, frequency, start_on, next_on, created_by_member_id)
  values (p_id, v_expense.group_id, p_frequency, v_expense.spent_on,
    private.occurrence_after(v_expense.spent_on, p_frequency, greatest(v_expense.spent_on, p_today)), v_me);
  update public.expenses set group_recurring_id = p_id, recurring_on = spent_on where id = p_expense_id;
  perform private.log_activity(v_expense.group_id, v_me, 'repeat_started', p_expense_id,
    jsonb_build_object('description', left(v_expense.description, 100), 'amount', v_expense.amount, 'frequency', p_frequency));
end $$;

/* Any expense of the series will do. What was created so far stays. */
create function public.stop_repeating(p_expense_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group((select group_id from public.expenses where id = p_expense_id));
  v_expense public.expenses;
begin
  select * into v_expense from public.expenses where id = p_expense_id;
  if v_expense.group_recurring_id is null then
    return;
  end if;
  delete from public.group_recurring where id = v_expense.group_recurring_id;
  perform private.log_activity(v_expense.group_id, v_me, 'repeat_stopped', p_expense_id,
    jsonb_build_object('description', left(v_expense.description, 100)));
end $$;

/* The expense that the next one is copied from: the latest that was not deleted. */
create function private.latest_of(p_rule_id uuid) returns public.expenses
language sql stable security definer set search_path = '' as $$
  select e.* from public.expenses e where e.group_recurring_id = p_rule_id
  order by (e.deleted_at is not null), e.recurring_on desc limit 1
$$;

/* True when someone on the expense has left the group. A copy would put them in debt again. */
create function private.has_former_member(p_expense_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members m
    where m.left_at is not null and m.id in (
      select p.member_id from public.expense_payers p where p.expense_id = p_expense_id
      union all select s.member_id from public.expense_splits s where s.expense_id = p_expense_id and s.amount > 0)
  )
$$;

/* Creates what is due in one group. A bill with someone who left waits until the group has decided. */
create function private.generate_group_recurring(p_group_id uuid, p_today date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_rule public.group_recurring;
  v_last public.expenses;
  v_on date;
  v_id uuid;
  v_created integer := 0;
begin
  perform private.lock_group(p_group_id);
  for v_rule in select * from public.group_recurring where group_id = p_group_id and next_on <= p_today order by id loop
    v_last := private.latest_of(v_rule.id);
    continue when private.has_former_member(v_last.id);
    v_on := v_rule.next_on;
    while v_on <= p_today loop
      v_id := gen_random_uuid();
      insert into public.expenses (id, group_id, created_by_member_id, description, amount, currency, spent_on, category_id, split_method,
        original_currency, original_amount, exchange_rate, group_recurring_id, recurring_on, created_at)
      values (v_id, p_group_id, v_rule.created_by_member_id, v_last.description, v_last.amount, v_last.currency, v_on, v_last.category_id,
        v_last.split_method, v_last.original_currency, v_last.original_amount, v_last.exchange_rate, v_rule.id, v_on, clock_timestamp());
      insert into public.expense_payers (expense_id, group_id, member_id, amount)
      select v_id, p_group_id, p.member_id, p.amount from public.expense_payers p where p.expense_id = v_last.id;
      insert into public.expense_splits (expense_id, group_id, member_id, amount, input_value)
      select v_id, p_group_id, s.member_id, s.amount, s.input_value from public.expense_splits s
      where s.expense_id = v_last.id and s.member_id in (select m.id from public.group_members m where m.left_at is null);
      insert into public.expense_items (expense_id, group_id, name, amount, member_ids, position)
      select v_id, p_group_id, i.name, i.amount, i.member_ids, i.position from public.expense_items i where i.expense_id = v_last.id;
      perform private.log_activity(p_group_id, v_rule.created_by_member_id, 'expense_added', v_id,
        jsonb_build_object('description', left(v_last.description, 100), 'amount', v_last.amount, 'repeats', true));
      v_created := v_created + 1;
      v_on := private.occurrence_after(v_rule.start_on, v_rule.frequency, v_on);
    end loop;
    update public.group_recurring set next_on = v_on where id = v_rule.id;
  end loop;
  return v_created;
end $$;

/*
 * Creates what is due by today: the caller's own recurring expenses and the repeating bills
 * of their groups, including dates that were missed. Returns how many. The app calls it when
 * it opens. A date is never created twice, not even on two devices at once or after it was
 * deleted. The caller says what "today" is, because the server does not know the time zone.
 */
create or replace function public.generate_recurring(p_today date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_rule public.recurring_expenses;
  v_on date;
  v_number integer;
  v_created integer := 0;
  v_group_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  perform private.check_today(p_today);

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

  -- Always in the same order, so that two members at once wait for each other instead of blocking each other.
  for v_group_id in
    select distinct r.group_id from public.group_recurring r join public.groups g on g.id = r.group_id
    where r.next_on <= p_today and g.archived_at is null and r.group_id in (select private.my_group_ids())
    order by r.group_id
  loop
    v_created := v_created + private.generate_group_recurring(v_group_id, p_today);
  end loop;
  return v_created;
end $$;

/* What repeats in one group, or in all open groups of the caller, the next one first. */
create function public.group_repeats(p_group_id uuid default null) returns table (
  id uuid, group_id uuid, group_name text, currency public.currency_code, frequency public.recurrence, next_on date,
  expense_id uuid, is_deleted boolean, description text, category_id uuid, amount bigint, my_share bigint, is_paused boolean
)
language sql stable security definer set search_path = '' as $$
  select r.id, g.id, g.name, g.currency, r.frequency, r.next_on, e.id, e.deleted_at is not null, e.description, e.category_id, e.amount,
    coalesce((select s.amount from public.expense_splits s join public.group_members m on m.id = s.member_id
      where s.expense_id = e.id and m.user_id = auth.uid()), 0),
    private.has_former_member(e.id)
  from public.group_recurring r
  join public.groups g on g.id = r.group_id and g.archived_at is null
  cross join lateral private.latest_of(r.id) e
  where r.group_id in (select private.my_group_ids()) and (p_group_id is null or r.group_id = p_group_id)
  order by r.next_on, r.id
$$;

/* An archived group is finished, so nothing in it repeats any more. */
create function private.stop_repeats() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.group_recurring where group_id = new.id;
  return null;
end $$;
create trigger stop_repeats after update of archived_at on public.groups
  for each row when (new.archived_at is not null) execute function private.stop_repeats();

-- Expenses in another currency -----------------------------------------------

create or replace function private.expense_content(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'description', e.description, 'amount', e.amount, 'spent_on', e.spent_on, 'category', e.category_id,
    'method', e.split_method, 'receipt', e.receipt_path,
    'original', case when e.original_currency is not null then jsonb_build_array(e.original_currency, e.original_amount, e.exchange_rate) end,
    'payers', (select jsonb_object_agg(p.member_id, p.amount) from public.expense_payers p where p.expense_id = e.id),
    'splits', (select jsonb_object_agg(s.member_id, jsonb_build_array(s.amount, s.input_value))
               from public.expense_splits s where s.expense_id = e.id),
    'items', (select jsonb_agg(jsonb_build_array(i.name, i.amount, i.member_ids) order by i.position)
              from public.expense_items i where i.expense_id = e.id))
  from public.expenses e where e.id = p_id
$$;

drop function public.save_group_expense(uuid, uuid, text, bigint, date, uuid, public.split_method, jsonb, jsonb, jsonb, text, integer);

/*
 * Adds an expense, or replaces it when p_version is the version that was opened.
 * Returns the new version. Saving the same content again changes nothing, so the app
 * can safely retry after a lost reply.
 *
 *   p_payers  [{"member_id", "amount"}]
 *   p_splits  [{"member_id", "amount", "input_value"}]
 *   p_items   [{"name", "amount", "member_ids": []}], for itemised bills
 *
 * With an original currency, p_amount must be the original amount x the rate, rounded.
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
  p_version integer default null,
  p_original_currency text default null,
  p_original_amount bigint default null,
  p_exchange_rate numeric default null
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
      category_id, split_method, receipt_path, original_currency, original_amount, exchange_rate)
    values (p_id, p_group_id, v_me, btrim(p_description), p_amount, (select currency from public.groups where id = p_group_id),
      p_spent_on, p_category_id, p_split_method, p_receipt_path, p_original_currency, p_original_amount, p_exchange_rate);
  else
    v_before := private.expense_content(p_id);
    update public.expenses set description = btrim(p_description), amount = p_amount, spent_on = p_spent_on,
      category_id = p_category_id, split_method = p_split_method, receipt_path = p_receipt_path,
      original_currency = p_original_currency, original_amount = p_original_amount, exchange_rate = p_exchange_rate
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

-- A budget and a usual split -------------------------------------------------

alter table public.groups
  add column budget bigint check (budget between 1 and 100000000000),
  add column budget_until date check (budget_until between '2000-01-01' and '2100-01-01'),
  -- {"method": "shares" or "percentage", "values": {member id: number}}. The app starts new expenses with it.
  add column usual_split jsonb,
  add constraint budget_dates check (budget is not null or budget_until is null);

/* Any member may, like adding an expense. No amount removes the budget. */
create function public.set_group_budget(p_group_id uuid, p_amount bigint default null, p_until date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group(p_group_id);
  v_until date := case when p_amount is not null then p_until end;
begin
  if (select (budget, budget_until) is not distinct from (p_amount, v_until) from public.groups where id = p_group_id) then
    return;
  end if;
  update public.groups set budget = p_amount, budget_until = v_until where id = p_group_id;
  perform private.log_activity(p_group_id, v_me, 'group_updated', p_group_id, jsonb_build_object('budget', p_amount));
end $$;

create function public.set_usual_split(p_group_id uuid, p_split jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group(p_group_id);
  v_split jsonb := nullif(p_split, 'null');
  v_total numeric;
begin
  if v_split is not null then
    if jsonb_typeof(v_split -> 'values') is distinct from 'object' or coalesce(v_split ->> 'method', '') not in ('shares', 'percentage')
       or exists (
         select 1 from jsonb_each(v_split -> 'values') v
         where jsonb_typeof(v.value) <> 'number' or v.value::numeric not between 0 and 10000 or v.value::numeric % 1 <> 0
           or not exists (select 1 from public.group_members m where m.id::text = v.key and m.group_id = p_group_id and m.left_at is null)
       ) then
      raise exception 'usual_split_invalid' using errcode = 'check_violation';
    end if;
    v_total := (select sum(v.value::numeric) from jsonb_each(v_split -> 'values') v);
    if coalesce(v_total, 0) = 0 or (v_split ->> 'method' = 'percentage' and v_total <> 10000) then
      raise exception 'usual_split_invalid' using errcode = 'check_violation';
    end if;
    v_split := jsonb_build_object('method', v_split -> 'method', 'values', v_split -> 'values');
  end if;
  if (select usual_split is not distinct from v_split from public.groups where id = p_group_id) then
    return;
  end if;
  update public.groups set usual_split = v_split where id = p_group_id;
  perform private.log_activity(p_group_id, v_me, 'group_updated', p_group_id, jsonb_build_object('usual_split', v_split is not null));
end $$;

-- Reminders ------------------------------------------------------------------
-- Between two people. Nobody else in the group sees that someone was reminded.

create function private.my_member_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select id from public.group_members where user_id = (select auth.uid()) and left_at is null
$$;
grant execute on function private.my_member_ids() to authenticated;

drop policy "members read" on public.activity_log;
create policy "members read" on public.activity_log for select to authenticated
  using (
    group_id in (select private.my_group_ids())
    and (action <> 'reminder_sent'
      or actor_member_id in (select private.my_member_ids())
      or entity_id in (select private.my_member_ids()))
  );

/* Asks someone in the app to settle up. Once a day for each person, so that nobody is pestered. */
create function public.remind(p_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_group_id uuid := (select group_id from public.group_members where id = p_member_id);
  v_me uuid := private.lock_group(v_group_id);
begin
  if p_member_id = v_me or not exists (
    select 1 from public.group_members where id = p_member_id and user_id is not null and left_at is null
  ) then
    raise exception 'cannot_be_reminded' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.group_debts(v_group_id) d where d.from_member_id = p_member_id) then
    raise exception 'owes_nothing' using errcode = 'SK012';
  end if;
  if exists (
    select 1 from public.activity_log
    where group_id = v_group_id and action = 'reminder_sent' and actor_member_id = v_me and entity_id = p_member_id
      and created_at > now() - interval '20 hours'
  ) then
    raise exception 'already_reminded' using errcode = 'SK011';
  end if;
  perform private.log_activity(v_group_id, v_me, 'reminder_sent', p_member_id);
end $$;

/*
 * The caller's groups, the one that was used last first. Unread is what others did, and bills
 * that were added by themselves.
 */
create or replace function public.my_groups() returns table (
  id uuid, name text, type public.group_type, currency public.currency_code, archived_at timestamptz, member_count integer, balance bigint,
  unread integer
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, g.type, g.currency, g.archived_at,
    (select count(*)::integer from public.group_members m where m.group_id = g.id and m.left_at is null),
    (select b.balance from private.group_balances(g.id) b where b.member_id = mine.id),
    (select count(*)::integer from public.activity_log a
      where a.group_id = g.id and a.id > mine.last_read_activity_id
        and (a.actor_member_id <> mine.id or a.summary ? 'repeats') and (a.action <> 'reminder_sent' or a.entity_id = mine.id))
  from public.group_members mine join public.groups g on g.id = mine.group_id
  where mine.user_id = auth.uid() and mine.left_at is null
  order by (select max(a.id) from public.activity_log a where a.group_id = g.id) desc nulls last, g.created_at desc, g.id
$$;

create or replace function public.my_notifications(p_before_id bigint default null) returns table (
  id bigint, group_id uuid, group_name text, currency public.currency_code, my_member_id uuid, actor_member_id uuid, actor_avatar text,
  action public.activity_action, entity_id uuid, summary jsonb, created_at timestamptz, names jsonb, is_unread boolean
)
language sql stable security definer set search_path = '' as $$
  select a.id, g.id, g.name, g.currency, mine.id, a.actor_member_id,
    (select p.avatar from public.group_members m join public.profiles p on p.id = m.user_id where m.id = a.actor_member_id),
    a.action, a.entity_id, a.summary, a.created_at,
    (select jsonb_object_agg(m.id, m.display_name) from public.group_members m
      where m.group_id = g.id and m.id::text in (a.actor_member_id::text, a.entity_id::text, a.summary ->> 'from', a.summary ->> 'to')),
    a.id > mine.last_read_activity_id
  from public.group_members mine
  join public.groups g on g.id = mine.group_id
  cross join lateral (
    select l.* from public.activity_log l
    where l.group_id = g.id and l.created_at >= mine.created_at
      and (l.actor_member_id <> mine.id or l.summary ? 'repeats') and (l.action <> 'reminder_sent' or l.entity_id = mine.id)
      and (p_before_id is null or l.id < p_before_id)
    order by l.id desc limit 30
  ) a
  where mine.user_id = auth.uid() and mine.left_at is null
  order by a.id desc limit 30
$$;

-- Friends across groups ------------------------------------------------------

/*
 * Everything that is needed to work out what the caller and each friend owe each other in all
 * groups, with the same rules as inside a group. Debts are given only where "Simplify debts" is
 * off. Pictures and UPI IDs belong to people who are in the group now.
 */
create function public.my_circle() returns table (
  group_id uuid, name text, type public.group_type, currency public.currency_code, simplify_debts boolean, is_archived boolean,
  my_member_id uuid, members jsonb, debts jsonb
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, g.type, g.currency, g.simplify_debts, g.archived_at is not null, mine.id,
    (select jsonb_agg(jsonb_build_object(
        'id', m.id, 'user_id', m.user_id, 'name', m.display_name, 'has_left', m.left_at is not null, 'balance', b.balance,
        'avatar', case when m.left_at is null then p.avatar end, 'upi_id', case when m.left_at is null then p.upi_id end) order by m.created_at, m.id)
      from public.group_members m
      join private.group_balances(g.id) b on b.member_id = m.id
      left join public.profiles p on p.id = m.user_id
      where m.group_id = g.id),
    case when g.simplify_debts then '[]' else coalesce(
      (select jsonb_agg(jsonb_build_object('from', d.from_member_id, 'to', d.to_member_id, 'amount', d.amount)) from public.group_debts(g.id) d), '[]') end
  from public.group_members mine join public.groups g on g.id = mine.group_id
  where mine.user_id = auth.uid() and mine.left_at is null
  order by g.created_at desc, g.id
$$;

/*
 * Several payments at once, all or none: one real payment can settle what two people owe each
 * other in several groups. [{"id", "group_id", "from_member_id", "to_member_id", "amount", "method", "settled_on", "note"}]
 */
create function public.record_settlements(p_payments jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
begin
  if jsonb_array_length(p_payments) not between 1 and 100 then
    raise exception 'payments_invalid' using errcode = 'check_violation';
  end if;
  -- Always in the same order, so that two people at once cannot block each other.
  for v_row in
    select x.* from jsonb_to_recordset(p_payments) as x (
      id uuid, group_id uuid, from_member_id uuid, to_member_id uuid, amount bigint, method public.settlement_method, settled_on date, note text)
    order by x.group_id, x.id
  loop
    perform public.record_settlement(v_row.id, v_row.group_id, v_row.from_member_id, v_row.to_member_id, v_row.amount, v_row.method,
      v_row.settled_on, coalesce(v_row.note, ''));
  end loop;
end $$;

-- Importing ------------------------------------------------------------------

/*
 * Adds up to 500 records that come from another app, and returns how many were new. The ids come
 * from the caller, so sending the same part again adds nothing twice. The feed gets one line.
 *
 *   p_expenses  [{"id", "description", "amount", "spent_on", "category_id", "split_method", "payers", "splits"}]
 *   p_payments  [{"id", "from_member_id", "to_member_id", "amount", "settled_on"}]
 */
create function public.import_records(p_group_id uuid, p_expenses jsonb default '[]', p_payments jsonb default '[]') returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.lock_group(p_group_id);
  v_currency public.currency_code := (select currency from public.groups where id = p_group_id);
  v_new uuid[];
  v_payments integer;
begin
  if jsonb_array_length(p_expenses) + jsonb_array_length(p_payments) not between 1 and 500 then
    raise exception 'too_many_records' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_expenses) as x (category_id uuid)
    where not exists (select 1 from public.categories c where c.id = x.category_id and c.owner_id is null)
  ) or exists (
    select 1 from jsonb_to_recordset(p_expenses) as x (split_method public.split_method) where x.split_method not in ('equal', 'exact')
  ) then
    raise exception 'record_invalid' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from (
      select y.member_id from jsonb_to_recordset(p_expenses) as x (payers jsonb, splits jsonb),
        jsonb_to_recordset(x.payers || x.splits) as y (member_id uuid)
      union select x.from_member_id from jsonb_to_recordset(p_payments) as x (from_member_id uuid)
      union select x.to_member_id from jsonb_to_recordset(p_payments) as x (to_member_id uuid)
    ) used
    where not exists (select 1 from public.group_members m where m.id = used.member_id and m.group_id = p_group_id and m.left_at is null)
  ) then
    raise exception 'member_not_in_group' using errcode = 'check_violation';
  end if;

  with added as (
    insert into public.expenses (id, group_id, created_by_member_id, description, amount, currency, spent_on, category_id, split_method, created_at)
    select (x.item ->> 'id')::uuid, p_group_id, v_me, left(btrim(x.item ->> 'description'), 200), (x.item ->> 'amount')::bigint, v_currency,
      (x.item ->> 'spent_on')::date, (x.item ->> 'category_id')::uuid, (x.item ->> 'split_method')::public.split_method,
      -- Pages of a list need times that differ.
      now() + x.position * interval '1 microsecond'
    from jsonb_array_elements(p_expenses) with ordinality as x (item, position)
    on conflict (id) do nothing returning id
  )
  select coalesce(array_agg(id), '{}') into v_new from added;

  insert into public.expense_payers (expense_id, group_id, member_id, amount)
  select x.id, p_group_id, y.member_id, y.amount
  from jsonb_to_recordset(p_expenses) as x (id uuid, payers jsonb), jsonb_to_recordset(x.payers) as y (member_id uuid, amount bigint)
  where x.id = any (v_new);
  insert into public.expense_splits (expense_id, group_id, member_id, amount)
  select x.id, p_group_id, y.member_id, y.amount
  from jsonb_to_recordset(p_expenses) as x (id uuid, splits jsonb), jsonb_to_recordset(x.splits) as y (member_id uuid, amount bigint)
  where x.id = any (v_new);

  insert into public.settlements (id, group_id, currency, from_member_id, to_member_id, amount, method, settled_on, created_by_member_id, created_at)
  select (x.item ->> 'id')::uuid, p_group_id, v_currency, (x.item ->> 'from_member_id')::uuid, (x.item ->> 'to_member_id')::uuid,
    (x.item ->> 'amount')::bigint, 'other', (x.item ->> 'settled_on')::date, v_me, now() + x.position * interval '1 microsecond'
  from jsonb_array_elements(p_payments) with ordinality as x (item, position)
  on conflict (id) do nothing;
  get diagnostics v_payments = row_count;

  if cardinality(v_new) + v_payments > 0 then
    perform private.log_activity(p_group_id, v_me, 'expenses_imported', p_group_id, jsonb_build_object('count', cardinality(v_new) + v_payments));
  end if;
  return cardinality(v_new) + v_payments;
end $$;

-- Numbers for the new screens ------------------------------------------------

/* What a group spent: in total, by category, by member, and over time by day or, for a long time, by month. */
create function public.group_stats(p_group_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_from date;
  v_to date;
  v_unit text;
begin
  perform private.my_member_id(p_group_id);
  select min(spent_on), max(spent_on) into v_from, v_to from public.expenses where group_id = p_group_id and deleted_at is null;
  v_unit := case when v_to - v_from <= 45 then 'day' else 'month' end;
  return (
    with live as (
      select e.id, e.description, e.amount, e.spent_on, e.category_id from public.expenses e where e.group_id = p_group_id and e.deleted_at is null
    )
    select jsonb_build_object(
      'total', coalesce((select sum(amount) from live), 0),
      'count', (select count(*) from live),
      'from', v_from, 'to', v_to, 'unit', v_unit,
      'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.category_id, 'amount', c.amount) order by c.amount desc, c.category_id)
        from (select category_id, sum(amount) as amount from live group by category_id) c), '[]'),
      'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'share', m.share, 'paid', m.paid) order by m.share desc, m.id) from (
          select g.id,
            coalesce((select sum(s.amount) from public.expense_splits s join live on live.id = s.expense_id where s.member_id = g.id), 0) as share,
            coalesce((select sum(p.amount) from public.expense_payers p join live on live.id = p.expense_id where p.member_id = g.id), 0) as paid
          from public.group_members g where g.group_id = p_group_id) m
        where m.share > 0 or m.paid > 0), '[]'),
      'periods', coalesce((select jsonb_agg(jsonb_build_object('start', t.start, 'amount', t.amount) order by t.start)
        from (select date_trunc(v_unit, spent_on)::date as start, sum(amount) as amount from live group by 1) t), '[]'),
      'biggest', (select jsonb_build_object('id', b.id, 'description', b.description, 'amount', b.amount, 'spent_on', b.spent_on)
        from live b order by b.amount desc, b.spent_on, b.id limit 1))
  );
end $$;

/* The caller's spending per day, currency and category. Currencies are never added together. */
create function public.daily_spending(p_from date, p_to date)
returns table (spent_on date, currency public.currency_code, category_id uuid, amount bigint)
language sql stable security definer set search_path = '' as $$
  select s.spent_on, s.currency, s.category_id, sum(s.my_share)::bigint
  from private.my_spending(p_from, p_to) s
  group by 1, 2, 3 order by 1, 2, 3
$$;

-- Who may call them ----------------------------------------------------------

revoke execute on function
  private.occurrence_after(date, public.recurrence, date), private.check_today(date), private.latest_of(uuid), private.has_former_member(uuid),
  private.generate_group_recurring(uuid, date), private.stop_repeats(), private.my_member_ids()
from public;

revoke execute on function
  public.restore_expense(uuid),
  public.restore_settlement(uuid),
  public.repeat_expense(uuid, uuid, public.recurrence, date),
  public.stop_repeating(uuid),
  public.group_repeats(uuid),
  public.save_group_expense(uuid, uuid, text, bigint, date, uuid, public.split_method, jsonb, jsonb, jsonb, text, integer, text, bigint, numeric),
  public.set_group_budget(uuid, bigint, date),
  public.set_usual_split(uuid, jsonb),
  public.remind(uuid),
  public.my_circle(),
  public.record_settlements(jsonb),
  public.import_records(uuid, jsonb, jsonb),
  public.group_stats(uuid),
  public.daily_spending(date, date)
from public, anon;

grant execute on function
  public.restore_expense(uuid),
  public.restore_settlement(uuid),
  public.repeat_expense(uuid, uuid, public.recurrence, date),
  public.stop_repeating(uuid),
  public.group_repeats(uuid),
  public.save_group_expense(uuid, uuid, text, bigint, date, uuid, public.split_method, jsonb, jsonb, jsonb, text, integer, text, bigint, numeric),
  public.set_group_budget(uuid, bigint, date),
  public.set_usual_split(uuid, jsonb),
  public.remind(uuid),
  public.my_circle(),
  public.record_settlements(jsonb),
  public.import_records(uuid, jsonb, jsonb),
  public.group_stats(uuid),
  public.daily_spending(date, date)
to authenticated;
