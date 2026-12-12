-- Virtual study rooms: friends join a private room with a code and study together, with a shared Pomodoro
-- timer, group flashcards, live quizzes (battles.sql), a group goal, a session chat and a quiet mode.
-- Run once in the Supabase SQL editor, after play.sql and battles.sql. Safe to run again.
-- The tables are never read or written directly: everything goes through the functions below.

create table if not exists public.study_rooms (
  id          bigint generated always as identity primary key,
  code        text not null unique,
  title       text not null check (char_length(title) between 1 and 80),
  host        uuid not null references auth.users on delete cascade,
  -- shared Pomodoro timer: mode 'idle' | 'focus' | 'break', running since started_at for secs seconds
  mode        text not null default 'idle' check (mode in ('idle', 'focus', 'break')),
  started_at  timestamptz,
  secs        int not null default 0,
  focus_min   int not null default 25 check (focus_min between 5 and 90),
  break_min   int not null default 5 check (break_min between 1 and 30),
  sessions    int not null default 0,
  -- group goal: kind 'focus' (shared focus sessions), 'cards' (group flashcards known) or 'custom' (+1 by hand)
  goal_kind   text not null default 'focus' check (goal_kind in ('focus', 'cards', 'custom')),
  goal_text   text not null default '' check (char_length(goal_text) <= 120),
  goal_target int not null default 0 check (goal_target between 0 and 500),
  goal_done   int not null default 0,
  -- group flashcards: everyone sees the same card; whoever taps moves it for the whole room
  deck        jsonb not null default '[]' check (jsonb_typeof(deck) = 'array' and pg_column_size(deck) <= 60000),
  deck_title  text not null default '' check (char_length(deck_title) <= 200),
  card        int not null default 0,
  flipped     boolean not null default false,
  battle_id   bigint references public.room_battles on delete set null,
  created_at  timestamptz not null default now(),
  active_at   timestamptz not null default now()
);

