import { bodyGoals, languageLevels } from '../shared/catalog';
import type { BodyPlan, Exercise, TaskSettings } from '../shared/activity';
import { date, num, object, Problem, str } from './data';
export function reminderTime(value: unknown) {
  const time = str(value, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Problem();
  return time;
}
export function taskSettings(value: unknown): TaskSettings {
  const source = object(value ?? {});
  const result: TaskSettings = {};
  if (source.why) result.why = str(source.why, 500);
  if (source.baseline !== undefined) result.baseline = num(source.baseline, 0, 100000);
  if (source.period !== undefined) {
    if (source.period !== 'day' && source.period !== 'week') throw new Problem();
    result.period = source.period;
  }
  if (source.costPerUnit !== undefined) result.costPerUnit = num(source.costPerUnit, 0, 1e7);
  if (source.minutesPerUnit !== undefined) result.minutesPerUnit = num(source.minutesPerUnit, 0, 1440);
  for (const field of ['currentLevel', 'targetLevel'] as const) {
    if (!source[field]) continue;
    const level = str(source[field], 2);
    if (!languageLevels.includes(level)) throw new Problem();
    result[field] = level;
  }
  if (source.books) result.books = str(source.books, 12000);
  if (source.examDate) result.examDate = date(source.examDate);
  return result;
}
export function bodyPlan(value: unknown): BodyPlan {
  const source = object(value ?? {});
  const result: BodyPlan = {};
  if (source.goal) result.goal = str(source.goal, 100);
  if (source.startWeight !== undefined) result.startWeight = num(source.startWeight, 1, 700);
  if (source.goalWeight !== undefined) result.goalWeight = num(source.goalWeight, 1, 700);
  if (source.height !== undefined) result.height = num(source.height, 1, 300);
  if (source.measurements !== undefined) {
    if (!Array.isArray(source.measurements) || source.measurements.length > 15) throw new Problem();
    result.measurements = [...new Set(source.measurements.map(item => str(item, 60)))];
  }
  return result;
}
export function exerciseRows(value: unknown): Exercise[] {
  if (!Array.isArray(value) || value.length > 30) throw new Problem();
  return value.map(item => {
    const row = object(item);
    return {
      name: str(row.name, 100),
      sets: num(row.sets, 1, 100, true),
      reps: num(row.reps, 1, 500, true),
      weight: num(row.weight, 0, 2000)
    };
  });
}
export function knownBodyGoal(key: string) {
  return Object.prototype.hasOwnProperty.call(bodyGoals, key);
}
