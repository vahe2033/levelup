# Level Up v2

Level Up is a Telegram Mini App and bot for personal challenges. v2 adds a guided plan builder, task and habit history, workout sessions, learning journals, XP, weekly reports, and morning plans. GitHub Pages serves the frontend. Cloudflare Workers and D1 run the bot and persist the account. R2 is optional.

## Upgrade the existing deployment

Use these commands from this folder in zsh. Confirm you are on the branch you intend to release. The migration works with the v1 Worker while the v2 deployment rolls out.

```zsh
npm ci
VITE_API_URL='https://your-existing-worker.workers.dev' npm run check
npx wrangler deploy --dry-run
npx wrangler d1 migrations apply levelup --remote
npx wrangler deploy
git add .github/workflows/pages.yml .prettierrc.json README.md package.json package-lock.json migrations/0002_plan_and_activity.sql shared src worker tests tsconfig.tests.json
git commit -m 'Upgrade Level Up to v2'
git push origin main
```

Keep the existing Wrangler bindings, Worker URL, GitHub repository variable, bot webhook, and secrets. Apply only pending migrations. The new migration is `0002_plan_and_activity.sql`. It adds plan and activity fields and preserves the live Worker's existing inserts.

`npm test` uses Vitest when installed and runs the same suites with Node 24's test runner otherwise. To use Vitest and format locally, run `npm install -D 'vitest@^3.2.0' 'prettier@^3.6.0'`, then run `npm test` and `npm run format`. The suite uses SQLite in memory and local test credentials.

R2 is currently disabled. The app offers Telegram text sharing and hides photo and image-card controls. To enable media later, create the private `levelup-media` bucket, uncomment the existing R2 binding in `wrangler.toml`, and deploy the Worker. The Pages build reads media availability from the API.

## Repository

```text
.github/workflows/pages.yml       GitHub Pages build and deploy
migrations/0001_init.sql          Applied v1 D1 schema
migrations/0002_plan_and_activity.sql  Additive v2 schema
shared/core.ts                    Scheduling, scoring, presets, feature access
shared/catalog.ts, activity.ts   Plan presets, XP, and reporting
shared/content/, facts.ts        Translated facts, motivation and source links
shared/i18n.ts                    English, Russian and Armenian text
src/
  main.ts                         Navigation, onboarding and profile
  platform.ts                     Telegram WebApp and authenticated API client
  context.ts                      Shared screen context
  ui.ts, style.css                Theme-aware components and layout
  editors.ts                      Section and task editors
  track.ts                        Today, wellness, progress and reports
  charts.ts                       Canvas charts and sharing
  money.ts                        Ledger, savings and purchase tools
  screens/                        Guided planner, activity and rewards
worker/
  index.ts                        Worker routes and R2
  auth.ts                         Telegram init data validation
  data.ts                         D1 persistence and validation
  bot.ts, bot-content.ts          Webhook commands, task callbacks and cron
tests/                           Domain tests and SQLite-backed Worker checks
index.html, vite.config.ts        Frontend entry point and Pages base path
package.json, tsconfig*.json      Node dependencies and TypeScript settings
wrangler.toml                     Cloudflare bindings and cron schedule
```

## New installation on Kali

### 1. Install the local tools

Install Git, curl and OpenSSL if you need them.

```zsh
sudo apt update
sudo apt install git curl openssl
```

