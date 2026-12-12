-- Live study battles outside the class chat: one-on-one challenges ("Can you beat your friend in Biology?"),
-- group battles joined with a code, course tags, and weekly leaderboards.
-- Run once in the Supabase SQL editor, after play.sql. Safe to run again.
-- It reuses the live battle tables and clock from play.sql: everyone gets the same questions at the same
-- moment, and a right answer earns 500 to 1,000 points, more the faster it is.

alter table public.room_battles add column if not exists kind text not null default 'room';
alter table public.room_battles add column if not exists code text;
alter table public.room_battles add column if not exists course text not null default '';
alter table public.room_battles add column if not exists waiting boolean not null default false;
alter table public.room_battles drop constraint if exists room_battles_kind;
alter table public.room_battles add constraint room_battles_kind check (kind in ('room', 'duel', 'group'));
alter table public.room_battles drop constraint if exists room_battles_course;
alter table public.room_battles add constraint room_battles_course check (char_length(course) <= 60);
create unique index if not exists room_battles_code on public.room_battles (code) where code is not null;
create index if not exists room_battles_week on public.room_battles (starts_at) where not waiting;
-- class-chat battles belong to the room's course ("UNILAG · CSC 201" → "CSC 201")
update public.room_battles set course = left(split_part(room, ' · ', 2), 60) where kind = 'room' and course = '' and room like '% · %';

