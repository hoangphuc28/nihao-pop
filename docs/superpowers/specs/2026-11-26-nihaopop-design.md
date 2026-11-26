# NihaoPop — Design Specification

Date: 2026-11-26
Status: Draft (pending user approval)

## 1. Intent & Why

**NihaoPop** is a Mandarin Chinese learning web application in the **\*Pop** educational app family (alongside MathPop).

While it shares MathPop's bright, friendly, tactile 2.5D UI DNA, NihaoPop is intentionally designed **primarily as a modern study workspace rather than a cartoonish kids' game**. Its goal is to help beginners through intermediate/advanced learners (HSK 1–6, especially Vietnamese and English speakers) build durable Chinese skills by connecting the three pillars of Mandarin — **Hanzi (chữ Hán), Pinyin & 4 Tones (phát âm & thanh điệu), and Meaning / Sino-Vietnamese (nghĩa & âm Hán-Việt)** — through proven active-recall pedagogy (Spaced Repetition, Listening/Tone training, Stroke Writing) blended with light, fast gamification.

Core UX priority: **maximum screen utilization and 1–2 click speed** — learners should reach any HSK level or study mode immediately without navigating nested setup wizards.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Complete HSK 1–6 Vocabulary (~5,000 words)** organized by official HSK level, stored as lightweight lazy-loaded offline-first JSON chunks.
- **Vietnamese + English bilingual interface**, with Vietnamese meanings and **Hán-Việt (Sino-Vietnamese)** readings to accelerate retention for Vietnamese learners.
- **1–2 Click Instant Workflow**: persistent navigation to 5 core modes (SRS Study, Quiz & Pop Match, Listening & 4 Tones, Stroke Writing, HSK Dictionary) plus a top-level HSK 1–6 switcher.
- **Full-Screen Learning Workspace**: spacious desktop layout (left sidebar + wide main stage) and thumb-friendly mobile layout (compact top bar + 5-tab bottom bar).
- **MathPop-Family 2.5D Tactile Identity (Mature-Friendly)**: clean light canvas, soft 2.5D beveled buttons/cards, warm Coral + Sunny/Mint palette, `Baloo 2` + `Nunito` + `Noto Sans SC`, spring physics, and subtle Web Audio "pop" SFX.
- **Zero-Backend PWA**: works offline once loaded; persists SRS progress, daily streak, and preferences in `localStorage`.

### Non-Goals (v1)
- User authentication, accounts, or cloud sync across devices.
- AI tutor chat or microphone-based speech-to-text tone grading (browser SpeechRecognition for `zh-CN` is inconsistent across browsers; v1 focuses on TTS listening + tone discrimination).
- HSK 3.0 bands 7–9 (~6,000 additional advanced words) — v1 covers HSK 1–6 (~5,000 words), with a data schema that can easily add bands 7–9 later.
- Paywalls, ads, or parental gates (unlike MathPop, NihaoPop v1 is an open study studio).

### Anti-Goals
- **Overly cartoonish / kiddie aesthetics**: no illustrated cartoon hills, clouds, or busy floating toy backgrounds cluttering the study stage.
- **Deep setup flows**: never require 3+ clicks or multi-screen configuration just to start a flashcard or quiz session.
- **Cramped narrow layouts on desktop**: never trap desktop learners inside a tiny centered mobile column.
- **Fragile live third-party API dependencies**: the app must never break or stall because an external vocabulary API is rate-limited or offline.

---

## 3. Approaches Considered

| Approach | Description | Trade-offs |
|---|---|---|
| **A. Full-Workspace HSK Studio (Offline-First Static Chunks)** *(Selected)* | Build-time script merges `drkameleon/complete-hsk-vocabulary` + Sino-Vietnamese/Vietnamese glosses (`binhbuithithanh/hanzi-sino-vietnamese`) into `public/data/hsk-1.json` … `hsk-6.json` (~5,000 words), lazy-loaded per level. Full-screen 5-mode workspace. | Requires a one-time data build script; HSK 1–2 have full curated Vietnamese meanings while HSK 3–6 combine Hán-Việt + Vietnamese character glosses + full English definitions. **Zero latency (0ms), full offline PWA, reliable.** |
| **B. Live Open-CDN (Zero-Bundle)** | Fetch raw HSK JSON (~11,000 words, HSK 2.0 + 3.0) directly from GitHub/jsDelivr CDN at runtime and cache in `IndexedDB`. | Tiny repo and instant HSK 3.0 coverage, but slow first load, third-party CDN dependency, and upstream dataset lacks Vietnamese/Hán-Việt meanings. |
| **C. Deep Context HSK 1–3 Only** | Limit scope to HSK 1–3 (~600–1,000 words) with hand-crafted bilingual example sentences and a Sentence Builder mode. | Richer sentence context for absolute beginners, but falls short of the user's goal of a comprehensive HSK 1–6 vocabulary resource. |

