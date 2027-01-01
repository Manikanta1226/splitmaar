-- Tables, constraints and indexes.
-- Money is always bigint minor units (paise). Everything inside a group refers to
-- group_members.id, never to a user id, so claiming a guest or deleting an account
-- changes one row and leaves balances alone.

-- Nothing is reachable through the API unless a migration grants it.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

create schema private;

create type public.currency_code as enum ('INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD');
create type public.group_type as enum ('trip', 'home', 'couple', 'other');
create type public.member_role as enum ('owner', 'member');
create type public.split_method as enum ('equal', 'exact', 'percentage', 'shares', 'itemised');
create type public.payment_method as enum ('cash', 'upi', 'card', 'bank', 'other');
create type public.settlement_method as enum ('cash', 'upi', 'bank', 'other');
create type public.recurrence as enum ('weekly', 'monthly');
create type public.activity_action as enum (
  'group_created', 'group_updated',
  'member_joined', 'member_left', 'member_removed', 'guest_added', 'guest_claimed',
  'expense_added', 'expense_edited', 'expense_deleted',
  'settlement_added', 'settlement_deleted',
  'comment_added'
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Null for people who signed up with Google.
  username text unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 50),
  -- A Google picture URL, or a path in the avatars bucket. Any other URL could be
  -- used to track the people who view it.
  avatar text check (
    char_length(avatar) <= 500
    and (avatar ~ '^https://[a-z0-9-]+\.googleusercontent\.com/' or avatar like id::text || '/%')
  ),
  default_currency public.currency_code not null default 'INR',
  upi_id text check (upi_id ~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z][A-Za-z0-9]{1,49}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  type public.group_type not null default 'other',
  currency public.currency_code not null default 'INR',
  simplify_debts boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Target for the foreign keys that keep one currency per group.
  unique (id, currency)
);

create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  -- Null means a guest without an account.
  user_id uuid references public.profiles (id) on delete set null,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 50),
  role public.member_role not null default 'member',
  left_at timestamptz,
  last_read_activity_id bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, user_id),
  unique (group_id, id),
  constraint owner_is_active_user check (role = 'member' or (user_id is not null and left_at is null))
);
create unique index group_members_one_owner on public.group_members (group_id) where role = 'owner';
create index group_members_active_user on public.group_members (user_id) where left_at is null;

-- The foreign keys to group_members below are deferred: deleting a group removes its
-- members and its records in one statement, and the check must wait for both.

create table public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  code text not null unique check (char_length(code) >= 10),
  -- Set when the invite lets someone take over a guest.
  claim_member_id uuid,
  created_by_member_id uuid not null,
  expires_at timestamptz not null default now() + interval '7 days',
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (group_id, claim_member_id) references public.group_members (group_id, id) deferrable initially deferred,
  foreign key (group_id, created_by_member_id) references public.group_members (group_id, id) deferrable initially deferred
);
create index group_invites_group on public.group_invites (group_id);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  -- Null means a default category that everyone sees.
  owner_id uuid references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  icon text not null default 'tag' check (icon ~ '^[a-z-]{1,30}$'),
  color text not null default '#607D8B' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  position smallint not null default 100,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index categories_unique_name on public.categories (owner_id, lower(btrim(name)))
  nulls not distinct where archived_at is null;

create table public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  description text not null default '' check (char_length(description) <= 200),
  amount bigint not null check (amount between 1 and 100000000000),
  currency public.currency_code not null default 'INR',
  category_id uuid not null references public.categories (id) deferrable initially deferred,
  payment_method public.payment_method,
  frequency public.recurrence not null,
  start_on date not null,
  next_on date not null,
  end_on date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (next_on >= start_on),
  check (end_on >= start_on)
);
create index recurring_expenses_due on public.recurring_expenses (user_id, next_on) where active;

create table public.expenses (
  -- Generated by the client, so a retry cannot create a second expense.
  id uuid primary key,
  group_id uuid,
  owner_id uuid references public.profiles (id) on delete cascade,
  created_by_member_id uuid,
  description text not null default '' check (char_length(description) <= 200),
  amount bigint not null check (amount between 1 and 100000000000),
  currency public.currency_code not null,
  spent_on date not null,
  category_id uuid not null references public.categories (id) deferrable initially deferred,
  payment_method public.payment_method,
  split_method public.split_method,
  receipt_path text check (char_length(receipt_path) <= 300),
  recurring_id uuid references public.recurring_expenses (id) on delete set null,
  recurring_on date,
  version integer not null default 1 check (version > 0),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, group_id),
  -- Deleted rows count too, so a deleted occurrence is not generated again.
  unique (recurring_id, recurring_on),
  -- Also locks the group's currency once it has an expense.
  foreign key (group_id, currency) references public.groups (id, currency) on delete cascade,
  foreign key (group_id, created_by_member_id) references public.group_members (group_id, id) deferrable initially deferred,
  constraint personal_or_group check ((group_id is null) <> (owner_id is null)),
  constraint personal_fields check (
    group_id is not null
    or (created_by_member_id is null and split_method is null and receipt_path is null)
  ),
  constraint group_fields check (
    group_id is null
    or (created_by_member_id is not null and split_method is not null and btrim(description) <> ''
        and payment_method is null and recurring_id is null and recurring_on is null)
  )
);
create index expenses_by_group on public.expenses (group_id, spent_on desc, id desc)
  where group_id is not null and deleted_at is null;
create index expenses_by_owner on public.expenses (owner_id, spent_on desc, id desc)
  where owner_id is not null and deleted_at is null;

