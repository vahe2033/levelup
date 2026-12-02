import { weeklyReport } from '../activity';
import { habit, progress, scheduled, type Detail, type Language } from '../core';
import { dailyQuote, motivation } from '../facts';
import { label, t } from '../i18n';
export function dailyMotivation(lang: Language, data: Detail, day: string, currency: string) {
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => t(lang, key, vars);
  const pretty = new Intl.NumberFormat(lang, {
    maximumFractionDigits: 1
  });
  const currencyFormat = new Intl.NumberFormat(lang, {
    style: 'currency',
    currency
  });
  const scale = 10 ** (currencyFormat.resolvedOptions().maximumFractionDigits ?? 2);
  const candidates: {
    message: string;
    source: string;
  }[] = [];
  const append = (message: string) => candidates.push({
    message,
    source: ''
  });
  const dateIndex = Math.floor(Date.parse(day) / 86400000);
  const result = progress(data, day);
  const due = data.tasks.filter(task => scheduled(task, day, data.periods));
  const focus = due[dateIndex % due.length];
  if (focus) candidates.push(motivation(lang, data, focus, day));
  if (result.best) append('🔥 ' + tr('best') + ' · ' + tr('badge', {
    n: result.best
  }));
  if (result.day) append(tr('day', {
    day: result.day,
    total: data.challenge.days
  }) + ' · ' + tr('progress') + ' ' + result.percent + '%');
  const report = weeklyReport(data, day);
  if (report.hasData) append(tr('weeklyReport') + ' · ' + tr('weeklyChange', {
    n: (report.change > 0 ? '+' : '') + report.change
  }));
  const latest = new Map(data.tasks.map(task => [task.group_id, task]));
  for (const task of latest.values()) {
    if (task.section !== 'habits') continue;
    const stats = habit(data, task, day);
    if (stats.cost) append(tr('moneySaved') + ' · ' + currencyFormat.format(stats.cost / scale));
    if (stats.minutes) append(tr('timeSaved') + ' · ' + pretty.format(stats.minutes / 60) + ' ' + tr('hours'));
    if (task.settings?.why) append(tr('why') + ' · ' + task.settings.why);
  }
  const words = data.logs.filter(log => log.day <= day).reduce((sum, log) => sum + (log.words ?? 0), 0);
  if (words) append(tr('words') + ' · ' + pretty.format(words));
  const plan = data.challenge.body_plan;
  const weights = data.wellness.filter(row => row.kind === 'weight' && row.day <= day && row.value !== null);
  const recent = weights[weights.length - 1]?.value;
  if (recent && plan?.startWeight && plan.goalWeight) {
    const change = recent - plan.startWeight;
    append(tr('weight', {
      n: recent
    }) + ' · ' + pretty.format(recent) + ' kg (' + (change >= 0 ? '+' : '') + pretty.format(change) + ') · ' + tr('weightGoalLine', {
      n: plan.goalWeight
    }));
  }
  const bestExercise = (data.workouts ?? []).filter(workout => workout.day <= day).flatMap(workout => workout.exercises).sort((a, b) => b.weight - a.weight || b.reps - a.reps)[0];
  if (bestExercise && bestExercise.weight > 0) append(tr('records') + ' · ' + bestExercise.name + ' · ' + pretty.format(bestExercise.weight) + ' kg × ' + bestExercise.reps);
  const tasksById = new Map(data.tasks.map(task => [task.id, task]));
  const learning = data.logs.filter(log => log.day <= day).reduce((sum, log) => {
    const task = tasksById.get(log.task_id);
    return sum + (task?.section === 'learn' && task.kind === 'time' ? log.value / (task.unit === 'hours' ? 1 : 60) : 0);
  }, 0);
  if (learning) append(tr('hoursStudied', {
    n: pretty.format(learning)
  }));
  const spending = data.goals.reduce((sum, goal) => sum + goal.saved, 0);
  if (spending && data.challenge.sections.includes('money')) append(tr('goals') + ' · ' + currencyFormat.format(spending / scale));
  const first = due[0];
  if (first) append(first.emoji + ' ' + label(lang, first.name) + ' · ' + dailyQuote(lang, first.section, day));
  return candidates[dateIndex % candidates.length] ?? {
    message: dailyQuote(lang, data.challenge.sections[0] ?? 'other', day),
    source: ''
  };
}
