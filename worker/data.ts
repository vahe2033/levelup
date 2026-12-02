import { catalog } from '../shared/catalog';
import type { BodyPlan, TaskSettings, Workout, Urge } from '../shared/activity';
import { bodyPlan, exerciseRows, reminderTime, taskSettings } from './validation';
import { addDay, local, language, sections, presets, currencies, currencyScale, scheduled, score, type User, type State, type Detail, type Challenge, type Task, type Log, type Period, type Goal, type Wellness, type Milestone, type Section, type Transaction, type Budget, type Recurring } from '../shared/core';
export interface Env {
  DB: D1Database;
  MEDIA?: R2Bucket;
  APP_URL: string;
  BOT_USERNAME: string;
  BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
  OWNER_ID: string;
}
export class Problem extends Error {
  constructor(public status = 400) {
    super('invalid');
  }
}
export const statement = (env: Env, sql: string, ...params: unknown[]) => env.DB.prepare(sql).bind(...params);
export async function all<T>(env: Env, sql: string, ...params: unknown[]) {
  return (await statement(env, sql, ...params).all<T>()).results;
}
export const one = <T,>(env: Env, sql: string, ...params: unknown[]) => statement(env, sql, ...params).first<T>();
export const run = (env: Env, sql: string, ...params: unknown[]) => statement(env, sql, ...params).run();
export const id = () => crypto.randomUUID();
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Problem();
  return value as Record<string, unknown>;
}
export function str(value: unknown, max = 200, min = 1) {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max) throw new Problem();
  return value.trim();
}
export function num(value: unknown, min = 0, max = 1e9, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || integer && !Number.isInteger(value)) throw new Problem();
  return value;
}
export function date(value: unknown) {
  const day = str(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || addDay(day, 0) !== day || day < '1970-01-01' || day > '2100-12-31') throw new Problem();
  return day;
}
function choice<T extends string>(value: unknown, choices: readonly T[]): T {
  if (!choices.includes(value as T)) throw new Problem();
  return value as T;
}
function toggle(x: unknown) {
  if (typeof x !== 'boolean') throw new Problem();
  return Number(x);
}
function money(value: unknown, currency: string, minimum = 0) {
  const scale = currencyScale(currency);
  const scaled = num(value, minimum, -1 + 1e12) * scale;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-4) throw new Problem();
  return Math.round(scaled);
}
const challengeRow = (row: Omit<Challenge, 'sections' | 'body_plan'> & {
  sections: string;
  body_plan?: string;
}): Challenge => ({
  ...row,
  sections: JSON.parse(row.sections),
  body_plan: JSON.parse(row.body_plan ?? '{}') as BodyPlan
});
type ChallengeRow = Parameters<typeof challengeRow>[0];
export async function user(env: Env, uid: number, lang?: string, bot = false, deviceZone?: string) {
  const now = Date.now();
  let timezone = 'UTC',
    zoneSet = 0;
  if (deviceZone && deviceZone.length <= 100) {
    try {
      local(new Date(), deviceZone);
      timezone = deviceZone;
      zoneSet = 1;
    } catch {/* Retain the default until a valid zone is supplied. */}
  }
  await run(env, `INSERT INTO users(id,language,timezone,timezone_set,last_seen,created,bot_active) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,bot_active=max(users.bot_active,excluded.bot_active),
    timezone=CASE WHEN users.timezone_set=0 AND excluded.timezone_set=1 THEN excluded.timezone ELSE users.timezone END,
    timezone_set=max(users.timezone_set,excluded.timezone_set)
    WHERE users.deleting=0`, uid, language(lang), timezone, zoneSet, now, now, Number(bot));
  const result = await one<User>(env, 'SELECT * FROM users WHERE id=?', uid);
  if (!result) throw new Problem(409);
  return result;
}
export async function current(env: Env, uid: number) {
  const row = await one<ChallengeRow>(env, 'SELECT * FROM challenges WHERE user_id=? AND closed IS NULL', uid);
  return row ? challengeRow(row) : null;
}
export async function detail(env: Env, challenge: Challenge, full = true): Promise<Detail> {
  const c = challenge.id;
  const [tasks, logs, periods, goals, wellness, milestones, relapses, workouts, urges] = await Promise.all([all<Omit<Task, 'settings'> & {
    settings: string;
  }>(env, 'SELECT * FROM tasks WHERE challenge_id=? ORDER BY added,rowid', c), all<Log>(env, `SELECT l.*,coalesce(n.note,'') note,coalesce(n.words,0) words
      FROM logs l JOIN tasks t ON t.id=l.task_id LEFT JOIN log_details n ON n.task_id=l.task_id AND n.day=l.day
      WHERE t.challenge_id=? ORDER BY l.day`, c), all<Period>(env, 'SELECT section,start,end FROM section_periods WHERE challenge_id=?', c), full ? all<Goal>(env, 'SELECT id,label,target,saved,deadline FROM goals WHERE challenge_id=? ORDER BY deadline', c) : [], full ? all<Wellness>(env, "SELECT id,day,kind,name,value,CASE WHEN kind='photo' THEN NULL ELSE content END AS content FROM wellness WHERE challenge_id=? ORDER BY day,rowid", c) : [], full ? all<Milestone>(env, `SELECT m.id,m.label,m.achieved,d.task_group,d.deadline FROM milestones m
      LEFT JOIN milestone_details d ON d.milestone_id=m.id WHERE m.challenge_id=? ORDER BY m.rowid`, c) : [], all<Omit<Log, 'value'>>(env, `SELECT r.*,coalesce(n.note,'') note FROM relapses r JOIN tasks t ON t.id=r.task_id
      LEFT JOIN relapse_details n ON n.task_id=r.task_id AND n.day=r.day WHERE t.challenge_id=? ORDER BY r.day`, c), full ? all<Omit<Workout, 'exercises'> & {
    exercises: string;
  }>(env, 'SELECT * FROM workouts WHERE challenge_id=? ORDER BY day DESC,rowid DESC', c) : [], full ? all<Urge>(env, 'SELECT r.* FROM urges r JOIN tasks t ON t.id=r.task_id WHERE t.challenge_id=? ORDER BY r.day DESC,r.rowid DESC', c) : []]);
  return {
    challenge,
    tasks: tasks.map(task => ({
      ...task,
      settings: JSON.parse(task.settings) as TaskSettings
    })),
    logs,
    periods,
    goals,
    wellness,
    milestones,
    relapses,
    workouts: workouts.map(row => ({
      ...row,
      exercises: JSON.parse(row.exercises)
    })),
    urges
  };
}
export function accrueStatement(env: Env, today: string, scope: {
  uid: number;
} | {
  timezone: string;
}) {
  const isUser = 'uid' in scope;
  return statement(env, `WITH RECURSIVE months(id,user_id,amount,note,monthday,month) AS (
    SELECT r.id,r.user_id,r.amount,r.note,r.monthday,r.first_month FROM recurring r
    JOIN users u ON u.id=r.user_id WHERE ${isUser ? 'u.id' : 'u.timezone'}=? AND u.deleting=0 AND r.first_month<=substr(?,1,7)
    UNION ALL SELECT id,user_id,amount,note,monthday,strftime('%Y-%m',month||'-01','+1 month')
    FROM months WHERE month<substr(?,1,7)
  ), due AS (
    SELECT *,month||'-'||printf('%02d',min(monthday,CAST(strftime('%d',month||'-01','+1 month','-1 day') AS INTEGER))) AS day FROM months
  )
  INSERT OR IGNORE INTO transactions(id,user_id,kind,amount,category,note,day)
    SELECT 'r:'||id||':'||month,user_id,'income',amount,'',note,day FROM due WHERE day<=?`, isUser ? scope.uid : scope.timezone, today, today, today);
}
export async function accrue(env: Env, uid: number, today: string) {
  await accrueStatement(env, today, {
    uid
  }).run();
}
export async function state(env: Env, u: User, today: string): Promise<State> {
  const challenge = await current(env, u.id);
  if (challenge?.sections.includes('money')) await accrue(env, u.id, today);
  const [active, history, budgets, recurring, transactions] = await Promise.all([challenge ? detail(env, challenge) : null, all<ChallengeRow>(env, 'SELECT * FROM challenges WHERE user_id=? ORDER BY start DESC,rowid DESC', u.id), all<Budget>(env, 'SELECT id,name,amount FROM budgets WHERE user_id=? ORDER BY name', u.id), all<Recurring>(env, 'SELECT id,note,amount,monthday FROM recurring WHERE user_id=? ORDER BY monthday', u.id), all<Transaction>(env, 'SELECT id,kind,amount,category,note,day FROM transactions WHERE user_id=? AND day<=? AND deleted=0 ORDER BY day DESC,rowid DESC', u.id, today)]);
  const {
    id,
    language,
    timezone,
    currency,
    plan,
    reminders,
    evening,
    balance,
    morning,
    morning_time,
    private_bot
  } = u;
  return {
    capabilities: {
      media: !!env.MEDIA
    },
    user: {
      id,
      language,
      timezone,
      currency,
      plan,
      reminders,
      evening,
      balance,
      morning,
      morning_time,
      private_bot
    },
    today,
    active,
    history: history.map(challengeRow),
    money: {
      budgets,
      recurring,
      transactions
    }
  };
}
function sectionList(value: unknown) {
  if (!Array.isArray(value) || value.length > sections.length) throw new Problem();
  return [...new Set(value.map(v => choice(v, sections)))];
}
function taskData(value: unknown, enabled: Section[], currency: string) {
  const x = object(value);
  const section = choice(x.section, enabled);
  const kind = choice(x.kind, ['time', 'count', 'limit', 'yes'] as const);
  const preset = x.preset == null ? null : choice(x.preset, [...presets.filter(p => p[0] === section).map(p => p[1]), ...catalog[section].map(p => p[0])]);
  const reminder = x.reminder ? str(x.reminder, 5) : null;
  if (reminder && !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminder)) throw new Problem();
  const settings = taskSettings(x.settings);
  const baseline = (settings.baseline ?? 0) / (settings.period === 'week' ? 7 : 1);
  const cost = baseline ? Math.round(baseline * (settings.costPerUnit ?? 0) * currencyScale(currency)) : money(x.habit_cost ?? 0, currency);
  const minutes = baseline ? num(baseline * (settings.minutesPerUnit ?? 0), 0, 1440) : num(x.habit_minutes ?? 0, 0, 1440);
  return {
    section,
    kind,
    preset,
    reminder,
    name: str(x.name, 100),
    emoji: str(x.emoji, 24, 0),
    unit: kind === 'yes' ? '' : kind === 'time' ? choice(x.unit, ['min', 'hours'] as const) : str(x.unit, 40),
    target: kind === 'yes' ? 1 : num(x.target, 0.000001),
    weekdays: num(x.weekdays, 1, 127, true),
    cost: section === 'habits' ? cost : 0,
    minutes: section === 'habits' ? minutes : 0,
    private: x.private === 0 || x.private === 1 ? x.private : toggle(x.private ?? false),
    settings,
    milestone: x.milestone ? str(x.milestone, 160) : null
  };
}
const taskColumns = 'id,challenge_id,section,name,emoji,kind,unit,target,weekdays,reminder,added,preset,group_id,habit_cost,habit_minutes,private,settings';
function taskValues(c: string, task: ReturnType<typeof taskData>, added: string, group: string, key: string) {
  return [key, c, task.section, task.name, task.emoji, task.kind, task.unit, task.target, task.weekdays, task.reminder, added, task.preset, group, task.cost, task.minutes, task.private, JSON.stringify(task.settings)];
}
function insertRows(env: Env, table: string, columns: string, rows: unknown[][]) {
  if (!rows.length) return [];
  const slots = rows[0].map(() => '?').join(',');
  const size = Math.floor(100 / rows[0].length);
  const result: D1PreparedStatement[] = [];
  for (let offset = 0; offset < rows.length; offset += size) {
    const chunk = rows.slice(offset, offset + size);
    result.push(statement(env, `INSERT INTO ${table}(${columns}) VALUES ${chunk.map(() => `(${slots})`).join(',')}`, ...chunk.flat()));
  }
  return result;
}
function insertTask(env: Env, c: string, task: ReturnType<typeof taskData>, added: string, group: string = id(), key: string = id()) {
  return insertRows(env, 'tasks', taskColumns, [taskValues(c, task, added, group, key)])[0];
}
function insertPlanTasks(env: Env, challenge: string, day: string, tasks: {
  task: ReturnType<typeof taskData>;
  key: string;
}[]) {
  const milestones = tasks.filter(({
    task
  }) => task.section === 'learn' && task.milestone).map(({
    task,
    key
  }) => ({
    id: id(),
    label: task.milestone,
    group: key,
    deadline: task.settings.examDate ?? null
  }));
  return [...insertRows(env, 'tasks', taskColumns, tasks.map(({
    task,
    key
  }) => taskValues(challenge, task, day, key, key))), ...insertRows(env, 'milestones', 'id,challenge_id,label', milestones.map(row => [row.id, challenge, row.label])), ...insertRows(env, 'milestone_details', 'milestone_id,task_group,deadline', milestones.map(row => [row.id, row.group, row.deadline]))];
}
export async function record(env: Env, uid: number, taskId: string, day: string, value: number, today: string, relapse = false, note?: string, words?: number, urge = false) {
  if (day !== today && day !== addDay(today, -1)) throw new Problem(403);
  const row = await one<Task & {
    challenge_id: string;
    start: string;
    end: string;
    closed: string | null;
  }>(env, `SELECT t.*,c.start,c.end,c.closed FROM tasks t
    JOIN challenges c ON c.id=t.challenge_id JOIN users u ON u.id=c.user_id
    WHERE t.id=? AND c.user_id=? AND u.deleting=0`, taskId, uid);
  if (!row || day < row.start || day > row.end || row.closed && day > row.closed) throw new Problem(403);
  const periods = await all<Period>(env, 'SELECT section,start,end FROM section_periods WHERE challenge_id=?', row.challenge_id);
  if (!scheduled(row, day, periods)) throw new Problem(403);
  if (row.kind === 'yes') num(value, 0, 1, true);else num(value);
  if ((relapse || urge) && row.section !== 'habits') throw new Problem();
  if (relapse && row.kind === 'limit') value = row.target * 2;
  if (words && row.preset !== 'languageTask') throw new Problem();
  if (urge) {
    await run(env, 'INSERT INTO urges(id,task_id,day,note) VALUES(?,?,?,?)', id(), taskId, day, note ?? '');
    return 0;
  }
  const statements = [statement(env, `INSERT INTO logs VALUES(?,?,?) ON CONFLICT(task_id,day) DO UPDATE SET value=excluded.value`, taskId, day, value)];
  if (note !== undefined || words !== undefined) statements.push(statement(env, `INSERT INTO log_details VALUES(?,?,coalesce(?,''),coalesce(?,0))
    ON CONFLICT(task_id,day) DO UPDATE SET note=coalesce(?,log_details.note),words=coalesce(?,log_details.words)`, taskId, day, note ?? null, words ?? null, note ?? null, words ?? null));
  if (relapse) {
    statements.push(statement(env, 'INSERT OR IGNORE INTO relapses VALUES(?,?)', taskId, day));
    if (note !== undefined) statements.push(statement(env, `INSERT INTO relapse_details VALUES(?,?,?)
      ON CONFLICT(task_id,day) DO UPDATE SET note=excluded.note`, taskId, day, note));
  }
  await env.DB.batch(statements);
  return score(row, value);
}
function insertMilestone(env: Env, challenge: string, label: string, group: string | null, deadline: string | null) {
  const key = id();
  return [statement(env, 'INSERT INTO milestones VALUES(?,?,?,NULL)', key, challenge, label), ...(group || deadline ? [statement(env, 'INSERT INTO milestone_details VALUES(?,?,?)', key, group, deadline)] : [])];
}
function initialMoney(env: Env, uid: number, challenge: string, currency: string, today: string, value: unknown) {
  if (value == null) return [];
  const setup = object(value);
  const queries: D1PreparedStatement[] = [];
  const positive = (amount: unknown) => Math.max(1, money(amount, currency, .000001));
  if (setup.income !== undefined && setup.income !== 0) {
    queries.push(statement(env, 'INSERT INTO recurring VALUES(?,?,?,?,?,?)', id(), uid, positive(setup.income), str(setup.incomeNote, 120), num(setup.monthday, 1, 31, true), today.slice(0, 7)));
  }
  if (setup.incomes !== undefined) {
    if (!Array.isArray(setup.incomes) || setup.incomes.length > 50) throw new Problem();
    for (const item of setup.incomes) {
      const source = object(item);
      queries.push(statement(env, 'INSERT INTO recurring VALUES(?,?,?,?,?,?)', id(), uid, positive(source.amount), str(source.note, 120), num(source.monthday, 1, 31, true), today.slice(0, 7)));
    }
  }
  if (setup.budgets !== undefined) {
    if (!Array.isArray(setup.budgets) || setup.budgets.length > 50) throw new Problem();
    for (const item of setup.budgets) {
      const budget = object(item);
      queries.push(statement(env, 'INSERT INTO budgets VALUES(?,?,?,?) ON CONFLICT(user_id,name) DO UPDATE SET amount=excluded.amount', id(), uid, str(budget.name, 80), positive(budget.amount)));
    }
  }
  const goals = setup.goals !== undefined ? setup.goals : setup.goal ? [setup.goal] : [];
  if (!Array.isArray(goals) || goals.length > 30) throw new Problem();
  for (const item of goals) {
    const goal = object(item);
    queries.push(statement(env, 'INSERT INTO goals VALUES(?,?,?,?,?,?,?)', id(), uid, challenge, str(goal.label, 100), positive(goal.target), 0, date(goal.deadline)));
  }
  queries.push(accrueStatement(env, today, {
    uid
  }));
  if (setup.balance !== undefined) {
    const shift = 1e10;
    const initial = money(num(setup.balance, -shift, shift) + shift, currency) - money(shift, currency);
    queries.push(statement(env, `UPDATE users SET balance=?-coalesce((SELECT sum(CASE kind WHEN 'income' THEN amount ELSE -amount END)
      FROM transactions WHERE user_id=? AND day<=? AND deleted=0),0) WHERE id=?`, initial, uid, today, uid));
  }
  return queries;
}
/** Currency changes relabel amounts; only the minor-unit scale (e.g. USD cents vs AMD) needs adjusting. */
function rescaleMoney(env: Env, uid: number, from: string, to: string) {
  const factor = currencyScale(to) / currencyScale(from);
  if (from === to || factor === 1) return [];
  const statements = [];
  for (const [table, column] of [['transactions', 'amount'], ['budgets', 'amount'], ['recurring', 'amount'], ['goals', 'target'], ['goals', 'saved']]) {
    const rounding = column === 'saved' ? 'round(' + column + ' * ?,0)' : 'max(1,round(' + column + ' * ?,0))';
    statements.push(statement(env, `UPDATE ${table} SET ${column}=${rounding} WHERE user_id=?`, factor, uid));
  }
  statements.push(statement(env, 'UPDATE tasks SET habit_cost=round(habit_cost * ?,0) WHERE challenge_id IN (SELECT id FROM challenges WHERE user_id=?)', factor, uid));
  statements.push(statement(env, 'UPDATE users SET balance=round(balance * ?,0) WHERE id=?', factor, uid));
  return statements;
}
export async function mutation(env: Env, u: User, today: string, path: string, x: Record<string, unknown>) {
  const uid = u.id;
  const c = await current(env, uid);
  const key = () => str(x.id, 100);
  if (path === 'profile') {
    const timezone = str(x.timezone, 100);
    try {
      local(new Date(), timezone);
    } catch {
      throw new Problem();
    }
    const currency = choice(x.currency, currencies);
    const statements = rescaleMoney(env, uid, u.currency, currency);
    statements.push(statement(env, 'UPDATE users SET language=?,timezone=?,timezone_set=1,currency=?,reminders=?,evening=?,morning=?,morning_time=?,private_bot=? WHERE id=?', choice(x.language, ['en', 'ru', 'hy']), timezone, currency, toggle(x.reminders), toggle(x.evening), x.morning === undefined ? u.morning ?? 1 : toggle(x.morning), x.morning_time === undefined ? u.morning_time ?? '08:00' : reminderTime(x.morning_time), x.private_bot === undefined ? u.private_bot ?? 0 : toggle(x.private_bot), uid));
    await env.DB.batch(statements);
    return;
  }
  if (path === 'challenge') {
    const start = date(x.start),
      days = num(x.days, 7, 365, true),
      end = addDay(start, days - 1);
    if (end < today || end > '2100-12-31' || c && today <= c.end && x.restart !== true) throw new Problem(409);
    const enabled = sectionList(x.sections),
      challenge = id();
    if (!Array.isArray(x.tasks) || x.tasks.length > 150) throw new Problem();
    const currency = choice(x.currency ?? u.currency, currencies);
    const tasks = x.tasks.map(input => ({
      task: taskData(input, enabled, currency),
      key: id()
    }));
    const config = object(x.setup ?? {});
    const plan = enabled.includes('body') ? bodyPlan(config.body) : {};
    const wallet = enabled.includes('money') ? initialMoney(env, uid, challenge, currency, today, config.money) : [];
    await env.DB.batch([...rescaleMoney(env, uid, u.currency, currency), statement(env, 'UPDATE challenges SET closed=min(end,?) WHERE user_id=? AND id=? AND closed IS NULL', today, uid, c?.id ?? ''), statement(env, 'UPDATE users SET language=?,currency=?,evening=?,morning=?,morning_time=? WHERE id=?', choice(x.language, ['en', 'ru', 'hy']), currency, config.evening === undefined ? u.evening : toggle(config.evening), config.morning === undefined ? u.morning ?? 1 : toggle(config.morning), reminderTime(config.morningTime ?? u.morning_time ?? '08:00'), uid), statement(env, 'INSERT INTO challenges(id,user_id,start,end,days,sections,body_plan) VALUES(?,?,?,?,?,?,?)', challenge, uid, start, end, days, JSON.stringify(enabled), JSON.stringify(plan)), ...enabled.map(s => statement(env, 'INSERT INTO section_periods VALUES(?,?,?,NULL)', challenge, s, start)), ...insertPlanTasks(env, challenge, start, tasks), ...wallet]);
    return;
  }
  if (path === 'log' || path === 'relapse' || path === 'urge') {
    await record(env, uid, key(), date(x.day), path === 'log' ? num(x.value) : 0, today, path === 'relapse', x.note === undefined ? undefined : str(x.note, 2000, 0), x.words === undefined ? undefined : num(x.words, 0, 100000, true), path === 'urge');
    return;
  }
  if (!c || c.closed) throw new Problem(403);
  if (today > c.end && ['sections', 'task', 'wellness', 'milestone', 'goal', 'workout', 'body-plan', 'plan-add'].includes(path)) throw new Problem(403);
  const added = today < c.start ? c.start : today;
  if (path === 'sections' || path === 'plan-add') {
    const area = path === 'plan-add' ? choice(x.section, sections) : null;
    const enabled = area ? [...new Set([...c.sections, area])] : sectionList(x.sections);
    const plan = area === 'body' ? bodyPlan(x.body) : null;
    const steps = [statement(env, 'UPDATE challenges SET sections=? WHERE id=?', JSON.stringify(enabled), c.id), ...c.sections.filter(s => !enabled.includes(s)).map(s => statement(env, `UPDATE section_periods SET end=CASE WHEN EXISTS(SELECT 1 FROM logs l JOIN tasks t ON t.id=l.task_id
        WHERE t.challenge_id=? AND t.section=? AND l.day=?) THEN ? ELSE ? END WHERE challenge_id=? AND section=? AND end IS NULL`, c.id, s, added, addDay(added, 1), added, c.id, s)), ...enabled.filter(s => !c.sections.includes(s)).flatMap(s => [statement(env, 'UPDATE section_periods SET end=NULL WHERE challenge_id=? AND section=? AND end>=?', c.id, s, added), statement(env, `INSERT INTO section_periods SELECT ?,?,?,NULL WHERE NOT EXISTS
          (SELECT 1 FROM section_periods WHERE challenge_id=? AND section=? AND end IS NULL)`, c.id, s, added, c.id, s)])];
    if (area) {
      if (!Array.isArray(x.tasks) || x.tasks.length > 150) throw new Problem();
      const count = await one<{
        n: number;
      }>(env, 'SELECT count(*) n FROM tasks WHERE challenge_id=? AND removed IS NULL', c.id);
      if ((count?.n ?? 0) + x.tasks.length > 150) throw new Problem(409);
      const additions = x.tasks.map(input => ({
        task: taskData(input, [area], u.currency),
        key: id()
      }));
      steps.push(...insertPlanTasks(env, c.id, added, additions));
      if (plan) steps.push(statement(env, 'UPDATE challenges SET body_plan=? WHERE id=?', JSON.stringify(plan), c.id));
      if (area === 'money') steps.push(...initialMoney(env, uid, c.id, u.currency, today, x.money));
    }
    await env.DB.batch(steps);
    return;
  }
  if (path === 'task') {
    const old = x.id ? await one<Task>(env, 'SELECT * FROM tasks WHERE id=? AND challenge_id=? AND removed IS NULL', key(), c.id) : null;
    if (x.id && !old) throw new Problem(404);
    const task = x.remove === true ? null : taskData({
      ...x,
      private: x.private ?? old?.private
    }, c.sections, u.currency);
    if (!task && !old) throw new Problem();
    const count = await one<{
      n: number;
    }>(env, 'SELECT count(*) n FROM tasks WHERE challenge_id=?', c.id);
    if (!old && count && count.n >= 600) throw new Problem(409);
    const steps = [];
    if (old) steps.push(statement(env, 'UPDATE tasks SET removed=? WHERE id=?', added, old.id));
    if (task) {
      const next = id();
      const todayLog = old ? await one<Log>(env, 'SELECT * FROM logs WHERE task_id=? AND day=?', old.id, added) : null;
      if (old && todayLog) {
        steps.length = 0;
        steps.push(statement(env, 'UPDATE tasks SET removed=? WHERE id=?', addDay(added, 1), old.id));
        steps.push(insertTask(env, c.id, task, addDay(added, 1), old.group_id, next));
      } else steps.push(insertTask(env, c.id, task, added, old?.group_id ?? next, next));
      if (old) steps.push(statement(env, 'UPDATE tasks SET private=? WHERE challenge_id=? AND group_id=?', task.private, c.id, old.group_id));
      if (task.section === 'learn' && task.milestone) {
        steps.push(...insertMilestone(env, c.id, task.milestone, old?.group_id ?? next, task.settings.examDate ?? null));
      }
    } else if (old) {
      steps[0] = statement(env, 'UPDATE tasks SET removed=CASE WHEN EXISTS(SELECT 1 FROM logs WHERE task_id=? AND day=?) THEN ? ELSE ? END WHERE id=?', old.id, added, addDay(added, 1), added, old.id);
    }
    await env.DB.batch(steps);
    return;
  }
  if (path === 'body-plan') {
    if (!c.sections.includes('body')) throw new Problem(403);
    await run(env, 'UPDATE challenges SET body_plan=? WHERE id=?', JSON.stringify(bodyPlan(x)), c.id);
    return;
  }
  if (path === 'workout') {
    if (!c.sections.includes('body')) throw new Problem(403);
    if (x.remove === true) {
      await run(env, 'DELETE FROM workouts WHERE id=? AND challenge_id=?', key(), c.id);
      return;
    }
    const day = date(x.day);
    if (day < c.start || day > today || day > c.end) throw new Problem();
    await run(env, 'INSERT INTO workouts VALUES(?,?,?,?,?,?,?)', id(), c.id, day, str(x.activity, 100), num(x.minutes, 1, 1440), JSON.stringify(exerciseRows(x.exercises)), str(x.note ?? '', 2000, 0));
    return;
  }
  if (path === 'wellness') {
    const kind = choice(x.kind, ['weight', 'measurement', 'journal', 'mood']);
    if (!c.sections.includes(kind === 'mood' || kind === 'journal' ? 'mind' : 'body')) throw new Problem(403);
    const day = date(x.day);
    if (day < c.start || day > today) throw new Problem();
    await run(env, 'INSERT INTO wellness VALUES(?,?,?,?,?,?,?)', id(), c.id, day, kind, str(x.name ?? kind, 100), kind === 'journal' ? null : num(x.value, kind === 'mood' ? 1 : .01, kind === 'mood' ? 5 : 1500, kind === 'mood'), kind === 'journal' ? str(x.content, 8000) : null);
    return;
  }
  if (path === 'milestone') {
    if (!c.sections.includes('learn')) throw new Problem(403);
    if (x.id && x.label !== undefined) {
      const deadline = x.deadline ? date(x.deadline) : null;
      await env.DB.batch([
        statement(env, 'UPDATE milestones SET label=? WHERE id=? AND challenge_id=?', str(x.label, 160), key(), c.id),
        statement(env, `INSERT INTO milestone_details SELECT id,NULL,? FROM milestones WHERE id=? AND challenge_id=?
          ON CONFLICT(milestone_id) DO UPDATE SET deadline=excluded.deadline`, deadline, key(), c.id)
      ]);
    } else if (x.id && x.remove === true) {
      await env.DB.batch([
        statement(env, 'DELETE FROM milestone_details WHERE milestone_id IN (SELECT id FROM milestones WHERE id=? AND challenge_id=?)', key(), c.id),
        statement(env, 'DELETE FROM milestones WHERE id=? AND challenge_id=?', key(), c.id)
      ]);
    } else if (x.id) await run(env, 'UPDATE milestones SET achieved=? WHERE id=? AND challenge_id=?', x.achieved === true ? today : null, key(), c.id);else {
      const group = x.task_group ? str(x.task_group, 100) : null;
      if (group && !(await one(env, "SELECT id FROM tasks WHERE challenge_id=? AND group_id=? AND section='learn'", c.id, group))) throw new Problem(404);
      await env.DB.batch(insertMilestone(env, c.id, str(x.label, 160), group, x.deadline ? date(x.deadline) : null));
    }
    return;
  }
  if (!c.sections.includes('money')) throw new Problem(403);
  const positive = (value: unknown) => Math.max(1, money(value, u.currency, .000001));
  if (path === 'balance') {
    const total = money(num(x.amount, -1e10, 1e10) + 1e10, u.currency) - money(1e10, u.currency);
    await accrue(env, uid, today);
    await run(env, `UPDATE users SET balance=?-COALESCE((SELECT sum(CASE kind WHEN 'income' THEN amount ELSE -amount END)
      FROM transactions WHERE user_id=? AND day<=? AND deleted=0),0) WHERE id=?`, total, uid, today, uid);
  } else if (path === 'transaction') {
    if (x.remove === true) await run(env, 'UPDATE transactions SET deleted=1 WHERE id=? AND user_id=?', key(), uid);else {
      const kind = choice(x.kind, ['income', 'expense']),
        day = date(x.day),
        note = str(x.note ?? '', 300, 0);
      if (day > today) throw new Problem();
      const data = [kind, positive(x.amount), kind === 'expense' ? str(x.category, 80) : '', note, day];
      if (x.id) await run(env, 'UPDATE transactions SET kind=?,amount=?,category=?,note=?,day=? WHERE id=? AND user_id=? AND deleted=0', ...data, key(), uid);else await run(env, 'INSERT INTO transactions(id,user_id,kind,amount,category,note,day) VALUES(?,?,?,?,?,?,?)', id(), uid, ...data);
    }
  } else if (path === 'budget') {
    if (x.remove === true) await run(env, 'DELETE FROM budgets WHERE id=? AND user_id=?', key(), uid);
    else if (x.id) {
      const name = str(x.name, 80);
      if (await one(env, 'SELECT id FROM budgets WHERE user_id=? AND name=? AND id<>?', uid, name, key())) throw new Problem(409);
      await env.DB.batch([
        statement(env, 'UPDATE transactions SET category=? WHERE user_id=? AND category=(SELECT name FROM budgets WHERE id=? AND user_id=?)', name, uid, key(), uid),
        statement(env, 'UPDATE budgets SET name=?,amount=? WHERE id=? AND user_id=?', name, positive(x.amount), key(), uid)
      ]);
    } else await run(env, `INSERT INTO budgets VALUES(?,?,?,?) ON CONFLICT(user_id,name) DO UPDATE SET amount=excluded.amount`, id(), uid, str(x.name, 80), positive(x.amount));
  } else if (path === 'recurring') {
    if (x.remove === true) {
      await accrue(env, uid, today);
      await run(env, 'DELETE FROM recurring WHERE id=? AND user_id=?', key(), uid);
    } else if (x.id) {
      await accrue(env, uid, today);
      await run(env, 'UPDATE recurring SET amount=?,note=?,monthday=? WHERE id=? AND user_id=?', positive(x.amount), str(x.note, 120), num(x.monthday, 1, 31, true), key(), uid);
    } else {
      await run(env, 'INSERT INTO recurring VALUES(?,?,?,?,?,?)', id(), uid, positive(x.amount), str(x.note, 120), num(x.monthday, 1, 31, true), today.slice(0, 7));
      await accrue(env, uid, today);
    }
  } else if (path === 'goal') {
    if (x.remove === true) await run(env, 'DELETE FROM goals WHERE id=? AND challenge_id=? AND user_id=?', key(), c.id, uid);
    else if (x.id && x.label !== undefined) await run(env, 'UPDATE goals SET label=?,target=?,deadline=?,saved=? WHERE id=? AND challenge_id=? AND user_id=?', str(x.label, 100), positive(x.target), date(x.deadline), money(x.saved, u.currency), key(), c.id, uid);
    else if (x.id) await run(env, 'UPDATE goals SET saved=? WHERE id=? AND challenge_id=? AND user_id=?', money(x.saved, u.currency), key(), c.id, uid);
    else await run(env, 'INSERT INTO goals VALUES(?,?,?,?,?,?,?)', id(), uid, c.id, str(x.label, 100), positive(x.target), 0, date(x.deadline));
  } else throw new Problem(404);
}
export async function ownedChallenge(env: Env, uid: number, key: string) {
  const row = await one<ChallengeRow>(env, 'SELECT * FROM challenges WHERE id=? AND user_id=?', key, uid);
  if (!row) throw new Problem(404);
  return challengeRow(row);
}
