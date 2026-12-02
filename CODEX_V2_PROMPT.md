# Level Up — v2 upgrade (from MVP to real product)

You are working in an EXISTING, already-deployed project (this folder). Read `GPT_PROMPT.md` (original full spec — still valid unless changed below), `README.md`, and all current code before changing anything.

The current version is a thin MVP (~2,100 lines, written in a compressed one-liner style). It deploys and the bot works, but real testing on iPhone showed big product gaps. Your job: **turn it into a polished, complete product.** Expect the finished project to be roughly **8,000–10,000 lines** of real code, content and tests — but never pad: every line must be a real feature, real content, or a real test.

Write ALL code fully (no placeholders, no TODOs, no "similar for the rest"). Work through the whole list below without stopping for confirmation.

---

## 0. Hard rules — do NOT break the live deployment

- Keep unchanged: `wrangler.toml` (`name`, `database_id`, `APP_URL`, `BOT_USERNAME`, cron), Vite `base: '/levelup/'`, the `VITE_API_URL` env var, the `/webhook` route and its secret-token check, secret names `BOT_TOKEN`, `WEBHOOK_SECRET`, `OWNER_ID`, the GitHub Actions Pages workflow (you may only bump action versions — see §9).
- **Database**: `migrations/0001_init.sql` is ALREADY APPLIED in production. Never edit it. Put every schema change in NEW numbered migrations (`0002_...sql`, `0003_...sql`), backward compatible with existing rows (real users already have data).
- **R2 is currently DISABLED** (no bucket yet; the `[[r2_buckets]]` block in `wrangler.toml` is commented out and `env.MEDIA` is optional). Keep it optional. The API `state` response must include a `capabilities: { media: boolean }` flag. When `media` is false, the frontend must **hide** photo upload and image-share UI (show a small "coming soon" note instead) — never show errors. When the bucket is enabled later, everything must work by just uncommenting the block.
- Do NOT deploy, do NOT push, do NOT run `wrangler deploy` (only `--dry-run`), do NOT call the Telegram API.
- The sandbox may have no internet: `node_modules` is already installed. Prefer zero new dependencies. If a new dev dependency is truly needed (e.g. `vitest`, `prettier`), add it to `package.json` and tell me at the end to run `npm install`.
- `@cloudflare/workers-types` must stay on `^5.x` (v4 conflicts with wrangler 4).

## 1. Code quality (rewrite the style)

- Rewrite into **readable, normally formatted TypeScript**: one statement per line, descriptive names, small functions, clear modules. No minified one-liners. Format with Prettier (2 spaces, printWidth 100).
- Suggested structure (adapt as needed):
  - `shared/` — domain types, scheduling, scoring/streaks, XP/levels, presets catalog, i18n, content (facts, quotes, timelines), validation schemas shared by worker and frontend.
  - `src/` — `app.ts` (router/state), `api.ts`, `telegram.ts`, `screens/` (onboarding/, today, progress, money, profile, task-detail, habit-detail, learn-detail, workout-log, report), `components/` (card, chip-grid, stepper, ring, heatmap, bar-chart, line-chart, sheet/modal, toast, confetti, empty-state), `styles/`.
  - `worker/` — `index.ts` (router), `routes/*`, `db/*` (queries per entity), `bot/*` (commands, callbacks, reminders, summaries, milestones, stats), `auth.ts`, `cron.ts`.
- **Tests** (vitest): scheduling (weekdays, timezones, DST), progress math, limit-task scoring, streak ≥65% rule, relapse logic, money (recurring income on 29–31, budget reset), XP/levels, initData HMAC validation, i18n completeness (every key exists in en/ru/hy), content validity (every fact has a source URL).
- Scripts: `npm run build`, `npm run typecheck:worker`, `npm test`, `npm run lint` (tsc noEmit for all), `npm run check` (all of them).

## 2. Onboarding — guided, step-by-step questions (major redesign)

Replace the current "everything on one screen" flow with a **wizard of one question per screen**, progress dots at the top, Back/Next via Telegram BackButton/MainButton, large tappable **chip grids** with emoji, and an **"➕ Other"** chip in EVERY list that opens a form to add a custom item.

Flow:
1. Language (auto-detected, confirm).
2. "Give me 6 months" intro screen (short, energetic) → challenge length (default 180, slider/presets 30/90/180/365, any 7–365) → start date.
3. **"What do you want to change?"** — multi-select areas: Quit bad habits · Body & fitness · Learn something · Mind & wellbeing · Money · Other (fully custom).
4. Then a **dedicated sub-flow for each selected area** (below).
5. Reminders: default time per task, evening summary on/off.
6. Summary screen ("Your 180-day plan") → Start.

