import type { BodyPlan, TaskSettings, Workout, Urge } from './activity';
export const sections = ['body', 'learn', 'habits', 'mind', 'money', 'other'] as const;
export type Section = typeof sections[number];
export type Language = 'en' | 'ru' | 'hy';
export type Kind = 'time' | 'count' | 'yes' | 'limit';
export interface User {
  id: number;
  language: Language;
  timezone: string;
  currency: string;
  plan: 'free' | 'premium';
  reminders: number;
  evening: number;
  balance: number;
  morning?: number;
  morning_time?: string;
  private_bot?: number;
}
export interface Challenge {
  id: string;
  start: string;
  end: string;
  days: number;
  closed: string | null;
  sections: Section[];
  body_plan?: BodyPlan;
}
export interface Task {
  id: string;
  section: Section;
  name: string;
  emoji: string;
  kind: Kind;
  unit: string;
  target: number;
  weekdays: number;
  reminder: string | null;
  added: string;
  removed: string | null;
  preset: string | null;
  group_id: string;
  habit_cost: number;
  habit_minutes: number;
  private?: number;
  settings?: TaskSettings;
}
export interface Log {
  task_id: string;
  day: string;
  value: number;
  note?: string;
  words?: number;
}
export interface Period {
  section: Section;
  start: string;
  end: string | null;
}
export interface Goal {
  id: string;
  label: string;
  target: number;
  saved: number;
  deadline: string;
}
export interface Wellness {
  id: string;
  day: string;
  kind: string;
  name: string;
  value: number | null;
  content: string | null;
}
export interface Milestone {
  id: string;
  label: string;
  achieved: string | null;
  task_group?: string | null;
  deadline?: string | null;
}
export interface Transaction {
  id: string;
  kind: 'income' | 'expense';
  amount: number;
  category: string;
  note: string;
  day: string;
}
export interface Budget {
  id: string;
  name: string;
  amount: number;
}
export interface Recurring {
  id: string;
  note: string;
  amount: number;
  monthday: number;
}
export interface Detail {
  challenge: Challenge;
  tasks: Task[];
  logs: Log[];
  periods: Period[];
  goals: Goal[];
  wellness: Wellness[];
  milestones: Milestone[];
  relapses: Omit<Log, 'value'>[];
  workouts?: Workout[];
  urges?: Urge[];
}
export interface State {
  capabilities: {
    media: boolean;
  };
  user: User;
  today: string;
  active: Detail | null;
  history: Challenge[];
  money: {
    budgets: Budget[];
    recurring: Recurring[];
    transactions: Transaction[];
  };
}
export const badgeDays = [7, 14, 30, 60, 100, 180];
export function language(code?: string): Language {
  const prefix = code?.toLowerCase().split(/[-_]/)[0];
  return prefix === 'ru' || prefix === 'hy' ? prefix : 'en';
}
export function hasFeature(user: Pick<User, 'plan'>, feature: 'core' | 'premium') {
  return feature === 'core' || user.plan === 'premium';
}
const dateFormats = new Map<string, Intl.DateTimeFormat>();
export function local(instant: Date, timezone: string) {
  let format = dateFormats.get(timezone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    if (dateFormats.size >= 256) dateFormats.clear();
    dateFormats.set(timezone, format);
  }
  const parts = Object.fromEntries(format.formatToParts(instant).map(p => [p.type, p.value]));
  return {
    day: parts.year + '-' + parts.month + '-' + parts.day,
    time: parts.hour + ':' + parts.minute
  };
}
export function addDay(day: string, offset: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
export function daysBetween(start: string, end: string) {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
}
export function weekday(day: string) {
  return (new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7;
}
export function scheduled(task: Task, day: string, periods: Period[]) {
  return day >= task.added && (!task.removed || day < task.removed) && !!(task.weekdays & 1 << weekday(day)) && periods.some(p => p.section === task.section && p.start <= day && (!p.end || day < p.end));
}
export function score(task: Task, value: number | undefined) {
  if (value === undefined) return 0;
  if (task.kind === 'yes') return value === 1 ? 1 : 0;
  if (task.kind === 'limit') return Math.max(0, 1 - Math.max(0, value - task.target) / task.target);
  return Math.min(value / task.target, 1);
}
export function progress(data: Detail, today: string) {
  const {
    challenge,
    tasks,
    logs,
    periods,
    goals
  } = data;
  const last = [today, challenge.end, challenge.closed ?? challenge.end].sort()[0];
  const values = new Map(logs.map(l => [l.task_id + '/' + l.day, l.value]));
  let sum = 0,
    count = 0,
    current = 0,
    best = 0;
  const scores = new Map<string, number>();
  for (let day = challenge.start; day <= last; day = addDay(day, 1)) {
    const due = tasks.filter(t => scheduled(t, day, periods));
    if (!due.length) continue;
    let total = 0;
    let logged = 0;
    for (const task of due) {
      const value = values.get(task.id + '/' + day);
      const point = score(task, value);
      scores.set(task.id + '/' + day, point);
      total += point;
      if (value !== undefined) logged++;
    }
    sum += total;
    count += due.length;
    if (total / due.length + Number.EPSILON >= .65) best = Math.max(best, ++current);else if (day < today || logged === due.length) current = 0;
  }
  if (challenge.sections.includes('money') && goals.length) {
    sum += goals.reduce((total, goal) => total + Math.min(goal.saved / goal.target, 1), 0) / goals.length;
    count++;
  }
  return {
    percent: count ? Math.round(100 * sum / count) : 0,
    current,
    best,
    scores,
    values,
    last,
    day: Math.max(0, Math.min(challenge.days, daysBetween(challenge.start, last) + 1))
  };
}
export function habit(data: Detail, task: Task, today: string) {
  const versions = data.tasks.filter(t => t.group_id === task.group_id && t.section === 'habits' && (t.kind === 'yes' || t.kind === 'limit'));
  const ids = new Set(versions.map(t => t.id));
  const logged = new Map(data.logs.filter(l => ids.has(l.task_id)).map(l => [l.day, l]));
  const relapses = new Set(data.relapses.filter(l => ids.has(l.task_id)).map(l => l.day));
  const last = [today, data.challenge.end, data.challenge.closed ?? data.challenge.end].sort()[0];
  let current = 0,
    best = 0,
    total = 0,
    cost = 0,
    minutes = 0;
  for (let day = data.challenge.start; day <= last; day = addDay(day, 1)) {
    const version = versions.find(t => scheduled(t, day, data.periods));
    if (relapses.has(day)) current = 0;else if (version) {
      const log = logged.get(day);
      if (log && version.kind === 'limit' && version.settings?.baseline) {
        const baseline = version.settings.baseline / (version.settings.period === 'week' ? 7 : 1);
        const fraction = Math.max(0, 1 - log.value / baseline);
        cost += version.habit_cost * fraction;
        minutes += version.habit_minutes * fraction;
      }
      if (log && score(version, log.value) === 1) {
        total++;
        if (version.kind === 'yes') {
          cost += version.habit_cost;
          minutes += version.habit_minutes;
        }
        best = Math.max(best, ++current);
      } else if (day < today || log) current = 0;
    }
  }
  return {
    current,
    best,
    total,
    cost,
    minutes
  };
}
export function currencyScale(currency: string) {
  return 10 ** new Intl.NumberFormat('en', {
    style: 'currency',
    currency
  }).resolvedOptions().maximumFractionDigits!;
}
export const currencies = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('currency') : ['AMD', 'USD', 'EUR', 'RUB', 'GBP', 'JPY', 'CAD', 'CHF', 'GEL', 'INR', 'AUD', 'CNY'];
export const presets = [['body', 'workout', '🏋️', 'time', 'min', 30], ['body', 'pushups', '💪', 'count', 'reps', 20], ['body', 'running', '🏃', 'count', 'km', 3], ['body', 'steps', '👟', 'count', 'stepsUnit', 8000], ['body', 'water', '💧', 'count', 'litres', 2], ['body', 'sleep', '🌙', 'time', 'hours', 8], ['body', 'junk', '🥗', 'yes', '', 1], ['learn', 'languageTask', '🌍', 'time', 'min', 30], ['learn', 'reading', '📚', 'count', 'pages', 20], ['learn', 'course', '🎓', 'time', 'min', 30], ['learn', 'coding', '💻', 'time', 'min', 30], ['learn', 'instrument', '🎸', 'time', 'min', 20], ['habits', 'smoking', '🚭', 'yes', '', 1], ['habits', 'alcohol', '🍷', 'yes', '', 1], ['habits', 'sugar', '🍬', 'yes', '', 1], ['habits', 'social', '📱', 'limit', 'min', 30], ['mind', 'meditation', '🧘', 'time', 'min', 10], ['mind', 'journal', '📓', 'yes', '', 1], ['mind', 'gratitude', '🙏', 'yes', '', 1], ['money', 'project', '🛠️', 'time', 'min', 30], ['money', 'network', '🤝', 'count', 'people', 1]] as const;
