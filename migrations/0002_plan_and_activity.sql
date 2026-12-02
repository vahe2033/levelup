ALTER TABLE users ADD COLUMN morning INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN morning_time TEXT NOT NULL DEFAULT '08:00';
ALTER TABLE users ADD COLUMN private_bot INTEGER NOT NULL DEFAULT 0;
ALTER TABLE challenges ADD COLUMN body_plan TEXT NOT NULL DEFAULT '{}';
ALTER TABLE tasks ADD COLUMN private INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN settings TEXT NOT NULL DEFAULT '{}';
-- Side tables preserve the positional INSERT statements in the live v1 Worker.
CREATE TABLE log_details (
  task_id TEXT NOT NULL,
  day TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  words INTEGER NOT NULL DEFAULT 0 CHECK(words>=0),
  PRIMARY KEY(task_id,day),
  FOREIGN KEY(task_id,day) REFERENCES logs(task_id,day) ON DELETE CASCADE
);
CREATE TABLE relapse_details (
  task_id TEXT NOT NULL,
  day TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  PRIMARY KEY(task_id,day),
  FOREIGN KEY(task_id,day) REFERENCES relapses(task_id,day) ON DELETE CASCADE
);
CREATE TABLE milestone_details (
  milestone_id TEXT PRIMARY KEY REFERENCES milestones(id) ON DELETE CASCADE,
  task_group TEXT,
  deadline TEXT
);
CREATE INDEX milestone_details_group ON milestone_details(task_group);
CREATE TABLE workouts (
  id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  activity TEXT NOT NULL,
  minutes REAL NOT NULL CHECK(minutes>0),
  exercises TEXT NOT NULL CHECK(json_valid(exercises)),
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX workouts_challenge_day ON workouts(challenge_id,day);
CREATE TABLE urges (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX urges_task_day ON urges(task_id,day);
