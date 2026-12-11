-- Class chat rooms: one room per course per school (e.g. "UNILAG · CSC 201"), open to every signed-in student.
-- Run once in the Supabase SQL editor, after setup.sql and library.sql. Safe to run again.
-- Students see names they chose, never emails. Three reports hide a message automatically.
-- To see reported messages: select * from public.room_reported;

/* ---------- chat names ---------- */
create table if not exists public.chat_names (
  user_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  name       text not null check (char_length(btrim(name)) between 2 and 40),
  updated_at timestamptz not null default now()
);
alter table public.chat_names enable row level security;
drop policy if exists "read names" on public.chat_names;
drop policy if exists "add own name" on public.chat_names;
drop policy if exists "change own name" on public.chat_names;
create policy "read names" on public.chat_names for select to authenticated using (true);
create policy "add own name" on public.chat_names for insert to authenticated with check (user_id = (select auth.uid()));
create policy "change own name" on public.chat_names for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.chat_names from anon, authenticated;
grant select, insert on public.chat_names to authenticated;
grant update (name) on public.chat_names to authenticated;

/* ---------- study sets shared in a room (a copy anyone signed in can add to their library) ---------- */
create table if not exists public.shared_sets (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  title      text not null check (char_length(title) between 1 and 300),
  pages      int  not null default 0 check (pages between 0 and 10000),
  doc_text   text not null check (char_length(doc_text) <= 420000),
  study      jsonb not null check (pg_column_size(study) <= 1000000),
  created_at timestamptz not null default now()
);
alter table public.shared_sets enable row level security;
drop policy if exists "read shared sets" on public.shared_sets;
drop policy if exists "share own sets" on public.shared_sets;
drop policy if exists "unshare own sets" on public.shared_sets;
create policy "read shared sets" on public.shared_sets for select to authenticated using (true);
create policy "share own sets" on public.shared_sets for insert to authenticated with check (user_id = (select auth.uid()));
create policy "unshare own sets" on public.shared_sets for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.shared_sets from anon, authenticated;
grant select, insert, delete on public.shared_sets to authenticated;

create or replace function public.shared_sets_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid();
  new.created_at := now();
  if (select count(*) from public.shared_sets where user_id = new.user_id) >= 50 then
    raise exception 'You can share up to 50 study sets.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.shared_sets_check() from public, anon, authenticated;
drop trigger if exists shared_sets_check on public.shared_sets;
create trigger shared_sets_check before insert on public.shared_sets for each row execute function public.shared_sets_check();

/* ---------- messages ---------- */
create table if not exists public.room_messages (
  id           bigint generated always as identity primary key,
  room         text not null check (char_length(room) between 5 and 120),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  name         text not null default '',
  kind         text not null default 'msg' check (kind in ('msg', 'ai', 'set')),
  body         text not null default '' check (char_length(body) <= 6000),
  reply_to     bigint references public.room_messages (id) on delete set null,
  set_id       uuid references public.shared_sets (id) on delete set null,
  answer_id    bigint references public.room_messages (id) on delete set null,
  pinned_until timestamptz,
  deleted      boolean not null default false,
  hidden       boolean not null default false,
  created_at   timestamptz not null default now()
);
-- added later: lecturer badges, lecturer notices and quiz battles (the battle tables are in play.sql)
alter table public.room_messages add column if not exists lecturer boolean not null default false;
alter table public.room_messages add column if not exists battle_id bigint;
alter table public.room_messages drop constraint if exists room_messages_kind_check;
alter table public.room_messages add constraint room_messages_kind_check check (kind in ('msg', 'ai', 'set', 'battle', 'notice'));

-- Verified lecturers (by school email, or added by the Study Buddy team). Each person sees only their own row.
create table if not exists public.lecturers (
  user_id    uuid primary key references auth.users on delete cascade,
  school     text not null default '' check (char_length(school) <= 120),
  how        text not null default 'admin' check (how in ('email', 'admin')),
  created_at timestamptz not null default now()
);
alter table public.lecturers enable row level security;
drop policy if exists "see own lecturer row" on public.lecturers;
create policy "see own lecturer row" on public.lecturers for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.lecturers from anon, authenticated;
grant select on public.lecturers to authenticated;

create index if not exists room_messages_room on public.room_messages (room, id desc);
create index if not exists room_messages_user on public.room_messages (user_id, created_at desc);

alter table public.room_messages enable row level security;
drop policy if exists "read rooms" on public.room_messages;
drop policy if exists "post in rooms" on public.room_messages;
drop policy if exists "delete own messages" on public.room_messages;
-- Everyone signed in reads every room (open entry). Hidden (reported) messages stay visible only to their writer.
create policy "read rooms" on public.room_messages for select to authenticated
  using (not hidden or user_id = (select auth.uid()));
create policy "post in rooms" on public.room_messages for insert to authenticated with check (user_id = (select auth.uid()));
create policy "delete own messages" on public.room_messages for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.room_messages from anon, authenticated;
grant select, insert on public.room_messages to authenticated;
grant update (deleted) on public.room_messages to authenticated; -- the only change a student makes directly

