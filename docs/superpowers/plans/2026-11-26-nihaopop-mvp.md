# NihaoPop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **NihaoPop**, a fast, offline-first, full-screen HSK 1–6 Mandarin Chinese learning PWA with MathPop's tactile 2.5D UI DNA (toned down into a bright, modern study workspace) and 5 1-click learning/play modes.

**Architecture:** Vite + React 19 + TypeScript + Tailwind CSS v4 SPA/PWA. A build-time Node script merges `drkameleon/complete-hsk-vocabulary` + `binhbuithithanh/hanzi-sino-vietnamese` + a curated HSK 1–2 Vietnamese overlay into 6 lazy-loaded static JSON chunks (`public/data/hsk-1.json` … `hsk-6.json`). Client state (SM-2 SRS cards, daily streak, XP, preferences) lives in `localStorage` under `nihaopop_progress_v1`; all 5 modes share a persistent full-screen workspace shell (desktop left sidebar + top HSK 1–6 switcher; mobile top strip + 5-tab bottom bar).

**Tech Stack:** Vite 8, React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), `framer-motion`, `lucide-react`, `hanzi-writer`, `vite-plugin-pwa`, Vitest, `@testing-library/react`, jsdom.

**Spec:** [2026-11-26-nihaopop-design.md](file:///d:/Projects/NihaoPop/docs/superpowers/specs/2026-11-26-nihaopop-design.md)

## Global Constraints

- **Brand & Icons:** Wordmark `Nihao` (`#1E293B`) + `Pop` (gradient `#FF5A5F` → `#FF7A59` → `#F59E0B`) in `Baloo 2` ExtraBold. `icon-192.svg` & `icon-512.svg` use `viewBox="0 0 192 192"`, `rx="42"`, 2.5D bevel base offset ~8–10px (`#C2410C`), Coral face (`#FF7A59`→`#FF5A5F`), glossy top highlight (white 45%→0%), inner 2.5D tile with Hanzi **好** + Mint sparkle.
- **Typography:** `Baloo 2` (600, 700, 800) for display/buttons; `Nunito` (600, 700, 800, 900) for UI/body; `Noto Sans SC` (500, 700) for Hanzi.
- **Color Palette:** Clean light canvas `#F4F7FF` with subtle pastel washes + faint `28px × 28px` dot grid (NO cartoon hills/clouds/floating toy clutter). 5 \*Pop accents: Coral `#FF7A59`/`#EA580C`, Sunny `#FBBF24`/`#D97706`, Mint `#10B981`/`#059669`, Sky `#38BDF8`/`#0284C7`, Lavender `#8B5CF6`/`#6D28D9`. Tone colors: T1 `#EF4444`, T2 `#D97706`, T3 `#059669`, T4 `#0284C7`, T5 `#64748B`.
- **UI Primitives & Motion:** `Button25D` (`rounded-2xl border-2 border-b-[5px]`, `inset 0 2px 0 rgba(255,255,255,0.45)`, `active:translate-y-[3px] active:border-b-2`), `Card25D` (`rounded-3xl bg-white/95 backdrop-blur-md border-2 border-b-[6px]`), `framer-motion` spring `{ stiffness: 320, damping: 24 }`.
- **1–2 Click Speed:** Persistent navigation to all 5 modes (`study`, `quiz`, `tones`, `writing`, `dictionary`) and top-bar HSK 1–6 pills; `SplashScreen` bypassed within the same browser session (`sessionStorage`).
- **Bilingual:** Full Vietnamese (`vi`) + English (`en`) UI copy via `src/i18n/`.

## Review Focus

1. **Corrupted `localStorage` (`nihaopop_progress_v1`)** → `loadProgress()` must catch parse/schema errors and return clean defaults without crashing (tested in Task 4).
2. **Missing `speechSynthesis` or absent `zh-CN` voice** → `ttsEngine` must degrade gracefully without throwing and report unavailability for UI toast feedback (tested in Task 3).
3. **Tone sandhi (`3+3`, `不`/`一` shifts) & neutral tone (Tone 5) in Tone Trainer** → `isToneTrainerEligible` must exclude them so `zh-CN` TTS always matches graded tones (tested in Task 7).
4. **HSK 3–6 compounds without curated `meaningVi`** → `getDisplayMeaning(entry, 'vi')` must fall back to `meaningEn` cleanly (paired with `hanViet`) and never concatenate literal character glosses (tested in Task 2).
5. **`hanzi-writer` offline/load error or rapid character switching** → `WritingScreen` must clear/destroy previous canvas containers and render an offline/retry state cleanly (tested in Task 7).

---

## File Structure Map

```
d:\Projects\NihaoPop\
├── index.html, package.json, tsconfig.json, vite.config.ts, .gitignore
├── public/
│   ├── icon-192.svg, icon-512.svg
│   └── data/ (generated: hsk-manifest.json, hsk-1.json .. hsk-6.json)
├── scripts/
│   ├── build-hsk-data.mjs
│   └── data/hsk12-vi-overlay.json
└── src/
    ├── main.tsx, App.tsx, index.css
    ├── test/setup.ts
    ├── data/ (types.ts, vocabLoader.ts)
    ├── i18n/ (index.ts, vi.json, en.json)
    ├── audio/ (soundEngine.ts, ttsEngine.ts)
    ├── engine/ (srs.ts, quizGenerator.ts, toneFilter.ts, dictionarySearch.ts)
    ├── storage/ (progressStore.ts)
    ├── components/ (Button25D.tsx, Card25D.tsx, TonePinyin.tsx, SplashScreen.tsx, WorkspaceShell.tsx)
    └── features/
        ├── study/StudyScreen.tsx
        ├── quiz/QuizScreen.tsx
        ├── tones/TonesScreen.tsx
        ├── writing/WritingScreen.tsx
        └── dictionary/DictionaryScreen.tsx
```

---

### Task 1: Project Scaffold, Brand Icons & Core 2.5D UI Primitives

**Files:**
- Create: `.gitignore`, `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/index.css`, `src/test/setup.ts`
- Create: `public/icon-192.svg`, `public/icon-512.svg`
- Create: `src/components/Button25D.tsx`, `src/components/Card25D.tsx`, `src/components/TonePinyin.tsx`, `src/components/SplashScreen.tsx`
- Test: `src/components/__tests__/primitives.test.tsx`

**Interfaces:**
- Consumes: none (foundation task)
- Produces:
  - `Button25D({ color, size, fullWidth, ...buttonProps })` (`color`: `'coral' | 'sunny' | 'mint' | 'sky' | 'lavender' | 'slate' | 'white'`)
  - `Card25D({ children, className })`
  - `TonePinyin({ pinyin, tones, colored, className })`
  - `SplashScreen({ lang, onStart, initialReady })`

- [ ] **Step 1: Initialize git repo and scaffold Vite + React + Tailwind v4 + Vitest config**
  - Run `git init` in `d:\Projects\NihaoPop`.
  - Create `.gitignore`, `package.json` (matching MathPop's dependencies + `hanzi-writer`), `tsconfig.json`, `vite.config.ts` (with `VitePWA` manifest for `NihaoPop`, `theme_color: '#FF7A59'`, precaching `data/*.json`), `index.html` (loading `Baloo 2`, `Nunito`, `Noto Sans SC`), `src/index.css` (`.bevel-25d`, `.card-25d`, `.study-canvas` with `#F4F7FF` + subtle radial washes + `28px × 28px` dot grid, `.font-hanzi`), and `src/test/setup.ts` (`@testing-library/jest-dom`).
  - Run `npm install` and verify exit code 0.

- [ ] **Step 2: Create 2.5D Coral/Sunny SVG icons (`public/icon-192.svg` & `public/icon-512.svg`)**
  - Implement `viewBox="0 0 192 192"` with `rx="42"`, 2.5D `#C2410C` bevel base offset 10px down, Coral gradient face, white 45%→0% glossy highlight, inner Sunny 2.5D mini-tile with bold **好**, Mint sparkle badge, and subtle tone-mark pill.

- [ ] **Step 3: Write failing tests for core UI primitives in `src/components/__tests__/primitives.test.tsx`**
  - Test `Button25D` renders tactile classes (`border-b-[5px]`, `rounded-2xl`) and fires `onClick`.
  - Test `Card25D` renders children inside `rounded-3xl` container.
  - Test `TonePinyin` renders each syllable with the spec's tone color class when `colored={true}` (T1 `#EF4444`, T2 `#D97706`, T3 `#059669`, T4 `#0284C7`, T5 `#64748B`) and neutral slate when `colored={false}`.
  - Test `SplashScreen` with `initialReady={true}` shows `Nihao` + `Pop`, progress 100%, and invokes `onStart` on button click.

- [ ] **Step 4: Run test to verify it fails**
  - Run: `npx vitest run src/components/__tests__/primitives.test.tsx`
  - Expected: FAIL (module not found).

- [ ] **Step 5: Implement `Button25D.tsx`, `Card25D.tsx`, `TonePinyin.tsx`, and `SplashScreen.tsx`**
  - `SplashScreen` uses MathPop's hero card structure with Coral-Sunny wordmark gradient, amber-100 tagline pill, Coral→Sunny→Mint progress bar, and Mint `Button25D` Start CTA (fast ~0.6s ramp).

- [ ] **Step 6: Run tests and verify pass**
  - Run: `npx vitest run src/components/__tests__/primitives.test.tsx`
  - Expected: PASS (all tests green).

- [ ] **Step 7: Commit**
  - `git add -A && git commit -m "feat: scaffold NihaoPop with 2.5D primitives and brand icons"`

---

### Task 2: HSK 1–6 Data Pipeline, Curated HSK 1–2 Vietnamese Overlay & Vocab Loader

**Files:**
- Create: `src/data/types.ts`
- Create: `scripts/data/hsk12-vi-overlay.json`
- Create: `scripts/build-hsk-data.mjs`
- Create (generated): `public/data/hsk-manifest.json`, `public/data/hsk-1.json` … `public/data/hsk-6.json`
- Create: `src/data/vocabLoader.ts`
- Test: `src/data/__tests__/vocabLoader.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `HskLevel = 1 | 2 | 3 | 4 | 5 | 6`
  - `StudyMode = 'study' | 'quiz' | 'tones' | 'writing' | 'dictionary'`
  - `VocabEntry` (exact shape from Spec §6)
  - `HskManifest`: `{ levels: Record<HskLevel, { count: number; file: string }>; totalWords: number }`
  - `loadHskLevel(level: HskLevel): Promise<VocabEntry[]>`
  - `loadAllHskLevels(): Promise<VocabEntry[]>`
  - `getDisplayMeaning(entry: VocabEntry, lang: 'vi' | 'en'): string`
  - `clearVocabCache(): void`

- [ ] **Step 1: Define core domain types in `src/data/types.ts`**
  - Export `HskLevel`, `StudyMode`, `ToneNumber`, `VocabEntry`, `HskManifest`, `Lang`.

- [ ] **Step 2: Author `scripts/data/hsk12-vi-overlay.json` and `scripts/build-hsk-data.mjs`**
  - `hsk12-vi-overlay.json`: map of HSK 1–2 `hanzi` → `{ meaningVi: string, hanViet?: string }` covering all ~300 HSK 1–2 words with natural Vietnamese meanings.
  - `build-hsk-data.mjs`: fetches `complete.json` from `drkameleon/complete-hsk-vocabulary` and `by-level/hsk1..6.json` from `binhbuithithanh/hanzi-sino-vietnamese`, extracts HSK 2.0 levels 1–6 (`old-1`..`old-6`), parses per-syllable `tones: number[]` and `pinyinPlain`, attaches `hanViet` (joined uppercase for compounds), attaches `meaningVi` ONLY from `hsk12-vi-overlay.json` or verified single-character entries (never concatenating compound meanings), and writes `public/data/hsk-1.json`..`hsk-6.json` + `public/data/hsk-manifest.json`.
  - Run `node scripts/build-hsk-data.mjs` and verify `public/data/hsk-manifest.json` reports ~5,000 total words across levels 1–6 and every HSK 1–2 word has `meaningVi`.

- [ ] **Step 3: Write failing tests in `src/data/__tests__/vocabLoader.test.ts`**
  - Test `loadHskLevel(1)` fetches `/data/hsk-1.json` once and caches subsequent calls.
  - Test `loadAllHskLevels()` fetches levels 1–6 and merges them.
  - Test `getDisplayMeaning(entry, 'vi')` returns `meaningVi` when present, and falls back cleanly to `meaningEn.slice(0, 2).join('; ')` for HSK 3–6 compounds without `meaningVi` (Review Focus #4).
  - Test `getDisplayMeaning(entry, 'en')` always returns `meaningEn`.

- [ ] **Step 4: Run test to verify it fails**
  - Run: `npx vitest run src/data/__tests__/vocabLoader.test.ts`
  - Expected: FAIL.

- [ ] **Step 5: Implement `src/data/vocabLoader.ts`**
  - Implement in-memory `Map<HskLevel, Promise<VocabEntry[]>>` cache, `loadHskLevel`, `loadAllHskLevels`, `getDisplayMeaning`, `clearVocabCache`.

- [ ] **Step 6: Run tests and verify pass**
  - Run: `npx vitest run src/data/__tests__/vocabLoader.test.ts`
  - Expected: PASS.

- [ ] **Step 7: Commit**
  - `git add src/data scripts public/data && git commit -m "feat: add HSK 1-6 dataset pipeline and vocab loader"`

---

### Task 3: Bilingual i18n, Web Audio SFX & Web Speech TTS Engine

**Files:**
- Create: `src/i18n/vi.json`, `src/i18n/en.json`, `src/i18n/index.ts`
- Create: `src/audio/soundEngine.ts`, `src/audio/ttsEngine.ts`
- Test: `src/audio/__tests__/audioEngines.test.ts`

**Interfaces:**
- Consumes: `Lang` from `src/data/types.ts`
- Produces:
  - `t(lang: Lang, key: string, vars?: Record<string, string | number>): string`
  - `soundEngine`: `{ setEnabled(v: boolean): void; isEnabled(): boolean; playPop(): void; playFlip(): void; playCorrect(streak?: number): void; playWrong(): void; playVictory(): void }`
  - `ttsEngine`: `{ speakChinese(text: string, speed?: 'normal' | 'slow'): boolean; isChineseVoiceAvailable(): boolean; stopSpeaking(): void }`

- [ ] **Step 1: Write failing tests in `src/audio/__tests__/audioEngines.test.ts`**
  - Test `t('vi', 'nav.study')` and `t('en', 'nav.study')` return localized strings and interpolate `{count}` variables.
  - Test `soundEngine.playPop()` / `playCorrect()` / `playWrong()` are safe no-ops when `AudioContext` is absent or `enabled === false`.
  - Test `ttsEngine.speakChinese('你好', 'slow')` calls `speechSynthesis.speak` with `lang = 'zh-CN'` and `rate = 0.65` (and `1.0` for `'normal'`).
  - Test `ttsEngine.speakChinese('你好')` returns `false` without throwing when `window.speechSynthesis` is missing or has no `zh` voice (Review Focus #2).

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/audio/__tests__/audioEngines.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/i18n/` (`vi.json`, `en.json`, `index.ts`), `src/audio/soundEngine.ts`, and `src/audio/ttsEngine.ts`**
  - Keep `soundEngine.ts` crisp and lightweight (SFX only, no background music loop so TTS pronunciation stays clear).
  - `ttsEngine.ts` cancels any in-flight utterance before speaking, prefers `zh-CN` / `zh_CN` / `zh` voices, and returns `boolean` indicating whether speech started.

- [ ] **Step 4: Run tests and verify pass**
  - Run: `npx vitest run src/audio/__tests__/audioEngines.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/i18n src/audio && git commit -m "feat: add VI/EN i18n, Web Audio SFX, and zh-CN TTS engine"`

---

### Task 4: SRS Engine (SM-2) & Local Progress Store

**Files:**
- Create: `src/engine/srs.ts`
- Create: `src/storage/progressStore.ts`
- Test: `src/engine/__tests__/srs.test.ts`, `src/storage/__tests__/progressStore.test.ts`

**Interfaces:**
- Consumes: `VocabEntry`, `HskLevel`, `Lang` from `src/data/types.ts`
- Produces:
  - `SrsRating = 'again' | 'good' | 'easy'`
  - `WordProgress`: `{ status: 'new' | 'learning' | 'mastered'; intervalDays: number; easeFactor: number; reps: number; dueAt: number; correctCount: number; wrongCount: number }`
  - `UserPreferences`: `{ lang: Lang; sfxEnabled: boolean; autoPlayTts: boolean; showPinyin: boolean; toneColors: boolean; activeHskLevel: HskLevel; dailyGoal: number }`
  - `ProgressState`: `{ cards: Record<string, WordProgress>; dailyStreak: number; lastStudiedDate: string | null; todayReviewed: number; totalXp: number; preferences: UserPreferences }`
  - `reviewCard(card: WordProgress | undefined, rating: SrsRating, now?: number): WordProgress`
  - `isDue(card: WordProgress | undefined, now?: number): boolean`
  - `getDueVocabIds(entries: VocabEntry[], cards: Record<string, WordProgress>, now?: number): string[]`
  - `splitIntoDecks(entries: VocabEntry[], deckSize?: number): Array<{ index: number; entries: VocabEntry[] }>`
  - `loadProgress(): ProgressState`, `saveProgress(state: ProgressState): void`, `recordSrsReview(state, vocabId, rating, now)`, `recordPracticeActivity(state, vocabId, correct, xpDelta, now)`, `toggleMastered(state, vocabId, now)`, `updatePreferences(state, patch)`

- [ ] **Step 1: Write failing tests in `src/engine/__tests__/srs.test.ts` and `src/storage/__tests__/progressStore.test.ts`**
  - `srs.test.ts`: test `reviewCard` for `'again'` (resets `reps = 0`, `intervalDays = 0`, `status = 'learning'`, due soon), `'good'` (advances interval 1d → 6d → `interval * ease`), `'easy'` (boosts ease & marks `'mastered'` once `intervalDays >= 14`); test `getDueVocabIds` scopes strictly to provided level entries; test `splitIntoDecks` chunks 150 words into 8 decks of 20 (last 10).
  - `progressStore.test.ts`: test `loadProgress()` recovers cleanly from corrupted JSON in `localStorage` (Review Focus #1); test `recordPracticeActivity` increments `todayReviewed`, `dailyStreak`, `totalXp`, `correctCount`/`wrongCount` and promotes `'new'` → `'learning'` WITHOUT altering an existing card's `dueAt`/`intervalDays`; test `recordSrsReview` updates SM-2 schedule + daily streak + XP; test daily streak increments on consecutive dates and resets after a gap.

- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/engine/__tests__/srs.test.ts src/storage/__tests__/progressStore.test.ts`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/srs.ts` and `src/storage/progressStore.ts`**
  - Storage key: `nihaopop_progress_v1`. Use local date string `YYYY-MM-DD` for daily streak/reset logic.

- [ ] **Step 4: Run tests and verify pass**
  - Run: `npx vitest run src/engine/__tests__/srs.test.ts src/storage/__tests__/progressStore.test.ts`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/engine/srs.ts src/storage src/engine/__tests__/srs.test.ts && git commit -m "feat: add SM-2 SRS engine and resilient local progress store"`

---

### Task 5: Mode 1 — Học & Ôn SRS (`StudyScreen`)

**Files:**
- Create: `src/features/study/StudyScreen.tsx`
- Test: `src/features/study/__tests__/StudyScreen.test.tsx`

**Interfaces:**
- Consumes: `VocabEntry`, `Lang`, `ProgressState`, `SrsRating`, `Button25D`, `Card25D`, `TonePinyin`, `splitIntoDecks`, `getDueVocabIds`, `getDisplayMeaning`, `soundEngine`, `ttsEngine`, `t`
- Produces:
  - `StudyScreen({ entries, progress, onRateCard, onJumpToWriting, onToggleShowPinyin, onTtsUnavailable })`

- [ ] **Step 1: Write failing tests in `src/features/study/__tests__/StudyScreen.test.tsx`**
  - Test renders Unit Deck selector + "Cần ôn hôm nay (Due)" pill with active-level due count.
  - Test clicking flashcard (or pressing `Space`) flips to reveal meaning, Hán-Việt badge, and 3 rating buttons (`Again`, `Good`, `Easy`).
  - Test clicking `Good` (or pressing `2`) calls `onRateCard(entry.id, 'good')` and advances to the next card.
  - Test clicking "Tập viết" calls `onJumpToWriting(entry)`.
  - Test shows celebratory completion state when Due queue is empty with 1-click button to study Unit 1.

- [ ] **Step 2: Run test to verify it fails**
  - Run: `npx vitest run src/features/study/__tests__/StudyScreen.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/features/study/StudyScreen.tsx`**
  - Spacious full-width desktop layout: top deck/due pill strip, wide centered 2.5D flip card with `framer-motion` spring animation, normal (`1.0x`) & slow (`0.65x`) TTS buttons, Pinyin visibility toggle, keyboard shortcuts (`Space`, `1`, `2`, `3`, `R`), and quick jump to Stroke Writing.

- [ ] **Step 4: Run tests and verify pass**
  - Run: `npx vitest run src/features/study/__tests__/StudyScreen.test.tsx`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/features/study && git commit -m "feat: add SRS Flashcard study screen with decks and keyboard shortcuts"`

---

### Task 6: Mode 2 — Quiz & Pop Match (`QuizScreen`)

**Files:**
- Create: `src/engine/quizGenerator.ts`
- Create: `src/features/quiz/QuizScreen.tsx`
- Test: `src/engine/__tests__/quizGenerator.test.ts`, `src/features/quiz/__tests__/QuizScreen.test.tsx`

**Interfaces:**
- Consumes: `VocabEntry`, `Lang`, `ProgressState`, `Button25D`, `Card25D`, `TonePinyin`, `getDisplayMeaning`, `soundEngine`, `ttsEngine`, `t`
- Produces:
  - `QuizQuestion`: `{ entry: VocabEntry; kind: 'hanzi-to-meaning' | 'meaning-to-hanzi' | 'pinyin-to-hanzi'; options: VocabEntry[]; correctIndex: number }`
  - `MatchTile`: `{ tileId: string; vocabId: string; side: 'hanzi' | 'meaning'; label: string; sublabel?: string }`
  - `generateQuizQuestions(entries, cards, count?): QuizQuestion[]`
  - `generateMatchBoard(entries, lang, pairCount?): MatchTile[]`
  - `QuizScreen({ entries, progress, onRecordPractice })`

- [ ] **Step 1: Write failing tests in `src/engine/__tests__/quizGenerator.test.ts` and `src/features/quiz/__tests__/QuizScreen.test.tsx`**
  - `quizGenerator.test.ts`: test generates `count` questions with 4 unique options containing `entry` at `correctIndex`; prioritizes due/weak words; `generateMatchBoard` produces `pairCount * 2` tiles with every `vocabId` appearing once on `'hanzi'` and once on `'meaning'`.
  - `QuizScreen.test.tsx`: test Quick Quiz answering correct option increments combo & calls `onRecordPractice(id, true)`; test switching to Pop Match sub-tab in 1 click renders tile grid and tapping a matching pair clears both tiles.

- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/engine/__tests__/quizGenerator.test.ts src/features/quiz/__tests__/QuizScreen.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/quizGenerator.ts` and `src/features/quiz/QuizScreen.tsx`**
  - Top 2-pill sub-tab switcher (`Trắc nghiệm nhanh` | `Pop Match`). Quick Quiz has 10-question round summary + 1-click Play Again. Pop Match uses tactile 2.5D tiles (`Tile` bounce on match, gentle shake on mismatch) and gentle elapsed timer.

- [ ] **Step 4: Run tests and verify pass**
  - Run: `npx vitest run src/engine/__tests__/quizGenerator.test.ts src/features/quiz/__tests__/QuizScreen.test.tsx`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/engine/quizGenerator.ts src/engine/__tests__/quizGenerator.test.ts src/features/quiz && git commit -m "feat: add Quick Quiz and Pop Match game modes"`

---

### Task 7: Mode 3 & 4 — Nghe & 4 Thanh Điệu (`TonesScreen`) + Tập Viết Nét (`WritingScreen`)

**Files:**
- Create: `src/engine/toneFilter.ts`
- Create: `src/features/tones/TonesScreen.tsx`
- Create: `src/features/writing/WritingScreen.tsx`
- Test: `src/engine/__tests__/toneFilter.test.ts`, `src/features/tones/__tests__/TonesScreen.test.tsx`, `src/features/writing/__tests__/WritingScreen.test.tsx`

**Interfaces:**
- Consumes: `VocabEntry`, `Lang`, `ProgressState`, `Button25D`, `Card25D`, `TonePinyin`, `getDisplayMeaning`, `soundEngine`, `ttsEngine`, `t`, `hanzi-writer`
- Produces:
  - `isToneTrainerEligible(entry: VocabEntry): boolean`
  - `generateToneQuestions(entries: VocabEntry[], count?: number): VocabEntry[]`
  - `TonesScreen({ entries, progress, onRecordPractice, onTtsUnavailable })`
  - `WritingScreen({ entries, initialEntry, progress, onRecordPractice, onTtsUnavailable })`

- [ ] **Step 1: Write failing tests for tone filtering, `TonesScreen`, and `WritingScreen`**
  - `toneFilter.test.ts`: test `isToneTrainerEligible` accepts 1–2 syllable words with tones 1–4 (`我 [3]`, `中国 [1,2]`), and rejects 3+ syllables, Tone 5 neutral (`妈妈 [1,5]`), `3+3` sandhi (`你好 [3,3]`), and `不`/`一` multi-syllable sandhi (`不对`, `一个`) (Review Focus #3).
  - `TonesScreen.test.tsx`: test 2-syllable word renders 2 tone slots, clicking two tone buttons evaluates and calls `onRecordPractice`, and 1-click switch to Listening Quiz renders 4 Hanzi choices.
  - `WritingScreen.test.tsx`: mock `hanzi-writer`; test clicking a word from the left picker initializes `HanziWriter.create` for its first character, stepping to character 2 clears the previous container, and a load error displays a clean retry/offline fallback without crashing (Review Focus #5).

- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/engine/__tests__/toneFilter.test.ts src/features/tones/__tests__/TonesScreen.test.tsx src/features/writing/__tests__/WritingScreen.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/toneFilter.ts`, `src/features/tones/TonesScreen.tsx`, and `src/features/writing/WritingScreen.tsx`**
  - `TonesScreen`: 4 large tone-colored 2.5D contour buttons (SVG pitch curves `ˉ ˊ ˇ ˋ`), sequential slot filling for 2-syllable words with Clear/Backspace, normal & slow audio buttons, plus Listening Quiz sub-tab.
  - `WritingScreen`: Desktop 2-column split (scrollable searchable HSK word list left + Tian Zi Ge `田字格` 2.5D canvas right), Animate / Quiz / Outline toggle / TTS / multi-character tabs, proper cleanup on unmount/char change.

- [ ] **Step 4: Run tests and verify pass**
  - Run: `npx vitest run src/engine/__tests__/toneFilter.test.ts src/features/tones/__tests__/TonesScreen.test.tsx src/features/writing/__tests__/WritingScreen.test.tsx`
  - Expected: PASS.

- [ ] **Step 5: Commit**
  - `git add src/engine/toneFilter.ts src/engine/__tests__/toneFilter.test.ts src/features/tones src/features/writing && git commit -m "feat: add Tone & Listening trainer and HanziWriter stroke practice"`

---

### Task 8: Mode 5 — Từ điển HSK (`DictionaryScreen`) & Full-Screen Workspace Shell (`App.tsx`)

**Files:**
- Create: `src/engine/dictionarySearch.ts`
- Create: `src/features/dictionary/DictionaryScreen.tsx`
- Create: `src/components/WorkspaceShell.tsx`
- Create: `src/App.tsx`, `src/main.tsx`
- Test: `src/engine/__tests__/dictionarySearch.test.ts`, `src/__tests__/App.test.tsx`

**Interfaces:**
- Consumes: all previous tasks' components, engines, loader, store, audio, i18n
- Produces:
  - `filterDictionary(entries, query, statusFilter, cards): VocabEntry[]`
  - `DictionaryScreen({ activeLevel, entries, progress, onToggleMastered, onJumpToWriting, onTtsUnavailable })`
  - `WorkspaceShell({ activeMode, activeLevel, dueCount, progress, onSelectMode, onSelectLevel, onToggleLang, onToggleSfx, children })`
  - `App()`

- [ ] **Step 1: Write failing tests in `src/engine/__tests__/dictionarySearch.test.ts` and `src/__tests__/App.test.tsx`**
  - `dictionarySearch.test.ts`: test case-insensitive search matches Hanzi (`你好`), tone-stripped Pinyin (`ni hao` and `nihao`), Hán-Việt (`nhi hao`), Vietnamese (`xin chao`), and English (`hello`); test mastery filter (`all | new | learning | mastered`).
  - `App.test.tsx`: test splash screen dismissal sets session flag and enters `WorkspaceShell`; test 1-click switching between all 5 modes (`study`, `quiz`, `tones`, `writing`, `dictionary`) and 1-click switching HSK 1 → HSK 2 updates active level and due badge; test jumping from Dictionary "Tập viết" directly opens `WritingScreen` with that word selected.

- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/engine/__tests__/dictionarySearch.test.ts src/__tests__/App.test.tsx`
  - Expected: FAIL.

- [ ] **Step 3: Implement `dictionarySearch.ts`, `DictionaryScreen.tsx`, `WorkspaceShell.tsx`, `App.tsx`, and `main.tsx`**
  - `DictionaryScreen`: supports toggling "HSK đang chọn" vs "Tất cả HSK 1–6" (lazy-loads all levels on demand), paginated/windowed rendering (e.g. 60 items + Load More / instant filter) for smooth 60fps across 5,000 words, desktop split-pane detail panel / mobile modal sheet with 1-click TTS, "Tập viết", and "Đánh dấu đã thuộc".
  - `WorkspaceShell`: Desktop 240px left sidebar (brand logo, 5 nav buttons, daily streak + daily goal progress bar, VI/EN toggle, SFX toggle) + 56px top HSK 1–6 pill bar with active-level `[Due: N]` badge; mobile top strip + 5-tab bottom bar.

- [ ] **Step 4: Run full test suite and production build**
  - Run: `npm test && npm run build`
  - Expected: All unit & component tests PASS, `tsc --noEmit && vite build` succeeds with zero errors.

- [ ] **Step 5: Commit**
  - `git add src && git commit -m "feat: add HSK Dictionary, full-screen workspace shell, and wire App"`
