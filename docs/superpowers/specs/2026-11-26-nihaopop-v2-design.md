# NihaoPop v2 — Design Specification (Phase 1 + Phase 2)

Date: 2026-11-26
Status: Draft (pending user approval)
Builds on: [2026-11-26-nihaopop-design.md](file:///d:/Projects/NihaoPop/docs/superpowers/specs/2026-11-26-nihaopop-design.md)

## 1. Intent & Why

After trying NihaoPop v1 locally, four high-impact needs emerged to turn NihaoPop into a complete, modern Chinese learning platform for both self-learners and teachers:

1. **Eliminate Vietnamese/English language mixing** (currently HSK 3–6 mixes single-char Vietnamese glosses with multi-char English fallbacks inside the same quiz question).
2. **Upgrade vocabulary to the latest HSK 3.0 standard (Bands 1–9, ~10,969 words)** instead of legacy HSK 2.0 (4,991 words).
3. **Fast Google Sign-In + Cloud Sync + Personal Learning Roadmap & Study History** so learners never lose progress and can plan their HSK journey across devices.
4. **Teacher Studio (Custom Decks, Lesson Plans & Student Sharing)** so teachers can author custom vocabulary sets/lessons (manually, picked from HSK 3.0, or bulk CSV paste) and share a short code/link for students to study immediately across all 5 modes.

Everything preserves NihaoPop's bright, mature-friendly 2.5D tactile study-workspace DNA and 1–2 click speed.

---

## 2. Phase 1 — HSK 3.0 (10,969 Words) & 100% Vietnamese Language Consistency

### 2.1 Upgrade Vocabulary Dataset to HSK 3.0 (Bands 1–6 & 7–9)
- **Type Update (`src/data/types.ts`)**:
  - `HskLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7` (where `7` represents the official **HSK 7–9** advanced band; displayed as `HSK 7–9` in UI pills).
- **Upstream Sources (`scripts/build-hsk-data.mjs`)**:
  1. `drkameleon/complete-hsk-vocabulary` (`complete.json`): extract HSK 3.0 levels `new-1` through `new-7`:
     - HSK 1: **506** words
     - HSK 2: **750** words
     - HSK 3: **953** words
     - HSK 4: **972** words
     - HSK 5: **1,059** words
     - HSK 6: **1,123** words
     - HSK 7–9 (`new-7`): **5,606** words
     - **Total: ~10,969 words**
  2. **`ph0ngp/CVDICT` (`CVDICT.u8`, 122,000+ Chinese–Vietnamese entries)**: primary source for natural Vietnamese meanings (`meaningVi`) across all 10,969 HSK 3.0 words (matched by `hanzi + normalized pinyin`, then fallback by `hanzi`).
  3. **`scripts/data/hsk12-vi-overlay.json`**: highest-priority curated Vietnamese overrides for core beginner words.
  4. **`binhbuithithanh/hanzi-sino-vietnamese`**: Sino-Vietnamese (`hanViet`) character readings + single-character Vietnamese fallback when CVDICT has no entry.
- **Output Chunks**:
  - `public/data/hsk-manifest.json` (with `standard: 'hsk-3.0'`, counts for levels `1..7`, total ~10,969).
  - `public/data/hsk-1.json` … `public/data/hsk-7.json`.
  - **PWA Caching**: precache `hsk-1..6.json` for instant offline access; cache `hsk-7.json` (5,606 words) via Workbox `CacheFirst` runtime caching so initial app install stays fast.

### 2.2 Eliminate Mixed Vietnamese/English Bug (Two-Layer Guarantee)
- **Layer 1 (Data):** With `CVDICT.u8` + `hsk12-vi-overlay.json` + `hanzi-sino-vietnamese`, >95% of all 10,969 HSK 3.0 words receive genuine Vietnamese `meaningVi` (and 100% of HSK 1–3).
- **Layer 2 (UI / Generator Language Lock):**
  - `hasMeaningForLang(entry, lang)`: checks whether `entry.meaningVi` exists when `lang === 'vi'` (always `true` for `lang === 'en'`).
  - In **Quick Quiz (`generateQuizQuestions`)** and **Pop Match (`generateMatchBoard`)**: when `lang === 'vi'`, strictly filter target + distractor pools to entries that have `meaningVi` (falling back to English for the *entire* question only if fewer than 4 Vietnamese-glossed entries exist in a custom deck). **Result: zero mixed VI + EN options ever appear on the same screen.**

---

## 3. Phase 2 — Google Auth, Cloud Sync, Learning Roadmap & Teacher Studio (Supabase)

### 3.1 Authentication & Guest-First Architecture
- **Provider:** Dedicated Supabase project (`nihaopop`, region `ap-southeast-1`) using `@supabase/supabase-js` with publishable/anon key (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
- **Auth Methods:**
  - **1-click Google Sign-In** (`supabase.auth.signInWithOAuth({ provider: 'google' })`).
  - **Email Magic Link** fallback (useful for local dev or users without Google).
  - **Guest Mode (Zero Friction):** Unauthenticated visitors can still use all 5 HSK 3.0 modes locally via `localStorage`.
- **Automatic Local → Cloud Merge on First Sign-In:**
  - When a Guest signs in, existing `nihaopop_progress_v1` cards, streak, and XP are merged into Supabase using last-write-wins / max-progress merge (never wiping local progress).
  - Subsequent reviews write optimistically to local state + debounced upsert to Supabase (`user_word_progress`, `profiles`, `study_sessions`).

### 3.2 Postgres Schema & Row-Level Security (Supabase Best Practices)
All tables live in `public`, have **RLS enabled**, and follow `TO authenticated` + `(select auth.uid()) = user_id` (with both `USING` and `WITH CHECK` on `UPDATE`, never using `user_metadata` for authorization, and proper indexes on foreign keys & lookup columns):

1. **`public.profiles`**
   - `id uuid primary key references auth.users(id) on delete cascade`
   - `display_name text`, `avatar_url text`, `role text not null default 'student' check (role in ('student', 'teacher'))`
   - `preferences jsonb not null default '{}'::jsonb`
   - `daily_streak int not null default 0`, `last_studied_date date`, `today_reviewed int not null default 0`, `total_xp int not null default 0`
   - `updated_at timestamptz not null default now()`
2. **`public.user_word_progress`**
   - `user_id uuid not null references auth.users(id) on delete cascade`
   - `vocab_id text not null`
   - `status text not null check (status in ('new', 'learning', 'mastered'))`
   - `interval_days int not null default 0`, `ease_factor real not null default 2.5`, `reps int not null default 0`, `due_at bigint not null default 0`
   - `correct_count int not null default 0`, `wrong_count int not null default 0`, `updated_at timestamptz not null default now()`
   - Primary key `(user_id, vocab_id)`; index `(user_id, due_at)`.
3. **`public.study_sessions`** (for Study History & 14-day Activity Chart)
   - `id uuid primary key default gen_random_uuid()`
   - `user_id uuid not null references auth.users(id) on delete cascade`
   - `mode text not null`, `hsk_level smallint`, `deck_id uuid references public.teacher_decks(id) on delete set null`
   - `items_reviewed int not null default 0`, `correct_count int not null default 0`, `xp_earned int not null default 0`
   - `studied_on date not null default current_date`, `created_at timestamptz not null default now()`
   - Index `(user_id, studied_on desc)`.
4. **`public.learning_paths`** (Personal Study Roadmap)
   - `id uuid primary key default gen_random_uuid()`
   - `user_id uuid not null unique references auth.users(id) on delete cascade`
   - `target_hsk smallint not null check (target_hsk between 1 and 7)`
   - `daily_new_words int not null default 20 check (daily_new_words between 5 and 100)`
   - `target_date date`
   - `updated_at timestamptz not null default now()`
5. **`public.teacher_decks`** (Teacher Custom Decks & Lesson Plans)
   - `id uuid primary key default gen_random_uuid()`
   - `owner_id uuid not null references auth.users(id) on delete cascade`
   - `title text not null`, `description text default ''`, `lesson_notes text default ''`
   - `share_code text not null unique` (e.g. `NP-8X2K9`)
   - `is_published boolean not null default true`
   - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
   - Indexes on `(owner_id, updated_at desc)` and `share_code`.
   - RLS: Owner has full CRUD (`(select auth.uid()) = owner_id`); `anon` and `authenticated` can `SELECT` rows where `is_published = true` so any student with the link/code can open and study it.
6. **`public.teacher_deck_items`**
   - `id uuid primary key default gen_random_uuid()`
   - `deck_id uuid not null references public.teacher_decks(id) on delete cascade`
   - `position int not null default 0`
   - `hanzi text not null`, `pinyin text not null`, `tones smallint[] not null default '{}'`
   - `meaning_vi text not null default ''`, `meaning_en text not null default ''`, `han_viet text`
   - `example_zh text`, `example_vi text`, `note text`
   - Index `(deck_id, position)`.
   - RLS: Owner of parent deck has full CRUD; `anon` & `authenticated` can `SELECT` items belonging to a published deck.
7. **`public.student_saved_decks`**
   - `user_id uuid not null references auth.users(id) on delete cascade`
   - `deck_id uuid not null references public.teacher_decks(id) on delete cascade`
   - `saved_at timestamptz not null default now()`
   - Primary key `(user_id, deck_id)`.

### 3.3 New UX Surfaces (1–2 Clicks, Full-Screen)
1. **Top Bar Update:**
   - HSK pills expand cleanly to **HSK 1 | 2 | 3 | 4 | 5 | 6 | 7–9** (plus an active **Custom Deck pill** when studying a Teacher Deck, with a 1-click `×` to return to HSK!).
2. **Account Widget (Sidebar Footer / Mobile Header):**
   - Signed out: compact Coral/White 2.5D **"Đăng nhập Google"** button (opens clean Auth modal with Google OAuth + Email Magic Link).
   - Signed in: avatar + display name + live sync badge + Sign Out option.
3. **New Mode: Lộ trình & Lịch sử (`roadmap`)**
   - 2-click Roadmap builder: pick Target HSK (`1` → `7–9`) + Daily New Words (`10 / 20 / 30 / 50`) → computes remaining words, estimated completion date, per-HSK mastery progress bars, and a 14-day study activity bar chart + recent study sessions list.
   - Works locally for Guests too, and syncs to Supabase when signed in.
4. **New Mode: Giáo viên / Bộ từ riêng (`teacher`)**
   - **My Decks tab**: Create / Edit / Delete custom decks (Title, Description, Lesson Notes), plus **"Nhập mã lớp"** input to open any shared deck.
   - **3 Fast Ways to Add Vocabulary**:
     1. Manual form (Hanzi, Pinyin — auto-extracts tones!, Vietnamese meaning, Example sentence, Teacher note).
     2. **Quick-Pick from HSK 3.0**: live search across 10,969 HSK words, 1 click `+` to add to deck.
     3. **Bulk Paste (CSV / lines)**: paste `你好, nǐ hǎo, xin chào` lines → preview & import in 1 click.
   - **1-Click Share & Study**:
     - Copy shareable link (`/?deck=NP-XXXXXX`) or short code `NP-XXXXXX`.
     - Opening a shared deck shows the **Lesson Plan / Notes** + word list + giant **"Học bộ này ngay"** CTA — which activates that deck as the current study source across **all 5 modes** (SRS Flashcards, Quick Quiz & Pop Match, Listening & Tones, Stroke Writing, Dictionary)!
   - Works in local preview mode even before signing in (saved in `localStorage`), and syncs + publishes shareable links via Supabase once signed in.

---

## 4. Non-Goals & External Setup Notes
- **Google OAuth Credentials:** Creating the Supabase project and database migrations can be automated via Supabase MCP, but enabling **Google OAuth** requires the user to paste a Google Cloud OAuth Client ID & Secret into Supabase Dashboard → Auth → Providers → Google (we will also support Email Magic Link out of the box so auth works immediately even before Google keys are pasted).
- **No paid teacher billing / multi-school admin hierarchy** in v2 — any signed-in user can author & share decks immediately.