Install Node.js 24 LTS using the Linux instructions on the [Node.js download page](https://nodejs.org/en/download). In the project directory, install the dependencies. Wrangler is included locally and is available through `npx wrangler`.

```zsh
node --version
npm --version
npm install
npx wrangler --version
npm run typecheck:worker
VITE_API_URL=https://example.invalid npm run build
```

Keep the generated `package-lock.json` with the project so GitHub Actions can use the same dependencies. The example address only checks compilation.

### 2. Create the Telegram bot and find your ID

1. Open [@BotFather](https://t.me/BotFather) in Telegram. Send `/newbot` and enter **Level Up** for the display name and **LevelUp180Bot** for the username. If Telegram reports the name is unavailable, select an available bot name and update `BOT_USERNAME` in `wrangler.toml` and `botLink` in `src/platform.ts`.
2. Keep the returned token private. Open your new bot and send it `/start` once to create an update that you can inspect for your ID.
3. Open a zsh session in this folder and use these commands. Use the `message.from.id` number on your private `/start` message. `getUpdates` is for this setup step before you set the webhook.

```zsh
LEVELUP_BOT_TOKEN='paste-token-here'
curl -fsS "https://api.telegram.org/bot${LEVELUP_BOT_TOKEN}/getUpdates" | python3 -m json.tool
LEVELUP_OWNER_ID='your-numeric-telegram-id'
LEVELUP_WEBHOOK_SECRET="$(openssl rand -hex 32)"
```

Keep that terminal open through the webhook step so the same generated webhook secret is available.

### 3. Prepare Cloudflare D1 and R2

1. Use a Cloudflare account on the Workers Free plan. If you want photos and image cards, activate R2 in the dashboard. R2 includes a free usage allowance and Cloudflare may require a payment method to activate it. Keep usage within the allowances if your budget is zero. Leave public access disabled for the bucket. [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
2. Sign in and create the resources.

```zsh
npx wrangler login
npx wrangler d1 create levelup
```

For optional photo and image support, run `npx wrangler r2 bucket create levelup-media` and uncomment the R2 binding.

3. In the `[[d1_databases]]` block of `wrangler.toml`, add the `database_id` line that the create command prints. Apply the initial migration.

```zsh
npx wrangler d1 migrations apply levelup --remote
```

4. Set the Worker secrets and deploy. If Wrangler asks to create the Worker when adding the first secret, accept. Copy the HTTPS Worker URL it prints.

```zsh
printf '%s' "$LEVELUP_BOT_TOKEN" | npx wrangler secret put BOT_TOKEN
printf '%s' "$LEVELUP_WEBHOOK_SECRET" | npx wrangler secret put WEBHOOK_SECRET
printf '%s' "$LEVELUP_OWNER_ID" | npx wrangler secret put OWNER_ID
npx wrangler deploy
LEVELUP_WORKER_URL='https://your-worker.workers.dev'
```

5. In Cloudflare, open **Workers & Pages → levelup → Settings → Triggers** and check for the every-minute `* * * * *` trigger. Wrangler installs it from the configuration. [Worker cron setup](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

### 4. Publish the frontend

Use the GitHub account that owns the public repository. If your repo already exists, use it and skip the create command. Run `gh auth status` to check which GitHub account is active.

```zsh
git init -b main
gh repo create vahe2033/levelup --public
git remote add origin https://github.com/vahe2033/levelup.git
gh variable set VITE_API_URL --repo vahe2033/levelup --body "$LEVELUP_WORKER_URL"
```

In the GitHub repository, go to **Settings → Pages → Build and deployment** and choose **GitHub Actions**. Then commit and push the files. Open the **Actions** tab and wait for **Deploy Level Up to GitHub Pages** to finish. [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

```zsh
git add .
git commit -m "Build Level Up Telegram Mini App"
git push -u origin main
```

The app URL is **https://vahe2033.github.io/levelup/**. If the GitHub owner or repository path changes, update the Worker’s `APP_URL` and Vite’s `base`.

### 5. Connect the bot and Mini App

Register the Worker webhook with the same secret you set in Cloudflare.

```zsh
curl -fsS -X POST "https://api.telegram.org/bot${LEVELUP_BOT_TOKEN}/setWebhook" \
  --data-urlencode "url=${LEVELUP_WORKER_URL}/webhook" \
  --data-urlencode "secret_token=${LEVELUP_WEBHOOK_SECRET}" \
  --data-urlencode 'allowed_updates=["message","callback_query"]'
curl -fsS "https://api.telegram.org/bot${LEVELUP_BOT_TOKEN}/getWebhookInfo"
unset LEVELUP_BOT_TOKEN LEVELUP_WEBHOOK_SECRET LEVELUP_OWNER_ID
```

In BotFather, use `/newapp` if you want a direct Mini App link and use the Pages URL when asked. For the chat menu, use `/setmenubutton`, choose the bot, and enter **Level Up** and the Pages URL. The Worker also sets the private chat menu on `/start`. [Telegram Mini Apps](https://core.telegram.org/bots/webapps) · [Telegram Bot API](https://core.telegram.org/bots/api#setwebhook)

### 6. Test with Telegram on two phones

1. On the iPhone, open your bot, send `/start`, and tap **Open Level Up**. Create a seven-day challenge starting today with Body, Learn, Bad habits, Mind and Money. Leave one section disabled to verify the section controls.
2. Finish the guided plan, then log a task with Done and another with Partial. Select Yesterday and confirm that the app accepts edits only if that day belongs to the challenge. Check the progress ring, heatmaps, and totals. Change the language and toggle the Telegram dark theme.
3. Set a reminder for a scheduled day a few minutes ahead. Leave the task incomplete and use the bot’s buttons when the reminder arrives. Reopen the app and verify the log. Try the amount reply on a different task. Use `/stats` to verify your owner ID.
4. Check workout history, learning notes, words learned, XP, and the next weekly report. Add an expense and edit it. Create a monthly income rule using today’s day of the month, reopen twice, and check for a single payment. Add a budget and savings goal, then verify the advisor and overall progress numbers.
5. Verify text sharing with R2 disabled, including a report containing a private task. If R2 is enabled, upload a before photo and test sharing a chart to Chats and Stories on a supported Telegram version.
6. On the second phone, open the bot with the same account and check that the data match. Open it with a second account and confirm it starts with onboarding and has no access to the first account's history or photo. Test Russian and Armenian and try a second timezone. Use the second account to test deleting all data.
7. Start a new challenge from Profile and verify the previous challenge appears in history. On Telegram Desktop or Web, verify opening, editing tasks, and sharing through the available controls.

## Operations and updates

- Push frontend code to `main` for Pages to rebuild. When the Worker URL changes, update the repository’s `VITE_API_URL` variable and re-run the workflow.
- For backend updates, run `npm run typecheck:worker`, apply any new migrations with `npx wrangler d1 migrations apply levelup --remote`, then run `npx wrangler deploy`. Keep applied migration files in version control and add a new numbered SQL file for schema changes.
- Use `npx wrangler tail` to inspect Worker errors. Use `getWebhookInfo` for Telegram delivery errors. Preserve the Worker URL and webhook secret across ordinary redeploys.
- The Money ledger uses the local date. The cron applies recurring rules near local midnight. Opening the app also catches up on due entries. A rule on the 29th–31st uses the last day in shorter months. Currency changes relabel and round the recorded amounts without fetching exchange rates.
- Photos are private. Sharing always produces a separate, expiring card URL. Load the photos in the report first if you want to include them in a shared final-report card.
- D1, R2, Workers, and GitHub have usage allowances. Reminder delivery is throttled and queues for later retry. Keep track of quotas as usage grows. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

## Telegram Stars later

Users already have a `free` or `premium` plan and shared `hasFeature` access checks. For a subscription, add a migration for Telegram charge IDs and entitlement dates, verify Telegram payment events at the webhook, handle repeats idempotently, and update plan access when a paid term expires. Keep the Worker as the authority for premium permissions and let the frontend use the same feature flags to show feature availability. [Telegram Stars payments](https://core.telegram.org/bots/payments-stars)
