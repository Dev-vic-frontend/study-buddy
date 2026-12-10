-- Topic predictor: past exam papers students add to their course room (only the year and each question's topic).
-- Run once in the Supabase SQL editor, after rooms.sql. Safe to run again.
-- Everyone signed in can read them (to see which topics come up most); each student adds and deletes only their own.

create table if not exists public.room_papers (
  id         bigint generated always as identity primary key,
  room       text not null check (char_length(room) between 5 and 120),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  name       text not null default '',
  year       int  not null check (year between 1980 and 2100),
  questions  jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 80 and pg_column_size(questions) <= 20000),
  created_at timestamptz not null default now(),
  unique (room, user_id, year)
);
create index if not exists room_papers_room on public.room_papers (room, year desc);

alter table public.room_papers enable row level security;
drop policy if exists "read papers" on public.room_papers;
drop policy if exists "add own papers" on public.room_papers;
drop policy if exists "delete own papers" on public.room_papers;
create policy "read papers" on public.room_papers for select to authenticated using (true);
create policy "add own papers" on public.room_papers for insert to authenticated with check (user_id = (select auth.uid()));
create policy "delete own papers" on public.room_papers for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.room_papers from anon, authenticated;
grant select, insert, delete on public.room_papers to authenticated;

create or replace function public.room_papers_check()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  new.user_id := auth.uid();
  new.created_at := now();
  select n.name into who from public.chat_names n where n.user_id = new.user_id;
  if who is null then
    raise exception 'Choose a chat name first.' using errcode = 'P0001';
  end if;
  new.name := who;
  if (select count(*) from public.room_papers p where p.user_id = new.user_id) >= 60 then
    raise exception 'You can add up to 60 past papers. Delete some old ones first.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.room_papers p where p.user_id = new.user_id and p.created_at > now() - interval '1 hour') >= 15 then
    raise exception 'You''ve added a lot of papers in the last hour. Please wait a bit.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.room_papers_check() from public, anon, authenticated;
drop trigger if exists room_papers_check on public.room_papers;
create trigger room_papers_check before insert on public.room_papers for each row execute function public.room_papers_check();
