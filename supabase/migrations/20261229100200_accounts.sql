-- Sign-up, name changes and account deletion.

-- Creates the profile, and decides who may sign up:
--   * Google accounts
--   * username accounts, stored as <username>@users.invalid
-- Email confirmation is off because usernames have no mailbox. Without this check,
-- anyone could register someone else's real address with a password and keep access
-- after that person signs in with Google. ".invalid" can never receive mail.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_provider text := new.raw_app_meta_data ->> 'provider';
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}');
  v_username text;
  v_name text;
  v_avatar text;
begin
  if v_provider = 'google' then
    v_name := coalesce(v_meta ->> 'full_name', v_meta ->> 'name');
    v_avatar := coalesce(v_meta ->> 'avatar_url', v_meta ->> 'picture');
    if (v_avatar ~ '^https://[a-z0-9-]+\.googleusercontent\.com/' and char_length(v_avatar) <= 500) is not true then
      v_avatar := null;
    end if;
  elsif v_provider = 'email' and new.email ~ '^[a-z0-9_]{3,20}@users\.invalid$' then
    v_username := split_part(new.email, '@', 1);
    v_name := v_meta ->> 'display_name';
  else
    raise exception 'signup_not_allowed' using errcode = 'check_violation';
  end if;

  insert into public.profiles (id, username, display_name, avatar)
  values (
    new.id,
    v_username,
    coalesce(nullif(left(btrim(v_name), 50), ''), v_username, 'New user'),
    v_avatar
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- group_members keeps its own copy of the name, so that history still reads well
-- after someone leaves.
create function private.sync_member_name() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.group_members set display_name = new.display_name
  where user_id = new.id and left_at is null;
  return null;
end $$;

create trigger sync_member_name after update of display_name on public.profiles
  for each row when (old.display_name is distinct from new.display_name)
  execute function private.sync_member_name();

-- Runs for every way an account can be deleted, including the dashboard.
create function private.anonymise_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_owned uuid[];
begin
  -- Without another active account, nobody could open the group again.
  delete from public.groups g
  where exists (
      select 1 from public.group_members m
      where m.group_id = g.id and m.user_id = old.id and m.left_at is null)
    and not exists (
      select 1 from public.group_members m
      where m.group_id = g.id and m.user_id is not null and m.user_id <> old.id and m.left_at is null);

  select array_agg(group_id) into v_owned
  from public.group_members where user_id = old.id and role = 'owner';

  update public.group_members
  set user_id = null, display_name = 'Deleted user', role = 'member'
  where user_id = old.id;

  -- The longest-standing member with an account becomes the owner.
  update public.group_members set role = 'owner'
  where id in (
    select distinct on (group_id) id from public.group_members
    where group_id = any (v_owned) and user_id is not null and left_at is null
    order by group_id, created_at, id);

  return old;
end $$;

create trigger anonymise_member before delete on public.profiles
  for each row execute function private.anonymise_member();

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- The only thing a signed-out caller can use. The scheduled Cloudflare Worker calls
-- it to keep a free project active.
create function public.ping() returns integer
language sql stable set search_path = '' as $$ select 1 $$;

revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