create table if not exists public.study_room_members (
  room_id   bigint not null references public.study_rooms on delete cascade,
  user_id   uuid not null references auth.users on delete cascade,
  name      text not null,
  status    text not null default 'studying' check (status in ('studying', 'quiet')),
  knew      int not null default 0,
  joined_at timestamptz not null default now(),
  seen_at   timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.study_room_messages (
  id         bigint generated always as identity primary key,
  room_id    bigint not null references public.study_rooms on delete cascade,
  user_id    uuid references auth.users on delete set null,
  name       text not null default '',
  kind       text not null default 'msg' check (kind in ('msg', 'sys')),
  body       text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists study_room_messages_room on public.study_room_messages (room_id, id);

alter table public.study_rooms enable row level security;
alter table public.study_room_members enable row level security;
alter table public.study_room_messages enable row level security;
revoke all on public.study_rooms from anon, authenticated;
revoke all on public.study_room_members from anon, authenticated;
revoke all on public.study_room_messages from anon, authenticated;

/* ---------- helpers ---------- */

/** The member row for me in a room; raises if I'm not in it. */
create or replace function public.sroom_me(r bigint)
returns public.study_room_members language plpgsql stable security definer set search_path = '' as $$
declare
  m public.study_room_members;
begin
  if auth.uid() is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  select * into m from public.study_room_members where room_id = r and user_id = auth.uid();
  if not found then raise exception 'Join the study room first.' using errcode = 'P0001'; end if;
  return m;
end $$;

create or replace function public.sroom_note(r bigint, msg text)
returns void language sql security definer set search_path = '' as $$
  insert into public.study_room_messages (room_id, kind, body) values (r, 'sys', left(msg, 500));
  update public.study_rooms set active_at = now() where id = r;
$$;

/* ---------- making and joining ---------- */

/** Makes a study room. Returns { id, code }. */
create or replace function public.sroom_create(p_title text, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  nm text := public.play_name(p_name);
  cd text;
  rid bigint;
begin
  if me is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  if (select count(*) from public.study_rooms s where s.host = me and s.created_at > now() - interval '1 day') >= 10 then
    raise exception 'You''ve made 10 study rooms today. Use one of them, or try again tomorrow.' using errcode = 'P0001';
  end if;
  loop
    cd := public.battle_code();
    exit when not exists (select 1 from public.study_rooms s where s.code = cd);
  end loop;
  insert into public.study_rooms (code, title, host) values (cd, coalesce(nullif(left(btrim(p_title), 80), ''), 'Study room'), me) returning id into rid;
  insert into public.study_room_members (room_id, user_id, name) values (rid, me, nm);
  perform public.sroom_note(rid, format('👋 %s opened the room. Share the code %s with your friends.', nm, cd));
  return jsonb_build_object('id', rid, 'code', cd);
end $$;

/** Joins a study room with its code (or comes back to it). Returns its id. Rooms close after a day with nobody in them. */
create or replace function public.sroom_join(p_code text, p_name text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  nm text := public.play_name(p_name);
  s public.study_rooms;
begin
  if me is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  select * into s from public.study_rooms where code = upper(btrim(coalesce(p_code, '')));
  if not found or s.active_at < now() - interval '1 day' then raise exception 'No open study room has that code.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.study_room_members m where m.room_id = s.id and m.user_id = me) then
    update public.study_room_members set name = nm, seen_at = now() where room_id = s.id and user_id = me;
    return s.id;
  end if;
  if (select count(*) from public.study_room_members m where m.room_id = s.id and m.seen_at > now() - interval '1 minute') >= 12 then
    raise exception 'This study room is full (12 people).' using errcode = 'P0001';
  end if;
  insert into public.study_room_members (room_id, user_id, name) values (s.id, me, nm);
  perform public.sroom_note(s.id, format('👋 %s joined.', nm));
  return s.id;
end $$;

/** Everything the room screen needs, and "I'm still here". Messages after id `since` (0 = the latest 40). */
create or replace function public.sroom_state(r bigint, since bigint)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me public.study_room_members := public.sroom_me(r);
  s public.study_rooms;
begin
  update public.study_room_members set seen_at = now() where room_id = r and user_id = me.user_id;
  select * into s from public.study_rooms where id = r;
  return jsonb_build_object(
    'now', clock_timestamp(), 'id', s.id, 'code', s.code, 'title', s.title, 'host_me', s.host = me.user_id,
    'mode', s.mode, 'started_at', s.started_at, 'secs', s.secs, 'focus_min', s.focus_min, 'break_min', s.break_min, 'sessions', s.sessions,
    'goal', jsonb_build_object('kind', s.goal_kind, 'text', s.goal_text, 'target', s.goal_target, 'done', s.goal_done),
    'deck_title', s.deck_title, 'deck_n', jsonb_array_length(s.deck), 'card', s.card, 'flipped', s.flipped,
    'front', s.deck -> s.card ->> 'f', 'back', case when s.flipped then s.deck -> s.card ->> 'b' end,
    'battle', (select jsonb_build_object('id', b.id, 'code', b.code, 'title', b.title, 'waiting', b.waiting,
                 'over', not b.waiting and now() >= b.starts_at + make_interval(secs => jsonb_array_length(b.questions) * (b.seconds + 5)))
               from public.room_battles b where b.id = s.battle_id),
    'me', jsonb_build_object('name', me.name, 'status', me.status),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'status', m.status, 'knew', m.knew, 'me', m.user_id = me.user_id,
                   'here', m.seen_at > now() - interval '40 seconds') order by m.joined_at), '[]')
                from public.study_room_members m where m.room_id = r and m.seen_at > now() - interval '30 minutes'),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'kind', x.kind, 'body', x.body, 'at', x.created_at, 'me', x.user_id = me.user_id) order by x.id), '[]')
                 from (select * from public.study_room_messages where room_id = r and id > coalesce(since, 0) order by id desc limit 40) x));
end $$;

/* ---------- chat and quiet mode ---------- */

