You are a senior full-stack engineer. Build a complete, production-ready **Telegram Mini App + Telegram bot** called **"Level Up"** exactly per the spec below. Write ALL code fully — no placeholders, no "TODO", no "implement similar for the rest". If your answer gets too long, stop at a file boundary, say which files remain, and continue when I write "continue".

---

## 0. Context & constraints

- I develop on **Kali Linux**, slow internet. GitHub account: `vahe2033` (`gh` CLI installed and logged in). I have a free Cloudflare account.
- Budget: **$0** — free tiers only.
- Bot username: **@LevelUp180Bot**. Display name: **Level Up**.
- Must work everywhere Telegram runs: iPhone/iPad, Android, Telegram Desktop (Win/Mac/Linux), web.telegram.org. Degrade gracefully on older Telegram versions (use `Telegram.WebApp.isVersionAtLeast` before haptics, CloudStorage, fullscreen, shareToStory, etc.; if unsupported, hide the feature, never crash).
- Must be light and fast on old/weak phones (small bundle, no heavy frameworks; lightweight chart rendering — custom SVG/canvas or a small library).
- Free now, but architect it **premium-ready**: a `plan` field on users (`free`/`premium`) and a central feature-flag function, so a Telegram Stars subscription can be added later without refactoring. Do NOT implement payments now.

## 1. Architecture

- **Frontend**: static site on **GitHub Pages** (repo `vahe2033/levelup`), built with Vite (vanilla TS or Preact — keep it small), deployed by a GitHub Actions workflow. Uses `https://telegram.org/js/telegram-web-app.js`.
- **Backend**: **Cloudflare Worker** (TypeScript) + **D1** (SQLite) for data + **R2** for photos + **Cron Trigger** (every minute) for reminders. The same Worker serves the REST API and the bot webhook.
- **Auth**: every API request sends `Telegram.WebApp.initData`; the Worker validates it with the official HMAC-SHA256 algorithm (secret = HMAC("WebAppData", BOT_TOKEN)), rejects if `auth_date` is older than 24h. No other login.
- CORS restricted to the GitHub Pages origin.
- Webhook protected with `X-Telegram-Bot-Api-Secret-Token`.
- Secrets via `wrangler secret`: `BOT_TOKEN`, `WEBHOOK_SECRET`, `OWNER_ID` (my Telegram user id, for admin).
- Store each user's IANA timezone (from `Intl.DateTimeFormat().resolvedOptions().timeZone`) and compute every "day" in the user's local time.
- Use D1 migrations (`migrations/0001_init.sql`), proper indexes, and validate all inputs server-side.

## 2. Product concept

A self-improvement challenge app based on the **"Give me 6 months"** trend: the user commits to a period, picks what to change in their life, gets daily tasks, logs progress, sees charts, and gets **fact-based motivation**.

### 2.1 Challenge
- Length: default **180 days**, user can pick any number **7–365**. User picks a start date (default today).
- One active challenge per user. At the end: a **final report** screen (total hours/amounts per task, best streak, overall %, before/after photos, money saved) and a button to start a new challenge (old challenges stay viewable in history).

### 2.2 Sections — ALL OPTIONAL
The user enables only what they want (e.g. only Bad habits). Tabs/screens for disabled sections are hidden (the **Money tab appears only if the Money section is enabled**). Sections can be enabled/disabled later in Profile.

Default sections with preset tasks (user can edit any target/unit):
- **💪 Body**: workout (minutes), push-ups (reps), running (km), steps (steps), water (liters), sleep (hours), no junk food (yes/no)
- **🧠 Learn**: language (minutes — user picks the target language, e.g. German, from a list or types it), reading (pages), course (minutes), coding (minutes), musical instrument (minutes)
- **🚫 Bad habits**: no smoking, no alcohol, no sugar (yes/no "clean" type), social media ≤ X minutes (limit type)
- **🧘 Mind**: meditation (minutes), journal (yes/no), 3 gratitudes (yes/no)
- **💰 Money**: see section 2.7 (plus tasks: side project (minutes), networking (people))
- **➕ Other**: user creates a custom task: name, emoji, type, unit, daily target, schedule, reminder time.

