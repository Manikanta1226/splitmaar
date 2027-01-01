-- Notifications: what other people did in my groups. They are read from the activity feed,
-- so nothing is stored twice. Each member row remembers how far that person has read.

-- Someone who joins starts with everything read: what happened before is history, not news.

create function private.start_as_read() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.last_read_activity_id := coalesce((select max(a.id) from public.activity_log a where a.group_id = new.group_id), 0);
  return new;
end $$;

create trigger start_as_read before insert or update of user_id, left_at on public.group_members
  for each row when (new.user_id is not null and new.left_at is null)
  execute function private.start_as_read();

update public.group_members m
set last_read_activity_id = coalesce((select max(a.id) from public.activity_log a where a.group_id = m.group_id), 0)
where m.user_id is not null;

-- How far someone has read, and when, is nobody else's business. updated_at changes with it.
revoke select on public.group_members from authenticated;
grant select (id, group_id, user_id, display_name, role, left_at, created_at) on public.group_members to authenticated;

/* The caller's groups, each with the caller's own balance in it and the number of unread notifications. */
drop function public.my_groups();
create function public.my_groups() returns table (
  id uuid, name text, type public.group_type, currency public.currency_code, archived_at timestamptz, member_count integer, balance bigint,
  unread integer
)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, g.type, g.currency, g.archived_at,
    (select count(*)::integer from public.group_members m where m.group_id = g.id and m.left_at is null),
    (select b.balance from private.group_balances(g.id) b where b.member_id = mine.id),
    (select count(*)::integer from public.activity_log a
      where a.group_id = g.id and a.id > mine.last_read_activity_id and a.actor_member_id <> mine.id)
  from public.group_members mine join public.groups g on g.id = mine.group_id
  where mine.user_id = auth.uid() and mine.left_at is null
  order by g.created_at desc, g.id
$$;

/*
 * 30 at a time, the newest first. Only from after the caller joined. "names" holds the
 * people in the sentence, because the caller may not have the members of that group loaded.
 */
create function public.my_notifications(p_before_id bigint default null) returns table (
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
    where l.group_id = g.id and l.actor_member_id <> mine.id and l.created_at >= mine.created_at
      and (p_before_id is null or l.id < p_before_id)
    order by l.id desc limit 30
  ) a
  where mine.user_id = auth.uid() and mine.left_at is null
  order by a.id desc limit 30
$$;

/*
 * Marks one group as read, or all of them. With p_up_to, whatever arrived after the list
 * was loaded stays unread. For a group the caller is not in, nothing happens.
 */
create function public.mark_read(p_group_id uuid default null, p_up_to bigint default null) returns void
language sql security definer set search_path = '' as $$
  update public.group_members mine set last_read_activity_id = newest.id
  from (
    select a.group_id, max(a.id) as id from public.activity_log a
    where a.group_id in (select private.my_group_ids()) and (p_group_id is null or a.group_id = p_group_id)
      and (p_up_to is null or a.id <= p_up_to)
    group by a.group_id
  ) newest
  where mine.group_id = newest.group_id and mine.user_id = auth.uid() and mine.left_at is null
    and mine.last_read_activity_id < newest.id
$$;

revoke execute on function private.start_as_read() from public;
revoke execute on function public.my_groups(), public.my_notifications(bigint), public.mark_read(uuid, bigint) from public, anon;
grant execute on function public.my_groups(), public.my_notifications(bigint), public.mark_read(uuid, bigint) to authenticated;
