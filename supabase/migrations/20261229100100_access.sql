-- Row level security, grants, storage and realtime.
-- Tables without an insert/update/delete grant below are written only by RPCs.

-- Helpers ------------------------------------------------------------------
-- SECURITY DEFINER, so a policy on group_members can use them without recursion.

create function private.my_group_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select group_id from public.group_members
  where user_id = (select auth.uid()) and left_at is null
$$;

create function private.my_peer_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select user_id from public.group_members
  where user_id is not null and left_at is null
    and group_id in (select private.my_group_ids())
$$;

grant usage on schema private to authenticated;
grant execute on function private.my_group_ids(), private.my_peer_ids() to authenticated;

-- RLS on every table -------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;
alter table public.categories enable row level security;
alter table public.recurring_expenses enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_payers enable row level security;
alter table public.expense_splits enable row level security;
alter table public.expense_items enable row level security;
alter table public.settlements enable row level security;
alter table public.budgets enable row level security;
alter table public.comments enable row level security;
alter table public.activity_log enable row level security;

-- Older projects grant everything on new tables. Start from nothing either way.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- Profiles -----------------------------------------------------------------

grant select on public.profiles to authenticated;
grant update (display_name, avatar, default_currency, upi_id) on public.profiles to authenticated;

create policy "read self and people in shared groups" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or id in (select private.my_peer_ids()));
create policy "update self" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Group data: members read, RPCs write -------------------------------------
-- group_invites has no grant and no policy: invites cannot be listed at all.

grant select on public.groups, public.group_members, public.expense_payers, public.expense_splits,
  public.expense_items, public.settlements, public.comments, public.activity_log to authenticated;

create policy "members read" on public.groups for select to authenticated
  using (id in (select private.my_group_ids()));
create policy "members read" on public.group_members for select to authenticated
  using (group_id in (select private.my_group_ids()));
create policy "members read" on public.expense_payers for select to authenticated
  using (group_id in (select private.my_group_ids()));
create policy "members read" on public.expense_splits for select to authenticated
  using (group_id in (select private.my_group_ids()));
create policy "members read" on public.expense_items for select to authenticated
  using (group_id in (select private.my_group_ids()));
create policy "members read" on public.settlements for select to authenticated
  using (deleted_at is null and group_id in (select private.my_group_ids()));
create policy "members read" on public.comments for select to authenticated
  using (deleted_at is null and group_id in (select private.my_group_ids()));
create policy "members read" on public.activity_log for select to authenticated
  using (group_id in (select private.my_group_ids()));

-- Expenses: own personal ones, and those of my groups ----------------------

grant select on public.expenses to authenticated;

create policy "read own and group expenses" on public.expenses for select to authenticated
  using (
    deleted_at is null
    and (owner_id = (select auth.uid()) or group_id in (select private.my_group_ids()))
  );

-- Personal settings: the owner reads and writes ----------------------------
-- The category check runs under the caller's own RLS, so it accepts only default
-- categories and the caller's own.

grant select on public.categories to authenticated;
grant insert (id, owner_id, name, icon, color), update (name, icon, color, archived_at)
  on public.categories to authenticated;

create policy "read defaults and own" on public.categories for select to authenticated
  using (owner_id is null or owner_id = (select auth.uid()));
create policy "add own" on public.categories for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "change own" on public.categories for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

grant select, insert, update, delete on public.budgets, public.recurring_expenses to authenticated;

create policy "read own" on public.budgets for select to authenticated
  using (user_id = (select auth.uid()));
create policy "add own" on public.budgets for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id))
  );
create policy "change own" on public.budgets for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (category_id is null or exists (select 1 from public.categories c where c.id = category_id))
  );
create policy "delete own" on public.budgets for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "read own" on public.recurring_expenses for select to authenticated
  using (user_id = (select auth.uid()));
create policy "add own" on public.recurring_expenses for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.categories c where c.id = category_id)
  );
create policy "change own" on public.recurring_expenses for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.categories c where c.id = category_id)
  );
create policy "delete own" on public.recurring_expenses for delete to authenticated
  using (user_id = (select auth.uid()));

-- Storage ------------------------------------------------------------------
-- receipts/{group_id}/{expense_id}/{file}: private, opened with signed URLs.
-- avatars/{user_id}/{file}: readable by link, writable only by that user.
-- There is no update policy: a new picture is a new file.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('receipts', 'receipts', false, 307200, array['image/webp', 'image/jpeg']),
  ('avatars', 'avatars', true, 307200, array['image/webp', 'image/jpeg']);

create policy "members read receipts" on storage.objects for select to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] in (select g::text from private.my_group_ids() g)
  );
create policy "members add receipts" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[1] in (select g::text from private.my_group_ids() g)
  );
create policy "members delete receipts" on storage.objects for delete to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] in (select g::text from private.my_group_ids() g)
  );

create policy "read own avatar files" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "add own avatar files" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy "delete own avatar files" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Realtime -----------------------------------------------------------------
-- Every group change writes an activity row, so this one table is enough.

alter publication supabase_realtime add table public.activity_log;
