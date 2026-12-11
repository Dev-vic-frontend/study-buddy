-- Quiz challenges (shared on WhatsApp), live quiz battles in course rooms, and lecturer verification.
-- Run once in the Supabase SQL editor, after rooms.sql. Safe to run again.
-- The tables are never read or written directly: everything goes through the functions below,
-- so answers stay secret and every score is worked out by the database.

/* ---------- shared: is this a list of multiple-choice questions? [{ q, o: [4 options], a: 0-3, e? }] ---------- */
create or replace function public.quiz_ok(qs jsonb, lo int, hi int)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(qs) = 'array'
    and jsonb_array_length(qs) between lo and hi
    and pg_column_size(qs) <= 60000
    and not exists (
      select 1 from jsonb_array_elements(qs) q
      where not (
        jsonb_typeof(q -> 'q') = 'string' and char_length(q ->> 'q') between 1 and 1000
        and jsonb_typeof(q -> 'o') = 'array' and jsonb_array_length(q -> 'o') = 4
        and not exists (select 1 from jsonb_array_elements(q -> 'o') o where jsonb_typeof(o) <> 'string' or char_length(o #>> '{}') not between 1 and 400)
        and coalesce(q ->> 'a', '') in ('0', '1', '2', '3')
        and (q -> 'e' is null or (jsonb_typeof(q -> 'e') = 'string' and char_length(q ->> 'e') <= 1500))
      )
    );
$$;

/* ================= 1. Quiz challenges: "I scored 80%. Can you beat me?" ================= */
create table if not exists public.quiz_challenges (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users on delete cascade,
  name       text not null check (char_length(name) between 1 and 30),
  title      text not null check (char_length(title) between 1 and 200),
  questions  jsonb not null,
  score      int not null check (score between 0 and 100),
  created_at timestamptz not null default now()
);
create index if not exists quiz_challenges_user on public.quiz_challenges (user_id, created_at desc);

create table if not exists public.challenge_scores (
  challenge_id uuid not null references public.quiz_challenges on delete cascade,
  player       text not null check (char_length(player) between 1 and 30),
  score        int not null check (score between 0 and 100),
  correct      int not null default 0,
  created_at   timestamptz not null default now()
);
create unique index if not exists challenge_scores_player on public.challenge_scores (challenge_id, lower(player));

alter table public.quiz_challenges enable row level security;
alter table public.challenge_scores enable row level security;
revoke all on public.quiz_challenges from anon, authenticated;
revoke all on public.challenge_scores from anon, authenticated;

/** A display name: trimmed, 1-30 characters, and no links, emails or phone numbers. */
create or replace function public.play_name(n text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v text := btrim(regexp_replace(coalesce(n, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) < 1 or char_length(v) > 30 then
    raise exception 'Type a name of 1 to 30 letters.' using errcode = 'P0001';
  end if;
  if v ~* '(https?:|www\.|\.com|@|[0-9][0-9 ()+-]{7,})' then
    raise exception 'Use a plain name: no links, emails or phone numbers.' using errcode = 'P0001';
  end if;
  return v;
end $$;

/** Makes a challenge from a quiz the student just took. Returns its id (the secret part of the link). */
create or replace function public.challenge_create(p_name text, p_title text, p_questions jsonb, p_score int)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  cid uuid;
  nm text := public.play_name(p_name);
begin
  if me is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  if not public.quiz_ok(p_questions, 1, 20) then raise exception 'This quiz can''t be shared.' using errcode = 'P0001'; end if;
  if p_score is null or p_score not between 0 and 100 then raise exception 'Invalid score.' using errcode = 'P0001'; end if;
  if (select count(*) from public.quiz_challenges c where c.user_id = me and c.created_at > now() - interval '1 day') >= 30 then
    raise exception 'You''ve made 30 challenges today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  insert into public.quiz_challenges (user_id, name, title, questions, score)
    values (me, nm, left(btrim(coalesce(p_title, 'Quiz')), 200), p_questions, p_score)
    returning id into cid;
  insert into public.challenge_scores (challenge_id, player, score, correct)
    values (cid, nm, p_score, round(p_score * jsonb_array_length(p_questions) / 100.0));
  return cid;
end $$;

create or replace function public.challenge_board(cid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', s.player, 'score', s.score) order by s.score desc, s.created_at), '[]')
  from (select * from public.challenge_scores where challenge_id = cid order by score desc, created_at limit 10) s;
$$;

/** The challenge for the play page: the questions without their answers. Works without an account. */
create or replace function public.challenge_get(cid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.quiz_challenges;
begin
  select * into c from public.quiz_challenges where id = cid;
  if not found then raise exception 'This challenge doesn''t exist any more.' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'title', c.title, 'name', c.name, 'score', c.score,
    'questions', (select jsonb_agg(jsonb_build_object('q', q -> 'q', 'o', q -> 'o') order by i) from jsonb_array_elements(c.questions) with ordinality t(q, i)),
    'players', (select count(*) from public.challenge_scores s where s.challenge_id = cid),
    'board', public.challenge_board(cid));
end $$;

/** Marks a player's answers (one pick per question, -1 for none) and keeps their best score. Works without an account. */
create or replace function public.challenge_play(cid uuid, player text, picks int[])
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  c public.quiz_challenges;
  nm text := public.play_name(player);
  n int;
  right_count int := 0;
  pct int;
  i int;
begin
  select * into c from public.quiz_challenges where id = cid;
  if not found then raise exception 'This challenge doesn''t exist any more.' using errcode = 'P0001'; end if;
  n := jsonb_array_length(c.questions);
  if picks is null or coalesce(array_length(picks, 1), 0) <> n then raise exception 'Answer every question first.' using errcode = 'P0001'; end if;
  for i in 0 .. n - 1 loop
    if (c.questions -> i ->> 'a')::int = picks[i + 1] then right_count := right_count + 1; end if;
  end loop;
  pct := round(right_count * 100.0 / n);
  if (select count(*) from public.challenge_scores s where s.challenge_id = cid) < 500 or exists (select 1 from public.challenge_scores s where s.challenge_id = cid and lower(s.player) = lower(nm)) then
    insert into public.challenge_scores (challenge_id, player, score, correct) values (cid, nm, pct, right_count)
      on conflict (challenge_id, lower(player)) do update set score = greatest(public.challenge_scores.score, excluded.score),
        correct = case when excluded.score > public.challenge_scores.score then excluded.correct else public.challenge_scores.correct end;
  end if;
  return jsonb_build_object(
    'correct', right_count, 'n', n, 'score', pct, 'to_beat', c.score, 'name', c.name,
    'answers', (select jsonb_agg(jsonb_build_object('a', (q ->> 'a')::int, 'e', coalesce(q ->> 'e', '')) order by k) from jsonb_array_elements(c.questions) with ordinality t(q, k)),
    'board', public.challenge_board(cid),
    'rank', (select count(*) + 1 from public.challenge_scores s where s.challenge_id = cid and s.score > pct));
end $$;

/* ================= 2. Live quiz battles in course rooms ================= */
create table if not exists public.room_battles (
  id         bigint generated always as identity primary key,
  room       text not null check (char_length(room) between 5 and 120),
  user_id    uuid not null references auth.users on delete cascade,
  name       text not null,
  title      text not null check (char_length(title) between 1 and 200),
  questions  jsonb not null,
  seconds    int not null check (seconds between 10 and 60),
  starts_at  timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists room_battles_room on public.room_battles (room, starts_at desc);

create table if not exists public.battle_players (
  battle_id bigint not null references public.room_battles on delete cascade,
  user_id   uuid not null references auth.users on delete cascade,
  name      text not null,
  score     int not null default 0,
  answers   jsonb not null default '{}',
  joined_at timestamptz not null default now(),
  primary key (battle_id, user_id)
);

alter table public.room_battles enable row level security;
alter table public.battle_players enable row level security;
revoke all on public.room_battles from anon, authenticated;
revoke all on public.battle_players from anon, authenticated;

-- Each question: `seconds` to answer, then 5 seconds showing the right answer.

/** Starts a battle in a room and announces it in the chat. Returns the battle's id. */
create or replace function public.battle_create(p_room text, p_title text, p_questions jsonb, p_seconds int, p_delay int)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  who text;
  bid bigint;
  n int;
begin
  if me is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  select c.name into who from public.chat_names c where c.user_id = me;
  if who is null then raise exception 'Choose a chat name first.' using errcode = 'P0001'; end if;
  if p_room is null or char_length(p_room) not between 5 and 120 then raise exception 'Invalid room.' using errcode = 'P0001'; end if;
  if not public.quiz_ok(p_questions, 3, 15) then raise exception 'A battle needs 3 to 15 quiz questions.' using errcode = 'P0001'; end if;
  if p_seconds is null or p_seconds not between 10 and 60 or p_delay is null or p_delay not between 10 and 900 then
    raise exception 'Invalid battle timing.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.room_battles b where b.user_id = me and b.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'You''ve started 5 battles in the last hour. Take a break and try later.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.room_battles b where b.room = p_room
      and now() < b.starts_at + make_interval(secs => jsonb_array_length(b.questions) * (b.seconds + 5))) then
    raise exception 'A battle is already on in this room. Join that one first!' using errcode = 'P0001';
  end if;
  n := jsonb_array_length(p_questions);
  insert into public.room_battles (room, user_id, name, title, questions, seconds, starts_at)
    values (p_room, me, who, left(btrim(coalesce(p_title, 'Quiz')), 200), p_questions, p_seconds, now() + make_interval(secs => p_delay))
    returning id into bid;
  insert into public.battle_players (battle_id, user_id, name) values (bid, me, who);
  perform set_config('room.internal', 'on', true);
  insert into public.room_messages (room, kind, body, battle_id)
    values (p_room, 'battle', format('⚔️ Quiz battle: %s (%s questions, %s seconds each)', left(btrim(coalesce(p_title, 'Quiz')), 150), n, p_seconds), bid);
  perform set_config('room.internal', 'off', true);
  return bid;
end $$;

create or replace function public.battle_join(b bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  who text;
  bt public.room_battles;
begin
  if me is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  select c.name into who from public.chat_names c where c.user_id = me;
  if who is null then raise exception 'Choose a chat name first.' using errcode = 'P0001'; end if;
  select * into bt from public.room_battles where id = b;
  if not found then raise exception 'This battle doesn''t exist.' using errcode = 'P0001'; end if;
  if now() >= bt.starts_at + make_interval(secs => jsonb_array_length(bt.questions) * (bt.seconds + 5)) then
    raise exception 'This battle has finished.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.battle_players p where p.battle_id = b) >= 300 then
    raise exception 'This battle is full.' using errcode = 'P0001';
  end if;
  insert into public.battle_players (battle_id, user_id, name) values (b, me, who) on conflict do nothing;
end $$;

/** Locks in an answer to the current question. Right and fast earns the most: 500 to 1000 points. */
create or replace function public.battle_answer(b bigint, qi int, choice int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  bt public.room_battles;
  p public.battle_players;
  t numeric;
  per int;
  pts int := 0;
begin
  select * into bt from public.room_battles where id = b;
  if not found then raise exception 'This battle doesn''t exist.' using errcode = 'P0001'; end if;
  per := bt.seconds + 5;
  t := extract(epoch from clock_timestamp() - bt.starts_at);
  if qi is null or qi < 0 or qi >= jsonb_array_length(bt.questions) or t < qi * per or t >= qi * per + bt.seconds + 1 then
    raise exception 'Time''s up for that question.' using errcode = 'P0001';
  end if;
  if choice is null or choice not between 0 and 3 then raise exception 'Pick an answer.' using errcode = 'P0001'; end if;
  select * into p from public.battle_players where battle_id = b and user_id = me for update;
  if not found then raise exception 'Join the battle first.' using errcode = 'P0001'; end if;
  if p.answers ? qi::text then raise exception 'You already answered this one.' using errcode = 'P0001'; end if;
  if (bt.questions -> qi ->> 'a')::int = choice then
    pts := 500 + greatest(0, round(500 * (1 - (t - qi * per) / bt.seconds)));
  end if;
  update public.battle_players
    set score = score + pts, answers = answers || jsonb_build_object(qi::text, jsonb_build_object('c', choice, 'p', pts))
    where battle_id = b and user_id = me;
end $$;

/** Points earned on question qi, kept out of the scores while it's still open (so nobody can tell who got it right). */
create or replace function public.battle_held(answers jsonb, qi int, open boolean)
returns int language sql immutable set search_path = '' as $$
  select case when open and qi >= 0 then coalesce((answers -> (qi::text) ->> 'p')::int, 0) else 0 end;
$$;
revoke execute on function public.battle_held(jsonb, int, boolean) from public, anon, authenticated;

/** Everything the battle screen needs right now; the right answer only once its question is over. */
create or replace function public.battle_state(b bigint)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  bt public.room_battles;
  p public.battle_players;
  n int;
  per int;
  t numeric;
  qi int;
  phase text;
  q jsonb;
begin
  if me is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  select * into bt from public.room_battles where id = b;
  if not found then raise exception 'This battle doesn''t exist.' using errcode = 'P0001'; end if;
  n := jsonb_array_length(bt.questions);
  per := bt.seconds + 5;
  t := extract(epoch from clock_timestamp() - bt.starts_at);
  if t < 0 then phase := 'lobby'; qi := -1;
  elsif t >= n * per then phase := 'done'; qi := n - 1;
  else
    qi := floor(t / per);
    phase := case when t - qi * per < bt.seconds then 'question' else 'reveal' end;
  end if;
  q := case when qi >= 0 then bt.questions -> qi end;
  select * into p from public.battle_players where battle_id = b and user_id = me;
  return jsonb_build_object(
    'now', clock_timestamp(), 'starts_at', bt.starts_at, 'seconds', bt.seconds, 'per', per, 'n', n,
    'title', bt.title, 'host', bt.name, 'host_me', bt.user_id = me, 'room', bt.room, 'phase', phase, 'i', qi,
    'question', case when phase in ('question', 'reveal') then jsonb_build_object('q', q -> 'q', 'o', q -> 'o') end,
    'answer', case when phase = 'reveal' then q -> 'a' end,
    'explanation', case when phase = 'reveal' then coalesce(q ->> 'e', '') end,
    'joined', p.user_id is not null,
    'my_score', coalesce(p.score, 0) - public.battle_held(p.answers, qi, phase = 'question'),
    'my_pick', case when qi >= 0 then p.answers -> (qi::text) -> 'c' end,
    'my_points', case when phase = 'reveal' then p.answers -> (qi::text) -> 'p' end,
    'my_rank', (select count(*) + 1 from public.battle_players x where x.battle_id = b and x.score - public.battle_held(x.answers, qi, phase = 'question') > coalesce(p.score, 0) - public.battle_held(p.answers, qi, phase = 'question')),
    'players', (select count(*) from public.battle_players x where x.battle_id = b),
    'board', (select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'score', s.shown, 'me', s.user_id = me) order by s.shown desc, s.joined_at), '[]')
              from (select x.name, x.user_id, x.joined_at, x.score - public.battle_held(x.answers, qi, phase = 'question') as shown from public.battle_players x
                    where x.battle_id = b order by shown desc, x.joined_at limit 10) s));
end $$;

/* ================= 3. Lecturers ================= */
-- Requests from people whose email can't prove they're a lecturer; the Study Buddy team approves them by hand:
--   insert into public.lecturers (user_id, school, how) select user_id, school, 'admin' from public.lecturer_requests where user_id = '...';
create table if not exists public.lecturer_requests (
  user_id    uuid primary key references auth.users on delete cascade,
  school     text not null default '' check (char_length(school) <= 120),
  note       text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
alter table public.lecturer_requests enable row level security;
drop policy if exists "see own lecturer request" on public.lecturer_requests;
create policy "see own lecturer request" on public.lecturer_requests for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.lecturer_requests from anon, authenticated;
grant select on public.lecturer_requests to authenticated;

/**
 * Verifies a lecturer by their school email: a confirmed address at a Nigerian university domain such as
 * name@unilag.edu.ng (not a student address like 190805001@live.unilag.edu.ng). Anyone else is asked to wait for the team.
 * Returns 'verified' or 'requested'.
 */
create or replace function public.lecturer_claim(p_school text, p_note text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  mail text;
  confirmed timestamptz;
  dom text;
  loc text;
begin
  if me is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.lecturers l where l.user_id = me) then return 'verified'; end if;
  select lower(u.email), u.email_confirmed_at into mail, confirmed from auth.users u where u.id = me;
  dom := split_part(mail, '@', 2);
  loc := split_part(mail, '@', 1);
  if confirmed is not null and dom ~ '^[a-z0-9-]+\.edu\.ng$' and loc !~ '[0-9]{4}' then
    insert into public.lecturers (user_id, school, how) values (me, left(btrim(coalesce(p_school, '')), 120), 'email') on conflict do nothing;
    return 'verified';
  end if;
  insert into public.lecturer_requests (user_id, school, note) values (me, left(btrim(coalesce(p_school, '')), 120), left(btrim(coalesce(p_note, '')), 500))
    on conflict (user_id) do update set school = excluded.school, note = excluded.note, created_at = now();
  return 'requested';
end $$;

/* ---------- who may call what ---------- */
revoke execute on function public.quiz_ok(jsonb, int, int) from public, anon, authenticated;
revoke execute on function public.play_name(text) from public, anon, authenticated;
revoke execute on function public.challenge_board(uuid) from public, anon, authenticated;
revoke execute on function public.challenge_create(text, text, jsonb, int) from public, anon;
revoke execute on function public.challenge_get(uuid) from public;
revoke execute on function public.challenge_play(uuid, text, int[]) from public;
revoke execute on function public.battle_create(text, text, jsonb, int, int) from public, anon;
revoke execute on function public.battle_join(bigint) from public, anon;
revoke execute on function public.battle_answer(bigint, int, int) from public, anon;
revoke execute on function public.battle_state(bigint) from public, anon;
revoke execute on function public.lecturer_claim(text, text) from public, anon;
grant execute on function public.challenge_create(text, text, jsonb, int) to authenticated;
grant execute on function public.challenge_get(uuid) to anon, authenticated;
grant execute on function public.challenge_play(uuid, text, int[]) to anon, authenticated;
grant execute on function public.battle_create(text, text, jsonb, int, int) to authenticated;
grant execute on function public.battle_join(bigint) to authenticated;
grant execute on function public.battle_answer(bigint, int, int) to authenticated;
grant execute on function public.battle_state(bigint) to authenticated;
grant execute on function public.lecturer_claim(text, text) to authenticated;