### 2.1 Bad habits sub-flow
- Question: **"Which habits do you want to quit?"** — multi-select chips, at least: Smoking, Vaping, Alcohol, Sugar/sweets, Junk food, Energy drinks, Too much coffee, Social media, Phone before sleep, Gaming, Porn, Gambling, Impulse shopping, Procrastination, Nail biting, Swearing, Staying up late + **Other** (custom name + emoji).
- For EACH selected habit, a short follow-up screen:
  - Goal: **quit completely** (clean-days counter) or **reduce to a limit** (e.g. ≤ 30 min/day, ≤ 1 coffee/day).
  - Previous usage (e.g. cigarettes/day, drinks/week, minutes/day) and **cost per unit** (optional) → used for **money saved** and **time saved**.
  - Personal "why" (optional text) shown back as motivation.
- Habit detail screen: big clean-days counter, best streak, money/time saved, **health/benefit timeline** (§5), relapse button with optional note (trigger/cause), urge log ("I had a craving and resisted" → counts as a win).

### 2.2 Body & fitness sub-flow
- Question: **"What is your goal?"** — Lose weight · Build muscle · Endurance · Flexibility · General health · Other.
- Question: **"Which activities?"** — Gym, Home workout, Running, Walking/steps, Push-ups, Pull-ups, Squats, Plank, Yoga, Stretching, Swimming, Cycling, Football/sports, Martial arts, Dancing + Other. Each with sensible default unit/target, editable.
- Optional body metrics: start weight, goal weight, height, waist/chest/arms (user picks which).
- Also offer: Water, Sleep, Steps, Healthy eating (no junk), Protein goal.
- **Workout logging (currently missing entirely — must be real)**: a workout log screen where the user records a session: date, type, duration, and **exercises with sets × reps × weight** (add rows), plus free-text **notes**. Show history, personal records (PR) per exercise, weekly volume chart, weight chart vs goal weight.

### 2.3 Learn sub-flow
- Question: **"What do you want to learn?"** — categories:
  - **Language** → pick the language (list of ~30 common languages + Other), current level and target level (A0–C2).
  - **Profession / career skill** → Programming, Design, Marketing, Video editing, Photography, Data/Excel, Sales, Accounting, Management + Other.
  - **Creative / hobby** → Musical instrument (pick which), Drawing, Writing, Singing, Cooking, Chess + Other.
  - **Study / exams** → School subject, University course, Certification/exam (name + date) + Other.
  - **Reading** → books (title list, pages/day).
  - **Other** → fully custom.
- Each learning item: daily time target (or pages), schedule, milestones (user-defined, e.g. "Finish A1", "Build first website", "Pass exam on <date>"), and a **learning journal**: after logging, an optional "What did I learn today?" note. Language items also get a **words-learned counter**.
- Learn detail screen: total hours, hours per week chart, milestones checklist with dates, journal timeline.

### 2.4 Mind & wellbeing sub-flow
- Meditation, Journaling, Gratitude (3 things), Mood check-in, Screen-free time, Breathing, Therapy/self-reflection, Prayer, Walk in nature + Other.

### 2.5 Money sub-flow
- Currency, current balance, monthly income (recurring day), budget categories (chips: Rent, Food, Transport, Gym, Phone/Internet, Entertainment, Clothes, Education, Health + Other with amounts), savings goals (name, amount, deadline). Keep all existing Money features (expenses CRUD, calculator, rule-based "Is it worth it?" advisor) and polish them.

### 2.6 Other / Private
- Every area has **Other**, and there is a standalone **"Personal"** area for fully custom tasks.
- Any task can be marked **🔒 Private**: its name is hidden in share cards, bot reminders show only "🔒 Private task" unless the user opts in, and it is excluded from anything shared.
- **Notes everywhere**: every log entry (any task) can have an optional note; notes are visible in the task's history.

## 3. Tasks after onboarding

- Profile → "My plan": add/edit/remove areas and tasks at any time using the SAME sub-flow screens as onboarding (reuse components).
- Task detail screen for every task: stats, heatmap, chart, history with notes, edit button.
- Keep all existing rules: task types (time/count/yes-no/limit), daily or chosen weekdays, per-task reminder time, partial logging, only today + yesterday editable (server-enforced), proportional progress, streak day counts at ≥ 65%, add/remove mid-challenge, relapse resets counter but keeps history/best.

## 4. Design — energetic, motivating, still clean