**Why Approach A was chosen:** It delivers complete HSK 1–6 coverage (~5,000 words), instant 1–2 click responsiveness with offline reliability, Vietnamese + Hán-Việt support, and a clean full-screen study experience.

---

## 4. Brand Identity & Visual System (MathPop DNA, Study-First Polish)

- **Wordmark**: `Nihao` (`#1E293B`) + `Pop` (gradient `#FF5A5F` → `#FF7A59` → `#F59E0B`), font `Baloo 2` ExtraBold (`800`).
- **App Icons (`public/icon-192.svg` & `public/icon-512.svg`)**:
  - `viewBox="0 0 192 192"`, rounded square `rx="42"`, 2.5D base bevel offset down ~8–10px (`#C2410C`), warm Coral gradient face (`#FF7A59` → `#FF5A5F`), top glossy highlight (`#FFFFFF` 45% → 0%).
  - Inner 2.5D mini-tile: bold rounded Hanzi **「好」** on a crisp Sunny/White 2.5D tile + Mint sparkle badge + subtle tone-mark accent.
- **Typography**:
  - Display / headings / buttons: `Baloo 2` (600, 700, 800).
  - Body / UI: `Nunito` (600, 700, 800, 900).
  - Chinese characters: `Noto Sans SC` (500, 700) loaded via Google Fonts with clean system CJK fallbacks.
- **Color System**:
  - Study canvas background: `#F4F7FF` with very soft, low-opacity pastel radial washes (coral, sky, sunny, mint) and a subtle `28px × 28px` dot grid — airy and distraction-free for long study sessions.
  - 5 \*Pop tactile accent colors (matching MathPop):
    - **Coral** (Primary brand): `#FF7A59` / base `#EA580C`
    - **Sunny**: `#FBBF24` / base `#D97706`
    - **Mint**: `#10B981` / base `#059669`
    - **Sky**: `#38BDF8` / base `#0284C7`
    - **Lavender**: `#8B5CF6` / base `#6D28D9`
  - **4-Tone Color Coding** (helpful visual cue for Pinyin, toggleable in settings):
    - Tone 1 (flat `ˉ`): Coral-Red `#EF4444`
    - Tone 2 (rising `ˊ`): Amber `#D97706`
    - Tone 3 (dipping `ˇ`): Emerald `#059669`
    - Tone 4 (falling `ˋ`): Sky-Blue `#0284C7`
    - Tone 5 (neutral): Slate `#64748B`
- **UI Primitives** (matching MathPop):
  - `Button25D`: `rounded-2xl`, `border-2 border-b-[5px]`, top highlight `inset 0 2px 0 rgba(255,255,255,0.45)`, tactile press `active:translate-y-[3px] active:border-b-2`.
  - `Card25D`: `rounded-3xl`, `bg-white/95 backdrop-blur-md`, `border-2 border-slate-200/80 border-b-[6px]`, soft elevation shadow.
  - `SplashScreen`: MathPop-style branded splash (2.5D logo + `NihaoPop` wordmark + amber-100 tagline pill + gradient progress bar + Mint 2.5D Start button), shown on fresh entry and skippable / bypassed on return within the same browser session (`sessionStorage`) for speed.
- **Motion & Audio**:
  - `framer-motion` spring transitions (`stiffness: 320, damping: 24`).
  - Web Audio API `soundEngine`: gentle `playPop()`, `playFlip()`, `playCorrect(streak)`, `playWrong()`, `playVictory()` (no intrusive BGM by default so TTS audio stays crystal clear).
  - Web Speech API `ttsEngine`: speaks Chinese text via `zh-CN` voice at `1.0x` (normal) and `0.65x` (slow); degrades gracefully with a subtle toast if no Chinese voice is installed on the device.

---