/** The course a battle counts towards, written the same way every time: "biology " → "Biology", "csc201" → "CSC 201". */
create or replace function public.battle_course(c text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v text := btrim(regexp_replace(coalesce(c, ''), '\s+', ' ', 'g'));
  m text[];
begin
  m := regexp_match(upper(v), '^([A-Z]{2,5})\s*-?\s*([0-9]{3}[A-Z]?)$');
  if m is not null then return m[1] || ' ' || m[2]; end if;
  if v ~* '(https?:|www\.|@)' then raise exception 'Use a plain course name.' using errcode = 'P0001'; end if;
  return left(initcap(v), 60);
end $$;

/** Six letters and numbers that are easy to read out (no 0/O or 1/I). */
create or replace function public.battle_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v text;
begin
  loop
    v := '';
    for i in 1 .. 6 loop v := v || substr(abc, 1 + floor(random() * 32)::int, 1); end loop;
    exit when not exists (select 1 from public.room_battles b where b.code = v);
  end loop;
  return v;
end $$;

/**
 * Makes a one-on-one ('duel') or group battle that friends join with its code. It waits until the host starts it
 * (a duel starts by itself when the friend joins). Returns { id, code }.
 */
create or replace function public.battle_host(p_kind text, p_title text, p_course text, p_questions jsonb, p_seconds int, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  nm text := public.play_name(p_name);
  cs text := public.battle_course(p_course);
  cd text;
  bid bigint;
begin
  if me is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  if p_kind not in ('duel', 'group') then raise exception 'Invalid battle.' using errcode = 'P0001'; end if;
  if not public.quiz_ok(p_questions, 3, 10) then raise exception 'A battle needs 3 to 10 quiz questions.' using errcode = 'P0001'; end if;
  if p_seconds is null or p_seconds not between 10 and 60 then raise exception 'Invalid battle timing.' using errcode = 'P0001'; end if;
  if (select count(*) from public.room_battles b where b.user_id = me and b.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'You''ve started 10 battles in the last hour. Take a break and try later.' using errcode = 'P0001';
  end if;
  cd := public.battle_code();
  -- a waiting battle's start time is when its invitation runs out (2 hours)
  insert into public.room_battles (room, user_id, name, title, questions, seconds, starts_at, kind, code, course, waiting)
    values ('code:' || cd, me, nm, left(btrim(coalesce(p_title, 'Quiz')), 200), p_questions, p_seconds, now() + interval '2 hours', p_kind, cd, cs, true)
    returning id into bid;
  insert into public.battle_players (battle_id, user_id, name) values (bid, me, nm);
  return jsonb_build_object('id', bid, 'code', cd);
end $$;

/** Joins a battle with its code. Returns the battle's id. A full duel starts 5 seconds later. */
create or replace function public.battle_join_code(p_code text, p_name text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  nm text := public.play_name(p_name);
  bt public.room_battles;
  n int;
begin
  if me is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  select * into bt from public.room_battles where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'No battle has that code. Check the letters and try again.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.battle_players p where p.battle_id = bt.id and p.user_id = me) then return bt.id; end if;
  if not bt.waiting then
    raise exception '%', case when now() < bt.starts_at then 'This battle has already started.' else 'This battle has finished.' end using errcode = 'P0001';
  end if;
  if now() >= bt.starts_at then raise exception 'This invitation has run out. Ask for a new one.' using errcode = 'P0001'; end if;
  select count(*) into n from public.battle_players p where p.battle_id = bt.id;
  if n >= (case when bt.kind = 'duel' then 2 else 50 end) then raise exception 'This battle is full.' using errcode = 'P0001'; end if;
  insert into public.battle_players (battle_id, user_id, name) values (bt.id, me, nm);
  if bt.kind = 'duel' then
    update public.room_battles set waiting = false, starts_at = now() + interval '6 seconds' where id = bt.id;
  end if;
  return bt.id;
end $$;

/** The host starts a group battle (at least 2 players), 6 seconds from now. */
create or replace function public.battle_start(b bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  bt public.room_battles;
begin
  select * into bt from public.room_battles where id = b for update;
  if not found then raise exception 'This battle doesn''t exist.' using errcode = 'P0001'; end if;
  if bt.user_id is distinct from me then raise exception 'Only the person who made the battle can start it.' using errcode = 'P0001'; end if;
  if not bt.waiting then return; end if;
  if (select count(*) from public.battle_players p where p.battle_id = b) < 2 then
    raise exception 'Wait for at least one friend to join.' using errcode = 'P0001';
  end if;
  update public.room_battles set waiting = false, starts_at = now() + interval '6 seconds' where id = b;
end $$;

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
  if bt.waiting then phase := case when t < 0 then 'waiting' else 'expired' end; qi := -1;
  elsif t < 0 then phase := 'lobby'; qi := -1;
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
    'kind', bt.kind, 'course', bt.course, 'code', case when bt.waiting then bt.code end,
    'question', case when phase in ('question', 'reveal') then jsonb_build_object('q', q -> 'q', 'o', q -> 'o') end,
    'answer', case when phase = 'reveal' then q -> 'a' end,
    'explanation', case when phase = 'reveal' then coalesce(q ->> 'e', '') end,
    'joined', p.user_id is not null,
    'my_score', coalesce(p.score, 0) - public.battle_held(p.answers, qi, phase = 'question'),
    'my_pick', case when qi >= 0 then p.answers -> (qi::text) -> 'c' end,
    'my_points', case when phase = 'reveal' then p.answers -> (qi::text) -> 'p' end,
    'my_right', (select count(*) from jsonb_each(coalesce(p.answers, '{}')) a where (a.value ->> 'p')::int > 0 and (phase <> 'question' or a.key <> qi::text)),
    'my_rank', (select count(*) + 1 from public.battle_players x where x.battle_id = b and x.score - public.battle_held(x.answers, qi, phase = 'question') > coalesce(p.score, 0) - public.battle_held(p.answers, qi, phase = 'question')),
    'players', (select count(*) from public.battle_players x where x.battle_id = b),
    'board', (select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'score', s.shown, 'me', s.user_id = me) order by s.shown desc, s.joined_at), '[]')
              from (select x.name, x.user_id, x.joined_at, x.score - public.battle_held(x.answers, qi, phase = 'question') as shown from public.battle_players x
                    where x.battle_id = b order by shown desc, x.joined_at limit 10) s));
end $$;

/**
 * This week's leaderboard (weeks start on Monday, Nigerian time), for every course or just one.
 * Only battles with at least two players count, so nobody climbs by playing alone.
 * Returns { week_start, course, rows: top 20 [{ rank, name, points, battles, wins, me }], me: my row or null, courses: busiest courses this week }.
 */
create or replace function public.battle_leaderboard(p_course text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  wk timestamptz := date_trunc('week', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos';
  cs text := nullif(public.battle_course(p_course), '');
  res jsonb;
begin
  if me is null then raise exception 'Please sign in first.' using errcode = 'P0001'; end if;
  with played as (
    select b.id, b.course, p.user_id, p.name, p.score, p.joined_at,
           rank() over (partition by b.id order by p.score desc) as place,
           count(*) over (partition by b.id) as size
    from public.room_battles b join public.battle_players p on p.battle_id = b.id
    where not b.waiting and b.starts_at >= wk and b.starts_at <= now()
  ), counted as (
    select * from played where size >= 2 and (cs is null or course = cs)
  ), per as (
    select user_id, (array_agg(name order by joined_at desc))[1] as name, sum(score)::bigint as points,
           count(*) as battles, count(*) filter (where place = 1 and score > 0) as wins
    from counted group by user_id
  ), ranked as (
    select *, rank() over (order by points desc, wins desc) as rk from per
  )
  select jsonb_build_object(
    'week_start', wk, 'course', cs,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', rk, 'name', name, 'points', points, 'battles', battles, 'wins', wins, 'me', user_id = me) order by rk, name)
                      from (select * from ranked order by rk, name limit 20) t), '[]'),
    'me', (select jsonb_build_object('rank', rk, 'name', name, 'points', points, 'battles', battles, 'wins', wins, 'me', true) from ranked where user_id = me),
    'courses', coalesce((select jsonb_agg(course order by n desc, course) from (
                  select course, count(distinct id) as n from played where size >= 2 and course <> '' group by course order by n desc, course limit 8) c), '[]'))
  into res;
  return res;
end $$;

/* ---------- who may call what ---------- */
revoke execute on function public.battle_course(text) from public, anon;
revoke execute on function public.battle_code() from public, anon, authenticated;
revoke execute on function public.battle_host(text, text, text, jsonb, int, text) from public, anon;
revoke execute on function public.battle_join_code(text, text) from public, anon;
revoke execute on function public.battle_start(bigint) from public, anon;
revoke execute on function public.battle_state(bigint) from public, anon;
revoke execute on function public.battle_leaderboard(text) from public, anon;
grant execute on function public.battle_course(text) to authenticated;
grant execute on function public.battle_host(text, text, text, jsonb, int, text) to authenticated;
grant execute on function public.battle_join_code(text, text) to authenticated;
grant execute on function public.battle_start(bigint) to authenticated;
grant execute on function public.battle_state(bigint) to authenticated;
grant execute on function public.battle_leaderboard(text) to authenticated;
