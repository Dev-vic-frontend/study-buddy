-- Study Buddy: daily AI limit per signed-in user.
-- Run once in the Supabase SQL editor. Safe to run again.
-- The limits the app uses are set in api/_quota.js (or STUDY_LIMIT / CHAT_LIMIT in Vercel);
-- this table only counts what each user has used.

create table if not exists public.usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  studies int not null default 0,
  chats int not null default 0,
  primary key (user_id, day)
);

alter table public.usage enable row level security;

drop policy if exists "read own usage" on public.usage;
create policy "read own usage" on public.usage
  for select to authenticated using (user_id = (select auth.uid()));
-- No insert/update/delete policies: rows change only through quota_use below.

revoke all on public.usage from anon, authenticated;
grant select on public.usage to authenticated;

-- How much of today's allowance the signed-in user has used (days are UTC).
create or replace function public.quota_check(kind text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  lim_study int := 20;
  lim_chat int := 60;
  s int := 0;
  c int := 0;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if kind not in ('study', 'chat') then
    raise exception 'unknown kind';
  end if;
  select u.studies, u.chats into s, c from public.usage u where u.user_id = uid and u.day = today;
  s := coalesce(s, 0);
  c := coalesce(c, 0);
  return json_build_object(
    'allowed', case when kind = 'study' then s < lim_study else c < lim_chat end,
    'studies', s, 'chats', c, 'study_limit', lim_study, 'chat_limit', lim_chat
  );
end;
$$;

-- Records one use for the signed-in user.
create or replace function public.quota_use(kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if kind not in ('study', 'chat') then
    raise exception 'unknown kind';
  end if;
  insert into public.usage as u (user_id, day, studies, chats)
  values (uid, today, (kind = 'study')::int, (kind = 'chat')::int)
  on conflict (user_id, day) do update
    set studies = u.studies + (kind = 'study')::int,
        chats = u.chats + (kind = 'chat')::int;
end;
$$;

revoke execute on function public.quota_check(text) from public, anon;
revoke execute on function public.quota_use(text) from public, anon;
grant execute on function public.quota_check(text) to authenticated;
grant execute on function public.quota_use(text) to authenticated;
