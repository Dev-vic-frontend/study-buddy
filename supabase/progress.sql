-- Saved progress that follows a student to any phone: Exam prep, saved scholarships,
-- the CGPA calculator and the study streak. One row per student.
-- Run once in the Supabase SQL editor, after setup.sql. Safe to run again.
-- Row level security means a student can only see and change their own row.

create table if not exists public.user_progress (
  user_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  data       jsonb not null default '{}'::jsonb
             check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 500000),
  updated_at timestamptz not null default now()
);

alter table public.user_progress enable row level security;

drop policy if exists "read own progress" on public.user_progress;
drop policy if exists "add own progress" on public.user_progress;
drop policy if exists "change own progress" on public.user_progress;
drop policy if exists "delete own progress" on public.user_progress;
create policy "read own progress" on public.user_progress for select to authenticated using (user_id = (select auth.uid()));
create policy "add own progress" on public.user_progress for insert to authenticated with check (user_id = (select auth.uid()));
create policy "change own progress" on public.user_progress for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own progress" on public.user_progress for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.user_progress from anon, authenticated;
grant select, insert, delete on public.user_progress to authenticated;
-- Students may change their data, never the owner or the date.
grant update (data) on public.user_progress to authenticated;

-- Keep updated_at current.
create or replace function public.user_progress_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists user_progress_touch on public.user_progress;
create trigger user_progress_touch before insert or update on public.user_progress
  for each row execute function public.user_progress_touch();
