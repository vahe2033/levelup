import { addDay, progress, score, weekday, type Detail } from './core';
export interface TaskSettings {
  why?: string;
  baseline?: number;
  period?: 'day' | 'week';
  costPerUnit?: number;
  minutesPerUnit?: number;
  currentLevel?: string;
  targetLevel?: string;
  books?: string;
  examDate?: string;
}
export interface BodyPlan {
  goal?: string;
  startWeight?: number;
  goalWeight?: number;
  height?: number;
  measurements?: string[];
}
export interface Exercise {
  name: string;
  sets: number;
  reps: number;
  weight: number;
}
export interface Workout {
  id: string;
  day: string;
  activity: string;
  minutes: number;
  exercises: Exercise[];
  note: string;
}
export interface Urge {
  id: string;
  task_id: string;
  day: string;
  note: string;
}
export const levels = [{
  key: 'beginner',
  xp: 0
}, {
  key: 'committed',
  xp: 150
}, {
  key: 'disciplined',
  xp: 600
}, {
  key: 'unstoppable',
  xp: 1800
}, {
  key: 'legend',
  xp: 5000
}] as const;
export function levelFor(xp: number) {
  let index = 0;
  for (const [position, level] of levels.entries()) {
    if (xp >= level.xp) index = position;
  }
  const current = levels[index];
  const next = levels[index + 1];
  return {
    index,
    current,
    next,
    xp,
    percent: next ? Math.floor(100 * (xp - current.xp) / (next.xp - current.xp)) : 100
  };
}
export function experience(data: Detail, today: string) {
  const last = [today, data.challenge.end, data.challenge.closed ?? data.challenge.end].sort()[0];
  const tasks = new Map(data.tasks.map(task => [task.id, task]));
  let xp = 0;
  for (const log of data.logs) {
    const task = tasks.get(log.task_id);
    if (!task || log.day > last) continue;
    const points = score(task, log.value);
    if (points > 0) xp += Math.max(1, Math.round(20 * points));
    if (task.section === 'habits' && task.kind === 'yes' && points === 1) xp += 5;
  }
  return xp + 30 * (data.workouts ?? []).filter(row => row.day <= last).length + 10 * data.wellness.filter(row => row.kind === 'journal' && row.day <= last).length + 5 * (data.urges ?? []).filter(row => row.day <= last).length;
}
export function publicDetail(data: Detail): Detail {
  const hiddenGroups = new Set(data.tasks.filter(task => task.private).map(task => task.group_id));
  const tasks = data.tasks.filter(task => !hiddenGroups.has(task.group_id));
  const ids = new Set(tasks.map(task => task.id));
  return {
    ...data,
    tasks,
    logs: data.logs.filter(log => ids.has(log.task_id)).map(log => ({
      ...log,
      note: ''
    })),
    relapses: data.relapses.filter(log => ids.has(log.task_id)),
    milestones: data.milestones.filter(item => !item.task_group || !hiddenGroups.has(item.task_group)),
    wellness: [],
    workouts: [],
    urges: []
  };
}
export function weeklyReport(data: Detail, today: string) {
  const monday = addDay(today, -weekday(today));
  const start = addDay(monday, -7);
  const end = addDay(monday, -1);
  const previousStart = addDay(start, -7);
  const result = progress(data, end);
  const points = new Map<string, {
    sum: number;
    count: number;
  }>();
  for (const [key, value] of result.scores) {
    const day = key.slice(key.indexOf('/') + 1);
    if (day < previousStart) continue;
    const entry = points.get(day) ?? {
      sum: 0,
      count: 0
    };
    entry.sum += value;
    entry.count++;
    points.set(day, entry);
  }
  const range = (first: string, last: string) => [...points].filter(([day]) => day >= first && day <= last);
  const average = (entries: ReturnType<typeof range>) => {
    const sum = entries.reduce((total, [, entry]) => total + entry.sum, 0);
    const count = entries.reduce((total, [, entry]) => total + entry.count, 0);
    return count ? Math.round(100 * sum / count) : 0;
  };
  const current = range(start, end);
  const previous = range(previousStart, addDay(start, -1));
  const best = [...current].sort(([, a], [, b]) => b.sum / b.count - a.sum / a.count)[0];
  const completed = data.logs.filter(log => log.day >= start && log.day <= end && result.scores.get(log.task_id + '/' + log.day) === 1).length;
  return {
    start,
    end,
    bestDay: best?.[0],
    percent: average(current),
    change: average(current) - average(previous),
    completed,
    streak: result.current,
    hasData: current.length > 0
  };
}
export function monthlyTransactions<T extends {
  day: string;
}>(rows: T[], today: string) {
  return rows.filter(row => row.day.slice(0, 7) === today.slice(0, 7));
}
export function workoutVolume(workout: Workout) {
  return workout.exercises.reduce((sum, exercise) => sum + exercise.sets * exercise.reps * exercise.weight, 0);
}