## 5. Layout & Information Architecture (1–2 Clicks, Full-Screen)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ [Sidebar 240px]  │ [Top Bar 56px: HSK 1 | 2 | 3 | 4 | 5 | 6]  [Due: 12] │
│                  ├───────────────────────────────────────────────────────┤
│  [好] NihaoPop   │                                                       │
│                  │                                                       │
│  ● Học & SRS     │              WIDE MAIN STUDY STAGE                    │
│  ○ Quiz & Match  │         (Uses full remaining viewport width           │
│  ○ Nghe & Thanh  │          with balanced 2-column or centered           │
│  ○ Tập Viết Nét  │          cards depending on active mode)              │
│  ○ Từ điển HSK   │                                                       │
│                  │                                                       │
│  ──────────────  │                                                       │
│  🔥 Streak: 5d   │                                                       │
│  🎯 12/20 hôm nay│                                                       │
│  [VI|EN] [🔊]    │                                                       │
└──────────────────┴───────────────────────────────────────────────────────┘
```

- **Desktop (`>= 1024px`)**: Fixed left sidebar (`240px`) + slim top HSK level bar (`56px`) + full-bleed responsive workspace. Switching modes = **1 click**; switching HSK 1–6 = **1 click**.
- **Mobile (`< 1024px`)**: Compact top bar with logo + horizontal scrollable HSK 1–6 pills + quick settings; fixed 5-icon bottom navigation bar.

---

## 6. Data Architecture (HSK 1–6)

- **Build-time data script** (`scripts/build-hsk-data.mjs`):
  - Fetches & normalizes `drkameleon/complete-hsk-vocabulary` (`complete.json`) for HSK 2.0 levels 1–6 (~5,000 words).
  - Merges character-level Sino-Vietnamese (`hanViet`) and single-character Vietnamese meanings (`meaningVi`) from `binhbuithithanh/hanzi-sino-vietnamese`.
  - Applies an authored, curated Vietnamese overlay (`scripts/data/hsk12-vi-overlay.json`) covering all ~300 HSK 1–2 words so beginners always get natural Vietnamese meanings. *(Design call)*
  - **HSK 3–6 multi-character fallback rule** *(Design call)*: Never concatenate literal character-by-character meanings for multi-character compounds (to avoid misleading glosses like `东西` → "đông tây"). Instead, display the accurate `hanViet` reading badge alongside `meaningEn` whenever `meaningVi` is not explicitly curated. Single-character HSK 3–6 words retain their verified `meaningVi`.
  - Outputs static chunks:
    - `public/data/hsk-manifest.json` (level counts & metadata)
    - `public/data/hsk-1.json` … `public/data/hsk-6.json`
- **Core Type (`VocabEntry`)**:
  ```ts
  export interface VocabEntry {
    id: string;              // e.g. "hsk1-001"
    hanzi: string;           // Simplified Chinese, e.g. "你好"
    traditional?: string;    // Traditional variant if different
    pinyin: string;          // Marked Pinyin, e.g. "nǐ hǎo"
    pinyinPlain: string;     // Searchable ascii, e.g. "ni hao"
    tones: number[];         // Per-syllable tone 1..5, e.g. [3, 3]
    meaningEn: string[];     // English glosses
    meaningVi?: string;      // Natural Vietnamese meaning (full on HSK 1-2, partial/derived on 3-6)
    hanViet?: string;        // Sino-Vietnamese reading, e.g. "NHĨ HẢO"
    radical?: string;        // Primary radical
    pos?: string[];          // Parts of speech
    hsk: 1 | 2 | 3 | 4 | 5 | 6;
    freq?: number;
  }
  ```
- **Loading & Caching**: Lazy `fetch('/data/hsk-{level}.json')` cached in an in-memory map and precached by the Vite PWA service worker.

---

## 7. Core Learning & Play Modes

1. **Học & Ôn SRS (`study`)**
   - Top strip: switch between **"Cần ôn hôm nay (Due)"** (scoped to the **currently active HSK level** so switching HSK 1–6 updates the top-bar `[Due: N]` badge and queue instantly without loading other chunks *(Design call)*) and **Unit decks** (HSK level split into bite-sized 20-word decks with mastery bars).
   - Spacious 2.5D flippable flashcard:
     - **Front**: Large `Noto Sans SC` Hanzi, optional Pinyin toggle, normal (`1.0x`) & slow (`0.65x`) TTS speaker buttons.
     - **Back**: Tone-colored Pinyin, Hán-Việt pill, Vietnamese + English meaning, radical/POS tags, and a 1-click **"Tập viết"** jump button.
   - 3 tactile rating buttons after flip: **Quên (Again)** / **Nhớ sơ (Good)** / **Thuộc (Easy)** — updates SM-2 SRS schedule in `localStorage`.
   - Desktop keyboard shortcuts: `Space` (flip), `1`/`2`/`3` (rate), `R` (replay TTS).

2. **Quiz & Pop Match (`quiz`)**
   - 2 instant sub-tabs at the top:
     - **Trắc nghiệm nhanh (Quick Quiz)**: 10-question rounds drawn from the active HSK level (prioritizing due/weak words), mixing *Hanzi → Meaning*, *Meaning → Hanzi*, and *Pinyin → Hanzi*. Displays combo streak, instant feedback, and auto-plays TTS on answer.
     - **Pop Match (Ghép cặp tốc độ)**: Tactile 2.5D tile board (6 pairs = 12 tiles on mobile/desktop, or 8 pairs = 16 tiles on wide desktop) where learners tap matching Hanzi ↔ Meaning/Pinyin tiles to pop them off the board against a gentle timer.

3. **Nghe & 4 Thanh Điệu (`tones`)**
   - 2 instant sub-tabs:
     - **Luyện 4 Thanh Điệu (Tone Trainer)**: Plays `zh-CN` audio for a 1-syllable or 2-syllable word (with slow replay button) and shows visual tone contour buttons (Thanh 1 `ˉ`, Thanh 2 `ˊ`, Thanh 3 `ˇ`, Thanh 4 `ˋ`) with tone-colored 2.5D styling.
       - *Input & filtering rule (Design call)*: For 2-syllable words, learners fill 2 sequential tone slots using the 4 tone buttons (with instant clear/backspace). The Tone Trainer pool strictly uses 1–2 syllable words with tones 1–4 only, excluding neutral-tone (Tone 5) words and tone-sandhi words (`3+3` pairs and `不`/`一` tone shifts) so live `zh-CN` TTS pronunciation always matches the graded answer 100%.
     - **Nghe chọn Chữ (Listening Quiz)**: Plays a word aloud; learner selects the matching Hanzi card from 4 options.

4. **Tập Viết Nét (`writing`)**
   - Uses `hanzi-writer` on a crisp 2.5D Tian Zi Ge (田字格) canvas.
   - Desktop 2-column layout: left scrollable word picker for the active HSK level (with search/filter & character tabs for multi-character words); right interactive writing board with **Xem nét mẫu (Animate)**, **Tự viết (Quiz)**, **Hiện/Ẩn nét mờ (Outline)**, **Phát âm (TTS)**, and stroke progress counter.
   - Supports jumping straight into any character from SRS Flashcards or the HSK Dictionary.

5. **Từ điển HSK (`dictionary`)**
   - Full-width instant search across Hanzi, Pinyin (with or without tone marks), Hán-Việt, Vietnamese, and English.
   - Quick filters: current HSK level or **All HSK 1–6**, plus mastery filter (`Tất cả` / `Chưa học` / `Đang học` / `Đã thuộc`).
   - Desktop split-pane (list on left, rich detail card on right); mobile slide-over detail sheet. Detail card includes TTS, Hán-Việt, radical, SRS status, and 1-click **"Tập viết"** / **"Đánh dấu đã thuộc"** actions.

---

## 8. Persistence, Progress & Tech Stack

- **Tech Stack** (aligned with MathPop):
  - `vite`, `react` 19, `typescript`, `tailwindcss` v4 (`@tailwindcss/vite`), `framer-motion`, `lucide-react`, `vite-plugin-pwa`, `hanzi-writer`, `vitest`, `@testing-library/react`.
- **Local Persistence (`nihaopop_progress_v1`)**:
  - Per-word SRS map (`status: 'new' | 'learning' | 'mastered'`, `intervalDays`, `easeFactor`, `dueAt`, `correctCount`, `wrongCount`).
  - **Cross-mode progress rule** *(Design call)*: All 5 practice modes increment `todayReviewed`, `dailyStreak`, `totalXp`, and per-word `correctCount`/`wrongCount` (and promote `'new'` words to `'learning'`), so every minute of study counts toward the daily goal. However, SM-2 interval scheduling (`dueAt`, `intervalDays`, `easeFactor`) is strictly managed by **SRS Flashcards** (plus the Dictionary's "Mark as mastered" toggle) so a lucky multiple-choice guess never corrupts long-term review intervals.
  - Daily activity (`dailyStreak`, `lastStudiedDate`, `todayReviewed`, `dailyGoal` default `20`, `totalXp`).
  - User preferences (`lang: 'vi' | 'en'`, `sfxEnabled`, `autoPlayTts`, `showPinyin`, `toneColors`, `activeHskLevel`).

---

## 9. Left to the Builder

- Exact SM-2 scheduling formulas and edge-case clamping for interval/ease updates.
- Handling `hanzi-writer` character data loading (CDN default `hanzi-writer-data` with clean loading/error fallback when offline).
- Exact responsive breakpoints, virtualization/pagination for the 5,000-word dictionary list so search stays 60fps.
- Unit tests (SRS engine, data loader, search/filter, quiz/tone generators) and component smoke tests.
- PWA service worker caching rules for `/data/hsk-*.json`.