create table public.expense_payers (
  expense_id uuid not null,
  member_id uuid not null,
  group_id uuid not null,
  amount bigint not null check (amount > 0),
  primary key (expense_id, member_id),
  foreign key (expense_id, group_id) references public.expenses (id, group_id) on delete cascade,
  foreign key (group_id, member_id) references public.group_members (group_id, id) deferrable initially deferred
);
create index expense_payers_by_member on public.expense_payers (group_id, member_id);

create table public.expense_splits (
  expense_id uuid not null,
  member_id uuid not null,
  group_id uuid not null,
  amount bigint not null check (amount >= 0),
  -- What the user typed, for editing later: percent x 100, or a number of shares.
  input_value bigint check (input_value >= 0),
  primary key (expense_id, member_id),
  foreign key (expense_id, group_id) references public.expenses (id, group_id) on delete cascade,
  foreign key (group_id, member_id) references public.group_members (group_id, id) deferrable initially deferred
);
create index expense_splits_by_member on public.expense_splits (group_id, member_id);

create table public.expense_items (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null,
  group_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  amount bigint not null check (amount > 0),
  member_ids uuid[] not null check (cardinality(member_ids) > 0),
  position smallint not null default 0,
  foreign key (expense_id, group_id) references public.expenses (id, group_id) on delete cascade
);
create index expense_items_by_expense on public.expense_items (expense_id);

create table public.settlements (
  -- Generated by the client, like expenses.id.
  id uuid primary key,
  group_id uuid not null,
  currency public.currency_code not null,
  from_member_id uuid not null,
  to_member_id uuid not null,
  amount bigint not null check (amount between 1 and 100000000000),
  method public.settlement_method not null,
  settled_on date not null,
  note text not null default '' check (char_length(note) <= 200),
  created_by_member_id uuid not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (group_id, currency) references public.groups (id, currency) on delete cascade,
  foreign key (group_id, from_member_id) references public.group_members (group_id, id) deferrable initially deferred,
  foreign key (group_id, to_member_id) references public.group_members (group_id, id) deferrable initially deferred,
  foreign key (group_id, created_by_member_id) references public.group_members (group_id, id) deferrable initially deferred,
  constraint different_members check (from_member_id <> to_member_id)
);
create index settlements_by_group on public.settlements (group_id, settled_on desc) where deleted_at is null;

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Null means the overall monthly budget.
  category_id uuid references public.categories (id) deferrable initially deferred,
  amount bigint not null check (amount between 1 and 100000000000),
  currency public.currency_code not null default 'INR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (user_id, category_id)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null,
  group_id uuid not null,
  member_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (expense_id, group_id) references public.expenses (id, group_id) on delete cascade,
  foreign key (group_id, member_id) references public.group_members (group_id, id) deferrable initially deferred
);
create index comments_by_expense on public.comments (expense_id, created_at);

create table public.activity_log (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  actor_member_id uuid not null,
  action public.activity_action not null,
  entity_id uuid,
  -- Small facts for display (amount, description). Store member ids here, never
  -- names, so that a deleted account stays anonymous.
  summary jsonb not null default '{}' check (octet_length(summary::text) <= 2000),
  created_at timestamptz not null default now(),
  foreign key (group_id, actor_member_id) references public.group_members (group_id, id) deferrable initially deferred
);
create index activity_log_by_group on public.activity_log (group_id, id desc);

-- updated_at ---------------------------------------------------------------

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger set_updated_at before update on public.profiles for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.groups for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.group_members for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.categories for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.recurring_expenses for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.expenses for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.settlements for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.budgets for each row execute function private.set_updated_at();

-- Payments = shares = total ------------------------------------------------
-- Runs at commit, so an expense and its rows can be written in any order.

create function private.check_expense_totals() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_expense_id uuid;
  v_total bigint;
  v_paid bigint;
  v_owed bigint;
begin
  if tg_table_name = 'expenses' then
    v_expense_id := new.id;
  elsif tg_op = 'DELETE' then
    v_expense_id := old.expense_id;
  else
    v_expense_id := new.expense_id;
  end if;

  select amount into v_total from public.expenses where id = v_expense_id and group_id is not null;
  if not found then
    return null; -- personal, or removed together with its group
  end if;

  select coalesce(sum(amount), 0) into v_paid from public.expense_payers where expense_id = v_expense_id;
  select coalesce(sum(amount), 0) into v_owed from public.expense_splits where expense_id = v_expense_id;

  if v_paid <> v_total or v_owed <> v_total then
    raise exception 'expense_totals_mismatch' using
      errcode = 'check_violation',
      detail = format('total %s, paid %s, owed %s', v_total, v_paid, v_owed);
  end if;
  return null;
end $$;

create constraint trigger check_totals after insert or update on public.expenses
  deferrable initially deferred for each row execute function private.check_expense_totals();
create constraint trigger check_totals after insert or update or delete on public.expense_payers
  deferrable initially deferred for each row execute function private.check_expense_totals();
create constraint trigger check_totals after insert or update or delete on public.expense_splits
  deferrable initially deferred for each row execute function private.check_expense_totals();

-- Default categories -------------------------------------------------------

insert into public.categories (name, icon, color, position) values
  ('Food & dining', 'food', '#E65100', 1),
  ('Groceries', 'cart', '#2E7D32', 2),
  ('Transport', 'car', '#1565C0', 3),
  ('Rent & home', 'home', '#6A1B9A', 4),
  ('Bills & utilities', 'flash', '#F9A825', 5),
  ('Shopping', 'shopping', '#AD1457', 6),
  ('Entertainment', 'movie', '#4527A0', 7),
  ('Health', 'heart', '#C62828', 8),
  ('Travel', 'airplane', '#00838F', 9),
  ('Education', 'school', '#283593', 10),
  ('Gifts', 'gift', '#D84315', 11),
  ('Other', 'tag', '#546E7A', 12);