create or replace function public.room_messages_check()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.created_at := now();
    new.answer_id := null;
    new.pinned_until := null;
    new.deleted := false;
    new.hidden := false;
    new.body := btrim(new.body);
    select n.name into who from public.chat_names n where n.user_id = new.user_id;
    if who is null then
      raise exception 'Choose a chat name first.' using errcode = 'P0001';
    end if;
    new.name := who;
    new.lecturer := exists (select 1 from public.lecturers l where l.user_id = new.user_id);
    -- quiz battles are announced only by battle_create() (play.sql)
    if new.kind = 'battle' then
      if current_setting('room.internal', true) is distinct from 'on' or new.battle_id is null then
        raise exception 'Start a battle with the Quiz battle button.' using errcode = 'P0001';
      end if;
    else
      new.battle_id := null;
    end if;
    -- notices: only verified lecturers, and they stay pinned for 60 days
    if new.kind = 'notice' then
      if not new.lecturer then
        raise exception 'Only verified lecturers can post notices.' using errcode = 'P0001';
      end if;
      new.pinned_until := now() + interval '60 days';
    end if;
    if (select count(*) from public.room_messages m where m.user_id = new.user_id and m.created_at > now() - interval '1 minute') >= 15 then
      raise exception 'You''re sending messages too fast. Wait a moment, then try again.' using errcode = 'P0001';
    end if;
    if new.kind = 'set' and new.set_id is null then
      raise exception 'Missing study set.' using errcode = 'P0001';
    end if;
    if new.kind <> 'set' then
      new.set_id := null;
      if new.body = '' then raise exception 'Empty message.' using errcode = 'P0001'; end if;
    end if;
    if new.kind = 'ai' and new.reply_to is null then
      raise exception 'An AI answer must reply to a question.' using errcode = 'P0001';
    end if;
    if new.reply_to is not null and not exists (select 1 from public.room_messages m where m.id = new.reply_to and m.room = new.room) then
      raise exception 'That message isn''t in this room.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  -- UPDATE: deleting your own message (no un-deleting). Changes made by the functions below are allowed through.
  if current_setting('room.internal', true) = 'on' then
    return new;
  end if;
  if old.deleted and not new.deleted then
    raise exception 'A deleted message can''t be brought back.' using errcode = 'P0001';
  end if;
  if new.deleted then
    new.body := '';
    new.set_id := null;
    new.pinned_until := null;
  end if;
  return new;
end $$;
revoke execute on function public.room_messages_check() from public, anon, authenticated;
drop trigger if exists room_messages_check on public.room_messages;
create trigger room_messages_check before insert or update on public.room_messages
  for each row execute function public.room_messages_check();

/* ---------- the asker marks the reply that answered their question (or null to unmark) ---------- */
create or replace function public.room_mark_answer(question bigint, answer bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.room_messages q where q.id = question and q.user_id = auth.uid() and not q.deleted) then
    raise exception 'Only the person who asked can choose the answer.' using errcode = 'P0001';
  end if;
  if answer is not null and not exists (
    select 1 from public.room_messages a where a.id = answer and a.reply_to = question and not a.deleted and not a.hidden
  ) then
    raise exception 'Pick a reply to your question.' using errcode = 'P0001';
  end if;
  perform set_config('room.internal', 'on', true);
  update public.room_messages set answer_id = answer where id = question;
  perform set_config('room.internal', 'off', true);
end $$;

/* ---------- pin your own message to the top of the room for 14 days (one pin per person per room) ---------- */
create or replace function public.room_pin(msg bigint, pin boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r text;
begin
  select m.room into r from public.room_messages m
    where m.id = msg and m.user_id = auth.uid() and m.kind = 'msg' and not m.deleted and not m.hidden;
  if r is null then
    raise exception 'You can only pin your own messages.' using errcode = 'P0001';
  end if;
  perform set_config('room.internal', 'on', true);
  update public.room_messages set pinned_until = null where room = r and user_id = auth.uid() and pinned_until is not null;
  if pin then
    update public.room_messages set pinned_until = now() + interval '14 days' where id = msg;
  end if;
  perform set_config('room.internal', 'off', true);
end $$;

revoke execute on function public.room_mark_answer(bigint, bigint) from public, anon;
revoke execute on function public.room_pin(bigint, boolean) from public, anon;
grant execute on function public.room_mark_answer(bigint, bigint) to authenticated;
grant execute on function public.room_pin(bigint, boolean) to authenticated;

/* ---------- reports: three different people reporting a message hides it ---------- */
create table if not exists public.room_reports (
  message_id bigint not null references public.room_messages (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  reason     text not null default '' check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.room_reports enable row level security;
drop policy if exists "report messages" on public.room_reports;
drop policy if exists "see own reports" on public.room_reports;
create policy "report messages" on public.room_reports for insert to authenticated with check (user_id = (select auth.uid()));
create policy "see own reports" on public.room_reports for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.room_reports from anon, authenticated;
grant select, insert on public.room_reports to authenticated;

create or replace function public.room_reports_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and tg_when = 'BEFORE' then
    new.user_id := auth.uid();
    new.created_at := now();
    if exists (select 1 from public.room_messages m where m.id = new.message_id and m.user_id = new.user_id) then
      raise exception 'You can''t report your own message.' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if (select count(*) from public.room_reports r where r.message_id = new.message_id) >= 3 then
    perform set_config('room.internal', 'on', true);
    update public.room_messages set hidden = true, pinned_until = null where id = new.message_id;
    perform set_config('room.internal', 'off', true);
  end if;
  return null;
end $$;
revoke execute on function public.room_reports_check() from public, anon, authenticated;
drop trigger if exists room_reports_before on public.room_reports;
drop trigger if exists room_reports_after on public.room_reports;
create trigger room_reports_before before insert on public.room_reports for each row execute function public.room_reports_check();
create trigger room_reports_after after insert on public.room_reports for each row execute function public.room_reports_check();

/* ---------- for the site owner: reported messages, most reported first (not visible to students) ---------- */
create or replace view public.room_reported with (security_invoker = true) as
  select m.id, m.room, m.name, m.body, m.hidden, m.created_at, count(r.*) as reports,
         string_agg(nullif(r.reason, ''), ' | ') as reasons
  from public.room_messages m join public.room_reports r on r.message_id = m.id
  group by m.id order by reports desc, m.id desc;
revoke all on public.room_reported from anon, authenticated;