create or replace function public.sroom_say(r bigint, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.study_room_members := public.sroom_me(r);
  v text := btrim(coalesce(p_body, ''));
begin
  if char_length(v) < 1 or char_length(v) > 500 then raise exception 'Messages are 1 to 500 characters.' using errcode = 'P0001'; end if;
  if (select count(*) from public.study_room_messages x where x.room_id = r and x.user_id = me.user_id and x.created_at > now() - interval '1 minute') >= 15 then
    raise exception 'Slow down a little: at most 15 messages a minute.' using errcode = 'P0001';
  end if;
  insert into public.study_room_messages (room_id, user_id, name, body) values (r, me.user_id, me.name, v);
  update public.study_rooms set active_at = now() where id = r;
end $$;

/** 'quiet' hides the chat for me and tells the others I'm heads-down; 'studying' brings it back. */
create or replace function public.sroom_status(r bigint, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.study_room_members := public.sroom_me(r);
begin
  if p_status not in ('studying', 'quiet') then raise exception 'Invalid status.' using errcode = 'P0001'; end if;
  update public.study_room_members set status = p_status where room_id = r and user_id = me.user_id;
end $$;

/* ---------- shared Pomodoro timer ---------- */

/** Anyone in the room can start a focus session or a break, or stop the timer, for everyone. */
create or replace function public.sroom_timer(r bigint, p_mode text, p_focus int, p_break int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.study_room_members := public.sroom_me(r);
  s public.study_rooms;
begin
  if p_mode not in ('idle', 'focus', 'break') then raise exception 'Invalid timer.' using errcode = 'P0001'; end if;
  select * into s from public.study_rooms where id = r for update;
  update public.study_rooms set
    focus_min = coalesce(least(greatest(p_focus, 5), 90), s.focus_min),
    break_min = coalesce(least(greatest(p_break, 1), 30), s.break_min)
    where id = r returning * into s;
  update public.study_rooms set mode = p_mode,
    started_at = case when p_mode = 'idle' then null else now() end,
    secs = case p_mode when 'focus' then s.focus_min * 60 when 'break' then s.break_min * 60 else 0 end
    where id = r;
  perform public.sroom_note(r, case p_mode
    when 'focus' then format('⏱ %s started a %s-minute focus session for everyone. Phones down!', me.name, s.focus_min)
    when 'break' then format('☕ %s started a %s-minute break.', me.name, s.break_min)
    else format('⏹ %s stopped the timer.', me.name) end);
end $$;

/**
 * Called by any screen when the timer runs out (only the first call counts, matched by its start time).
 * A finished focus session counts towards the room (and a 'focus' goal) and starts the break.
 */
create or replace function public.sroom_timer_done(r bigint, p_started timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.study_room_members := public.sroom_me(r);
  s public.study_rooms;
begin
  select * into s from public.study_rooms where id = r for update;
  if s.mode = 'idle' or s.started_at is distinct from p_started or now() < s.started_at + make_interval(secs => s.secs) - interval '2 seconds' then return; end if;
  if s.mode = 'focus' then
    update public.study_rooms set sessions = sessions + 1, mode = 'break', started_at = now(), secs = break_min * 60,
      goal_done = goal_done + case when goal_kind = 'focus' then 1 else 0 end where id = r;
    perform public.sroom_note(r, format('🎉 Focus session done, well done everyone! %s-minute break.', s.break_min));
  else
    update public.study_rooms set mode = 'idle', started_at = null, secs = 0 where id = r;
    perform public.sroom_note(r, '🔔 Break over. Ready for the next focus session?');
  end if;
end $$;

/* ---------- group goal ---------- */

create or replace function public.sroom_goal(r bigint, p_kind text, p_text text, p_target int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.study_room_members := public.sroom_me(r);
begin
  if p_kind not in ('focus', 'cards', 'custom') then raise exception 'Invalid goal.' using errcode = 'P0001'; end if;
  if p_target is null or p_target not between 1 and 500 then raise exception 'Pick a target from 1 to 500.' using errcode = 'P0001'; end if;
  update public.study_rooms set goal_kind = p_kind, goal_text = left(btrim(coalesce(p_text, '')), 120), goal_target = p_target, goal_done = 0 where id = r;
  perform public.sroom_note(r, format('🎯 %s set the group goal: %s.', me.name, coalesce(nullif(left(btrim(p_text), 120), ''), 'study together')));
end $$;

/** +1 on a 'custom' goal ("We finished a chapter"). */
create or replace function public.sroom_goal_add(r bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.study_room_members := public.sroom_me(r);
  s public.study_rooms;
begin
  select * into s from public.study_rooms where id = r for update;
  if s.goal_kind <> 'custom' or s.goal_target = 0 then return; end if;
  update public.study_rooms set goal_done = goal_done + 1 where id = r;
  if s.goal_done + 1 = s.goal_target then perform public.sroom_note(r, '🏆 Group goal reached! Amazing teamwork.');
  else perform public.sroom_note(r, format('✅ %s ticked the goal (%s of %s).', me.name, s.goal_done + 1, s.goal_target)); end if;
end $$;

/* ---------- group flashcards ---------- */

/** Shares flashcards with the room: [{ f: front, b: back }], 1 to 60 cards. Everyone starts at card 1. */
create or replace function public.sroom_deck(r bigint, p_title text, p_cards jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.study_room_members := public.sroom_me(r);
begin
  if jsonb_typeof(p_cards) <> 'array' or jsonb_array_length(p_cards) not between 1 and 60 or pg_column_size(p_cards) > 60000
     or exists (select 1 from jsonb_array_elements(p_cards) c where jsonb_typeof(c -> 'f') <> 'string' or jsonb_typeof(c -> 'b') <> 'string'
                or char_length(c ->> 'f') not between 1 and 600 or char_length(c ->> 'b') not between 1 and 1200) then
    raise exception 'Those flashcards can''t be shared.' using errcode = 'P0001';
  end if;
  update public.study_rooms set deck = p_cards, deck_title = left(btrim(coalesce(p_title, '')), 200), card = 0, flipped = false where id = r;
  update public.study_room_members set knew = 0 where room_id = r;
  perform public.sroom_note(r, format('🃏 %s shared %s flashcards from “%s”. Let''s go through them together!', me.name, jsonb_array_length(p_cards), left(btrim(coalesce(p_title, 'a study set')), 100)));
end $$;

/** Moves the room's card: 'flip', 'next', 'prev'. With 'next', p_knew says whether I knew it (counts for a 'cards' goal). */
create or replace function public.sroom_card(r bigint, p_action text, p_at int, p_knew boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.study_room_members := public.sroom_me(r);
  s public.study_rooms;
  n int;
begin
  select * into s from public.study_rooms where id = r for update;
  n := jsonb_array_length(s.deck);
  if n = 0 or p_at is distinct from s.card then return; end if; -- someone else moved it first
  if p_action = 'flip' then update public.study_rooms set flipped = not flipped where id = r;
  elsif p_action = 'prev' then update public.study_rooms set card = greatest(card - 1, 0), flipped = false where id = r;
  elsif p_action = 'next' then
    if p_knew then
      update public.study_room_members set knew = knew + 1 where room_id = r and user_id = me.user_id;
      update public.study_rooms set goal_done = goal_done + case when goal_kind = 'cards' then 1 else 0 end where id = r;
    end if;
    if s.card + 1 >= n then
      update public.study_rooms set card = 0, flipped = false where id = r;
      perform public.sroom_note(r, format('🎉 The room finished all %s flashcards! Going round again.', n));
    else
      update public.study_rooms set card = card + 1, flipped = false where id = r;
    end if;
  else raise exception 'Invalid action.' using errcode = 'P0001';
  end if;
  update public.study_rooms set active_at = now() where id = r;
end $$;

/* ---------- live quizzes ---------- */

/** Links a group battle (made with battle_host) to the room, so everyone sees "Live quiz: join". */
create or replace function public.sroom_quiz(r bigint, b bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.study_room_members := public.sroom_me(r);
  bt public.room_battles;
begin
  select * into bt from public.room_battles where id = b;
  if not found or bt.user_id <> me.user_id or bt.kind <> 'group' then raise exception 'Invalid quiz.' using errcode = 'P0001'; end if;
  update public.study_rooms set battle_id = b where id = r;
  perform public.sroom_note(r, format('⚔️ %s started a live quiz: %s. Tap Join to play!', me.name, left(bt.title, 100)));
end $$;

/* ---------- who may call what ---------- */
revoke execute on function public.sroom_me(bigint) from public, anon, authenticated;
revoke execute on function public.sroom_note(bigint, text) from public, anon, authenticated;
revoke execute on function public.sroom_create(text, text) from public, anon;
revoke execute on function public.sroom_join(text, text) from public, anon;
revoke execute on function public.sroom_state(bigint, bigint) from public, anon;
revoke execute on function public.sroom_say(bigint, text) from public, anon;
revoke execute on function public.sroom_status(bigint, text) from public, anon;
revoke execute on function public.sroom_timer(bigint, text, int, int) from public, anon;
revoke execute on function public.sroom_timer_done(bigint, timestamptz) from public, anon;
revoke execute on function public.sroom_goal(bigint, text, text, int) from public, anon;
revoke execute on function public.sroom_goal_add(bigint) from public, anon;
revoke execute on function public.sroom_deck(bigint, text, jsonb) from public, anon;
revoke execute on function public.sroom_card(bigint, text, int, boolean) from public, anon;
revoke execute on function public.sroom_quiz(bigint, bigint) from public, anon;
grant execute on function public.sroom_create(text, text) to authenticated;
grant execute on function public.sroom_join(text, text) to authenticated;
grant execute on function public.sroom_state(bigint, bigint) to authenticated;
grant execute on function public.sroom_say(bigint, text) to authenticated;
grant execute on function public.sroom_status(bigint, text) to authenticated;
grant execute on function public.sroom_timer(bigint, text, int, int) to authenticated;
grant execute on function public.sroom_timer_done(bigint, timestamptz) to authenticated;
grant execute on function public.sroom_goal(bigint, text, text, int) to authenticated;
grant execute on function public.sroom_goal_add(bigint) to authenticated;
grant execute on function public.sroom_deck(bigint, text, jsonb) to authenticated;
grant execute on function public.sroom_card(bigint, text, int, boolean) to authenticated;
grant execute on function public.sroom_quiz(bigint, bigint) to authenticated;