The current UI is far too calm and plain. Keep it clean and native-feeling (Telegram theme colors, light/dark, safe areas, 16px inputs), but make it **energetic and rewarding**:
- **Leveling system that matches the name "Level Up"**: XP for every completed task/partial log/clean day/workout/journal entry; levels with names (e.g. Beginner → Committed → Disciplined → Unstoppable → Legend), level progress bar, level-up celebration screen.
- **Today screen hero**: big "Day 23 / 180" with a progress ring, current streak with 🔥 flame, current level + XP bar, and a **motivation card** (§5) that changes daily and reacts to the user's real data.
- **Section accent colors** (Body orange, Learn blue, Habits green, Mind purple, Money gold, Personal gray) used for chips, card edges, chart colors — on top of the Telegram theme.
- **Micro-interactions**: satisfying check animation, haptics, small confetti on completing all tasks of a day, toast "+20 XP", streak milestone celebrations (7, 14, 30, 60, 100, 180 days), level-up animation. Respect `prefers-reduced-motion`.
- Nice **empty states** with an illustration emoji and a clear call to action.
- Charts: smooth, labeled, readable in both themes; tap a bar/day to see the value.
- Typography: bold big numbers for stats, clear hierarchy. Everything must look great on a small iPhone (375px wide) and still work on desktop Telegram.
- Keep the bundle light (target < 200 KB gzipped JS total), no heavy UI frameworks.

## 5. Motivation content — real, rich, accurate

The current content is far too thin (13 facts total, 2 quotes per section). Build a proper content library in `shared/content/`:
- **Health/benefit timelines** for each bad habit with enough milestones to show something new often (aim for 10–15 milestones each where evidence exists, e.g. day 1, 2, 3, 7, 14, 21, 30, 60, 90, 180, 365): smoking, vaping, alcohol, sugar, junk food, energy drinks/caffeine, social media/phone, gaming, porn, gambling, staying up late. Each milestone: day, text in en/ru/hy, **source URL** (WHO, CDC, NHS, NIH/NIDA, Mayo Clinic, peer-reviewed studies). **Accuracy is mandatory**: no myths, no invented numbers, no fake precision (e.g. alcohol leaves the blood within hours — 30-day benefits are about sleep, liver fat, blood pressure, etc.). Where scientific evidence is weak (e.g. nail biting), use honest behavioral/benefit statements, not invented physiology. Add the "not medical advice" note.
- **Positive-habit facts** (exercise, steps, sleep, water, meditation, reading, language learning, journaling, saving money), also sourced, tied to cumulative user data ("You've walked 120,000 steps this month — …").
- **Data-driven motivation messages** (templates filled with the user's real numbers): money saved, time saved, total hours learned, words learned, PRs, kg lost/gained vs goal, longest streak, percent of challenge done, comparisons with last week.
- **Generic encouragement** for skills where facts don't apply: at least 40 lines per area, original wording (do NOT attribute quotes to famous people unless the attribution is certain and verifiable).
- All content in **English, Russian and Armenian** (proper Armenian script, natural wording — not machine-literal).
- Motivation appears: Today motivation card, after logging (toast/card), habit detail timeline ("Next milestone in 3 days: …" — curiosity hook), bot reminders, milestone messages, evening summary.

## 6. Bot improvements

- Reminders, evening summary, monthly photo reminder (only if media enabled), milestone messages and inline buttons (Done / Partial / Skip) must use the new content and respect 🔒 private tasks.
- Morning message (optional, default on, user-configurable time): today's plan + one motivation line.
- `/start` (welcome + open app button), `/today` (today's tasks with buttons), `/stats` (owner only, as before), `/help`.
- Keep rate-limit handling (429 retry_after), mark blocked users inactive.

## 7. Progress & reports

- Progress screen: overall %, level & XP, streaks, per-area summaries, heatmaps, weekly/monthly charts, weight chart, mood chart, money charts.
- Weekly report (every Monday, in app + short bot message): what improved, best day, totals, streak.
- Final report at challenge end (as in original spec).
- Sharing: image cards for any stat/chart when `media` is true (privacy-safe); when false, share a text summary via `shareMessage`/Telegram share link instead.

## 8. i18n

- English default, Russian, Armenian; auto-detect from Telegram `language_code`; switch in Profile; bot uses the same language.
- All new UI text, chips, presets, content, bot messages in all 3 languages. The i18n completeness test must pass.

## 9. Tooling / CI

- Bump GitHub Actions to versions that run on Node 24 if such majors exist (current run warns that `actions/checkout@v4`, `actions/configure-pages@v5`, `actions/setup-node@v4`, `actions/upload-artifact@v4` target deprecated Node 20). Keep the workflow otherwise the same, and add `npm test` before build.
- README: update for v2. All shell commands must work in **zsh** (my shell): no `read -p`; use plain `VAR='value'` assignments.

## 10. Finish

When done, verify: `npm run build`, `npm run typecheck:worker`, `npm test`, `npx wrangler deploy --dry-run` all pass. Then report:
1. What changed (short list), final line count.
2. New migrations to apply.
3. Exact commands I must run, in order, to release v2 (install if needed → apply migrations → `npx wrangler deploy` → `git add/commit/push`), zsh-compatible.
4. Anything you could not finish or verify.
