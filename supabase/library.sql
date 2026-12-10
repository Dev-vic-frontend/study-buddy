-- "My study sets": each signed-in student's saved study sets.
-- Run once in the Supabase SQL editor, after setup.sql. Safe to run again.
-- Row level security means a student can only see and change their own rows.

create table if not exists public.study_sets (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  title        text not null check (char_length(title) between 1 and 300),
  pages        int  not null default 0 check (pages between 0 and 10000),
  truncated_at int,
  doc_text     text not null check (char_length(doc_text) <= 420000),
  study        jsonb not null check (pg_column_size(study) <= 1000000),
  progress     jsonb not null default '{}'::jsonb check (pg_column_size(progress) <= 500000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists study_sets_user_recent on public.study_sets (user_id, updated_at desc);

alter table public.study_sets enable row level security;

drop policy if exists "read own sets" on public.study_sets;
drop policy if exists "add own sets" on public.study_sets;
drop policy if exists "change own sets" on public.study_sets;
drop policy if exists "delete own sets" on public.study_sets;
create policy "read own sets" on public.study_sets for select to authenticated using (user_id = (select auth.uid()));
create policy "add own sets" on public.study_sets for insert to authenticated with check (user_id = (select auth.uid()));
create policy "change own sets" on public.study_sets for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own sets" on public.study_sets for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.study_sets from anon, authenticated;
grant select, insert, delete on public.study_sets to authenticated;
-- Students may change their progress, title and study set, never the owner or dates.
grant update (title, study, progress) on public.study_sets to authenticated;

-- Keep updated_at current, and cap each student at 100 saved sets.
create or replace function public.study_sets_touch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.study_sets where user_id = new.user_id) >= 100 then
      raise exception 'You can keep up to 100 study sets. Delete some old ones to save new ones.'
        using errcode = 'P0001';
    end if;
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;

revoke execute on function public.study_sets_touch() from public, anon, authenticated;

drop trigger if exists study_sets_touch on public.study_sets;
create trigger study_sets_touch before insert or update on public.study_sets
  for each row execute function public.study_sets_touch();
