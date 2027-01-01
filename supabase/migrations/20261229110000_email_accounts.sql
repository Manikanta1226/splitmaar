-- Password accounts now have a real, verified email, so a forgotten password can be
-- reset. People choose a username and password only after proving they own the email.

create extension if not exists pgcrypto with schema extensions;

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_provider text := new.raw_app_meta_data ->> 'provider';
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}');
  v_name text;
  v_avatar text;
begin
  if v_provider = 'google' then
    v_name := coalesce(v_meta ->> 'full_name', v_meta ->> 'name');
    v_avatar := coalesce(v_meta ->> 'avatar_url', v_meta ->> 'picture');
    if (v_avatar ~ '^https://[a-z0-9-]+\.googleusercontent\.com/' and char_length(v_avatar) <= 500) is not true then
      v_avatar := null;
    end if;
  elsif v_provider is distinct from 'email' then
    raise exception 'signup_not_allowed' using errcode = 'check_violation';
  end if;
  -- For email sign-ups the details sent by the caller are ignored: at this point
  -- nobody has shown that the address is theirs.

  insert into public.profiles (id, display_name, avatar)
  values (new.id, coalesce(nullif(left(btrim(v_name), 50), ''), 'New user'), v_avatar);
  return new;
end $$;

-- Runs once, when an email address is first verified.
create function private.secure_first_confirmation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- If "Confirm email" is switched off by mistake, sign-ups stop working instead of
  -- letting anyone claim any address.
  if new.raw_app_meta_data ->> 'provider' = 'email'
     and new.confirmation_sent_at is null and new.recovery_sent_at is null then
    raise exception 'email_confirmation_required' using errcode = 'check_violation';
  end if;
  -- Someone else may have registered this address first, with their own password. The
  -- code and reset flows of Supabase discard it, but a repeated password sign-up does
  -- not. Only a password chosen after this point counts.
  new.encrypted_password := null;
  return new;
end $$;

create trigger secure_first_confirmation before update on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function private.secure_first_confirmation();

grant update (username) on public.profiles to authenticated;

-- Username sign-in -----------------------------------------------------------
-- Supabase signs people in by email. This finds the email for a username, and gives it
-- only to someone who already knows the password, so it does not reveal addresses.

create table private.login_attempts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  attempts integer not null,
  window_start timestamptz not null
);

create function public.login_email(p_username text, p_password text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user_id uuid;
  v_attempts integer;
  v_email text;
begin
  select id into v_user_id from public.profiles where username = lower(btrim(p_username));
  if v_user_id is null then
    return null;
  end if;

  -- Counted before the password is checked. The row lock makes parallel guesses queue.
  insert into private.login_attempts as a (user_id, attempts, window_start)
  values (v_user_id, 1, now())
  on conflict (user_id) do update set
    attempts = case when a.window_start < now() - interval '15 minutes' then 1 else a.attempts + 1 end,
    window_start = case when a.window_start < now() - interval '15 minutes' then now() else a.window_start end
  returning a.attempts into v_attempts;
  if v_attempts > 10 then
    raise exception 'too_many_attempts' using errcode = 'SK429';
  end if;

  select email into v_email from auth.users
  where id = v_user_id
    and case when encrypted_password like '$2%'
          then extensions.crypt(p_password, encrypted_password) = encrypted_password
          else false end;
  if v_email is not null then
    delete from private.login_attempts where user_id = v_user_id;
  end if;
  return v_email;
end $$;

revoke execute on function public.login_email(text, text) from public, authenticated;
grant execute on function public.login_email(text, text) to anon;