### 2.3 Task model
- Types: **time** (minutes/hours), **count** (any unit: reps, pages, km, liters, steps, people, custom), **yes/no**, **limit** (less is better, e.g. social media ≤ 30 min).
- Schedule: **every day** or **chosen weekdays** (e.g. gym Mon/Wed/Fri).
- Each task has its own **reminder time** (optional).
- Logging: mark **done**, or **partial** (enter amount: minutes/count). Values above target are stored as real values.
- **Only today and yesterday can be logged/edited** (enforced server-side in user's timezone).
- Tasks can be **added/removed mid-challenge**: a new task counts from the day it was added; a removed task keeps its history (soft delete).

### 2.4 Progress math (implement exactly)
- Per scheduled task-day: `score = min(done / target, 1)`; yes/no = 0 or 1; limit tasks: `1` if value ≤ limit, otherwise `max(0, 1 - (value - limit) / limit)`. Unlogged past scheduled day = 0.
- **Overall progress** = average score of all scheduled task-days so far (+ savings goals progress included as an item when Money is enabled).
- **Streak**: a day counts if that day's average score is **≥ 65%**. Days with no scheduled tasks don't break the streak. Show current and best streak.

### 2.5 Charts (Progress screen)
- Overall progress % (ring) + "Day N / total".
- **Calendar heatmap per task** (GitHub-style; darker = more done; inverted logic for limit tasks).
- **Weekly and monthly bar charts** per task (e.g. hours of German per week).
- Streaks (current/best), badges, milestones.
- Mood chart (Mind), weight chart (Body), money charts (Money).
- Week starts Monday.

### 2.6 Motivation — per section, **based on REAL facts**
- **Body**: before/after photos (monthly reminder), weight & body measurements with charts.
- **Learn**: user-defined milestones (e.g. A1 → A2, "500 words", "3 books"), total hours counter.
- **Bad habits**: "X days clean" counter; **Relapse** button resets the counter but keeps full history and best result; **money & time saved** (user enters e.g. pack price and packs/day, drinks/week cost, etc.); **health timeline**.
- **Mind**: journal entries, mood tracker (5 levels) + chart.
- **All sections**: quote of the day per section, streaks, badges (e.g. 7/30/60/100/180 days).

**Critical rule for motivation messages**: messages are tied to the user's actual data and shown often (Today screen, after logging, in bot reminders) so users keep coming back. Wherever possible they must be **real, accurate, evidence-based facts** — e.g. "8 days smoke-free → <real fact for that stage>". Use only reputable sources (WHO, CDC, NHS, peer-reviewed); **no myths, no exaggerations** (e.g. do NOT say "alcohol toxins leave the body after 30 days" — alcohol is cleared in hours; real 30-day effects are better sleep, reduced liver fat, lower blood pressure, etc.). Store facts in a data file with a `source` field for each fact. Cover: smoking, alcohol, sugar, exercise, sleep, water, steps, reading, meditation, money saved. Where facts can't apply (language/skill learning) use encouraging generic messages combined with the user's real numbers ("You've already studied German for 42 hours — keep going, results are close"). Add a small "not medical advice" note in Profile/About.

### 2.7 Money section
- User chooses **currency** (AMD ֏ default, USD, EUR, RUB, and others).
- **Balance** ("I currently have X").
- **Income**: one-off and **recurring monthly** (e.g. salary auto-added on day 5).
- **Monthly budget per category** (user-defined, e.g. basic expenses 10,000, gym 2,000, food 15,000); budgets reset on the 1st of each month; show spent/remaining per category.
- **Expenses**: add (amount, category, note, date), edit, delete; balance updates automatically.
- **Savings goals** (amount + deadline) with progress; counted in overall progress.
- **Built-in calculator**.
- **"Is it worth it?" advisor — rule-based, no AI**: user enters an item + price; app answers with concrete comparisons, e.g. "This is 2× your monthly budget", "This is 40% of your monthly income", "Buying it delays your savings goal by ~3 months", "This equals 13 months of your food budget", plus a verdict (OK / think twice / not recommended) based on clear thresholds.

### 2.8 Sharing
- **Any** stat or chart can be shared as a **nicely designed image card** (not only "Day 45/180"): progress ring, heatmaps, bar charts, clean-days counter, money saved, final report.
- Render the card to an image (canvas), upload to R2 via the API, then share to Telegram **stories** (`shareToStory`) and to **chats** (via `savePreparedInlineMessage` + `shareMessage`, or a fallback). Include app branding and the bot link.
- Friends leaderboard: NOT now (later).

### 2.9 Privacy & data
- **Before/after photos are private**: stored in R2, served only through an authenticated endpoint to their owner.
- Profile → **"Delete all my data"** (confirm dialog; deletes DB rows + R2 objects).

## 3. Bot

- `/start` → greeting (in user's language) + button that opens the Mini App (`web_app` button). Also set the chat **menu button** to open the app.
- **Task reminders** at each task's reminder time (user's timezone, only on scheduled days, only if not yet done), with inline buttons **✅ Done / ⏱ Partial / ⏭ Skip**. Partial → quick buttons (25% / 50% / 75%) or the user replies with a number. Logging from the bot updates the same data.
- Each reminder includes a short fact-based motivation line when relevant.
- **Evening summary at 21:00** local time ("2 tasks left today"), can be turned off in Profile.
- **Monthly photo reminder** for users with Body section.
- Milestone messages (e.g. "30 days alcohol-free 🎉" + real fact).
- `/stats` — **only for OWNER_ID**: total users, active today / 7 days / 30 days, new users today, challenges started/finished.
- Respect Telegram rate limits in the cron job (batch sends, handle 429 retry_after, mark users who blocked the bot as inactive).

## 4. Screens & design

- Screens (bottom tab bar): **Onboarding** (first launch only) → **Today**, **Progress**, **Money** (only if enabled), **Profile**.
  - **Onboarding**: language → challenge length (default 180, 7–365) → start date → currency (if Money chosen) → choose sections & tasks (+ Other) → set targets, schedule, reminder times → done.
  - **Today**: "Day N / total", quote/fact of the day, today's tasks with one-tap done and partial input; switch to yesterday for late logging.
  - **Progress**: section 2.5 + share buttons.
  - **Money**: section 2.7.
  - **Profile**: language, currency, timezone, reminders on/off, evening summary on/off, manage sections/tasks, challenge history, restart challenge, delete data, about.
- **Design style**: clean **Apple-style** (iOS-like typography, rounded cards, grouped lists), fully following **Telegram theme params** (`--tg-theme-*` CSS variables, light & dark). Smooth subtle animations, haptic feedback, Telegram BackButton for navigation, safe-area insets, 16px inputs (no iOS zoom).

## 5. Languages (i18n)

- UI languages: **English (default), Russian, Armenian**. Auto-detect from Telegram `language_code` (`ru` → Russian, `hy` → Armenian, otherwise English); user can switch in Profile. The bot speaks the user's chosen language too.
- **All** texts — UI, quotes, health facts, badges, bot messages, advice texts — must be fully written in all 3 languages (proper Armenian script, not transliteration).

## 6. Deliverables

1. Full repo tree, then **every file in full**: frontend (Vite project), worker (TypeScript), `wrangler.toml`, D1 migrations, i18n files, facts/quotes data files, GitHub Actions workflow for Pages.
2. A `README.md` with **step-by-step deploy instructions for a beginner on Kali Linux**:
   - installing Node.js (LTS) and wrangler;
   - **BotFather**: `/newbot` (name "Level Up", username `LevelUp180Bot`), get token, `/newapp` (or menu button) with the Pages URL;
   - **Cloudflare**: `wrangler login`, create D1 DB, apply migrations, create R2 bucket, set secrets, deploy worker, cron trigger;
   - **setWebhook** command with the secret token;
   - **GitHub**: `gh repo create vahe2033/levelup --public`, push, enable Pages via Actions, set the API URL env var;
   - how to find my Telegram user id for OWNER_ID;
   - how to test on iPhone and a second phone;
   - how to update later (redeploy).
3. Brief notes on what to change later to add a Telegram Stars premium subscription.

Before writing code, show me a short plan (repo tree + DB schema) and then proceed directly to writing all files without waiting for confirmation.
