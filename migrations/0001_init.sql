CREATE TABLE users (
  id INTEGER PRIMARY KEY, language TEXT NOT NULL DEFAULT 'en',
  timezone TEXT NOT NULL DEFAULT 'UTC', timezone_set INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'AMD',
  plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free','premium')),
  reminders INTEGER NOT NULL DEFAULT 1, evening INTEGER NOT NULL DEFAULT 1,
  bot_active INTEGER NOT NULL DEFAULT 0, last_seen INTEGER NOT NULL, created INTEGER NOT NULL,
  balance INTEGER NOT NULL DEFAULT 0, deleting INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE challenges (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start TEXT NOT NULL, end TEXT NOT NULL, days INTEGER NOT NULL CHECK(days BETWEEN 7 AND 365),
  closed TEXT, sections TEXT NOT NULL CHECK(json_valid(sections))
);
CREATE INDEX challenges_owner ON challenges(user_id,start);
CREATE UNIQUE INDEX challenge_open ON challenges(user_id) WHERE closed IS NULL;
CREATE TABLE tasks (
  id TEXT PRIMARY KEY, challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  section TEXT NOT NULL, name TEXT NOT NULL, emoji TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('time','count','yes','limit')),
  unit TEXT NOT NULL, target REAL NOT NULL CHECK(target>0), weekdays INTEGER NOT NULL CHECK(weekdays BETWEEN 1 AND 127),
  reminder TEXT, added TEXT NOT NULL, removed TEXT, preset TEXT, group_id TEXT NOT NULL,
  habit_cost REAL NOT NULL DEFAULT 0, habit_minutes REAL NOT NULL DEFAULT 0
);
CREATE INDEX tasks_challenge ON tasks(challenge_id,added,removed);
CREATE TABLE logs (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, day TEXT NOT NULL,
  value REAL NOT NULL CHECK(value>=0), PRIMARY KEY(task_id,day)
);
CREATE TABLE section_periods (
  challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  section TEXT NOT NULL, start TEXT NOT NULL, end TEXT, PRIMARY KEY(challenge_id,section,start)
);
CREATE TABLE wellness (
  id TEXT PRIMARY KEY, challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  day TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('mood','journal','weight','measurement','photo')),
  name TEXT NOT NULL, value REAL, content TEXT
);
CREATE INDEX wellness_challenge ON wellness(challenge_id,kind,day);
CREATE TABLE milestones (
  id TEXT PRIMARY KEY, challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  label TEXT NOT NULL, achieved TEXT
);
CREATE INDEX milestones_challenge ON milestones(challenge_id);
CREATE TABLE relapses (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, day TEXT NOT NULL,
  PRIMARY KEY(task_id,day)
);
CREATE TABLE budgets (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), UNIQUE(user_id,name)
);
CREATE TABLE recurring (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK(amount>0), note TEXT NOT NULL,
  monthday INTEGER NOT NULL CHECK(monthday BETWEEN 1 AND 31), first_month TEXT NOT NULL
);
CREATE INDEX recurring_owner ON recurring(user_id);
CREATE TABLE transactions (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('income','expense')), amount INTEGER NOT NULL CHECK(amount>0),
  category TEXT NOT NULL, note TEXT NOT NULL, day TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX transactions_owner_day ON transactions(user_id,day);
CREATE TABLE goals (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  label TEXT NOT NULL, target INTEGER NOT NULL CHECK(target>0),
  saved INTEGER NOT NULL DEFAULT 0 CHECK(saved>=0), deadline TEXT NOT NULL
);
CREATE INDEX goals_challenge ON goals(challenge_id);
CREATE TABLE deliveries (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL, expires INTEGER NOT NULL, status TEXT NOT NULL,
  retry_at INTEGER NOT NULL DEFAULT 0, task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  message_id INTEGER, partial_id INTEGER
);
CREATE INDEX deliveries_due ON deliveries(status,retry_at,expires);
CREATE INDEX users_bot ON users(bot_active,reminders,id);
CREATE INDEX users_activity ON users(last_seen);
CREATE INDEX users_created ON users(created);
CREATE TABLE cron_state (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
