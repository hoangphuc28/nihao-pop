-- NihaoPop v2 Schema: Profiles, SRS Progress, Study History, Learning Paths, Teacher Studio
-- Follows Supabase Postgres Best Practices (RLS on all public tables, TO authenticated/anon,
-- (select auth.uid()) initPlan caching, USING + WITH CHECK on UPDATE, explicit FK indexes).

-- 1. User Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  role text not null default 'student' check (role in ('student', 'teacher')),
  preferences jsonb not null default '{}'::jsonb,
  daily_streak integer not null default 0 check (daily_streak >= 0),
  last_studied_date date,
  today_reviewed integer not null default 0 check (today_reviewed >= 0),
  total_xp integer not null default 0 check (total_xp >= 0),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id);

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- 2. Per-word SM-2 SRS Progress
create table if not exists public.user_word_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  vocab_id text not null,
  status text not null default 'learning' check (status in ('new', 'learning', 'mastered')),
  interval_days integer not null default 0 check (interval_days >= 0),
  ease_factor real not null default 2.5 check (ease_factor between 1.3 and 3.0),
  reps integer not null default 0 check (reps >= 0),
  due_at bigint not null default 0,
  correct_count integer not null default 0 check (correct_count >= 0),
  wrong_count integer not null default 0 check (wrong_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, vocab_id)
);

create index if not exists idx_user_word_progress_due
  on public.user_word_progress (user_id, due_at);

alter table public.user_word_progress enable row level security;

create policy "word_progress_select_own" on public.user_word_progress
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "word_progress_insert_own" on public.user_word_progress
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "word_progress_update_own" on public.user_word_progress
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "word_progress_delete_own" on public.user_word_progress
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 3. Teacher Custom Decks & Lesson Plans
create table if not exists public.teacher_decks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  lesson_notes text not null default '',
  share_code text not null unique,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_teacher_decks_owner
  on public.teacher_decks (owner_id, updated_at desc);

alter table public.teacher_decks enable row level security;

create policy "teacher_decks_select_published_or_own" on public.teacher_decks
  for select to anon, authenticated
  using (is_published = true or (select auth.uid()) = owner_id);

create policy "teacher_decks_insert_own" on public.teacher_decks
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "teacher_decks_update_own" on public.teacher_decks
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "teacher_decks_delete_own" on public.teacher_decks
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- 4. Teacher Deck Vocabulary Items
create table if not exists public.teacher_deck_items (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references public.teacher_decks(id) on delete cascade,
  position integer not null default 0,
  hanzi text not null,
  pinyin text not null,
  tones smallint[] not null default '{}',
  meaning_vi text not null default '',
  meaning_en text not null default '',
  han_viet text,
  example_zh text,
  example_vi text,
  note text
);

create index if not exists idx_teacher_deck_items_deck_pos
  on public.teacher_deck_items (deck_id, position);

alter table public.teacher_deck_items enable row level security;

create policy "teacher_deck_items_select_published_or_own" on public.teacher_deck_items
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.teacher_decks d
      where d.id = deck_id and (d.is_published = true or d.owner_id = (select auth.uid()))
    )
  );

create policy "teacher_deck_items_insert_own" on public.teacher_deck_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.teacher_decks d
      where d.id = deck_id and d.owner_id = (select auth.uid())
    )
  );

create policy "teacher_deck_items_update_own" on public.teacher_deck_items
  for update to authenticated
  using (
    exists (
      select 1 from public.teacher_decks d
      where d.id = deck_id and d.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.teacher_decks d
      where d.id = deck_id and d.owner_id = (select auth.uid())
    )
  );

create policy "teacher_deck_items_delete_own" on public.teacher_deck_items
  for delete to authenticated
  using (
    exists (
      select 1 from public.teacher_decks d
      where d.id = deck_id and d.owner_id = (select auth.uid())
    )
  );

-- 5. Daily Study History Sessions
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null,
  hsk_level smallint,
  deck_id uuid references public.teacher_decks(id) on delete set null,
  items_reviewed integer not null default 0 check (items_reviewed >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  xp_earned integer not null default 0 check (xp_earned >= 0),
  studied_on date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists idx_study_sessions_user_date
  on public.study_sessions (user_id, studied_on desc);

create index if not exists idx_study_sessions_deck_id
  on public.study_sessions (deck_id);

alter table public.study_sessions enable row level security;

create policy "study_sessions_select_own" on public.study_sessions
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "study_sessions_insert_own" on public.study_sessions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- 6. Personal Learning Paths (Roadmap)
create table if not exists public.learning_paths (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  target_hsk smallint not null default 3 check (target_hsk between 1 and 7),
  daily_new_words integer not null default 20 check (daily_new_words between 5 and 100),
  target_date date,
  updated_at timestamptz not null default now()
);

alter table public.learning_paths enable row level security;

create policy "learning_paths_select_own" on public.learning_paths
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "learning_paths_insert_own" on public.learning_paths
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "learning_paths_update_own" on public.learning_paths
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 7. Student Saved / Joined Teacher Decks
create table if not exists public.student_saved_decks (
  user_id uuid not null references auth.users(id) on delete cascade,
  deck_id uuid not null references public.teacher_decks(id) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (user_id, deck_id)
);

create index if not exists idx_student_saved_decks_deck
  on public.student_saved_decks (deck_id);

alter table public.student_saved_decks enable row level security;

create policy "student_saved_decks_select_own" on public.student_saved_decks
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "student_saved_decks_insert_own" on public.student_saved_decks
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "student_saved_decks_delete_own" on public.student_saved_decks
  for delete to authenticated
  using ((select auth.uid()) = user_id);
