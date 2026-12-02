import { dailyMotivation } from '../shared/content/daily';
import { publicDetail, weeklyReport } from '../shared/activity';
import { scheduled, score, type Detail, type Task, type User } from '../shared/core';
import { dailyQuote, motivation } from '../shared/facts';
import { label, t } from '../shared/i18n';
export function visibleTask(task: Task, user: User) {
  return !task.private || !!user.private_bot;
}
export function botTaskName(task: Task, user: User) {
  return visibleTask(task, user) ? task.emoji + ' ' + label(user.language, task.name) : '🔒 ' + t(user.language, 'privateTask');
}
export function botMotivation(data: Detail, user: User, day: string, task?: Task) {
  if (task && !visibleTask(task, user)) return dailyQuote(user.language, 'other', day, task.id);
  const visible = user.private_bot ? data : publicDetail(data);
  const line = task ? motivation(user.language, visible, task, day) : dailyMotivation(user.language, visible, day, user.currency);
  return line.message + (line.source ? '\n' + line.source : '');
}
export function botPlan(data: Detail, user: User, day: string) {
  const values = new Map(data.logs.filter(row => row.day === day).map(row => [row.task_id, row.value]));
  const due = data.tasks.filter(task => scheduled(task, day, data.periods));
  const pending = due.filter(task => score(task, values.get(task.id)) < 1);
  const list = due.slice(0, 35).map(task => (pending.includes(task) ? '○ ' : '✓ ') + botTaskName(task, user));
  const title = t(user.language, 'today') + ' · ' + day;
  return [title, ...list, t(user.language, 'left', {
    n: pending.length
  }), botMotivation(data, user, day)].join('\n').slice(0, 3950);
}
export function botWeekly(data: Detail, user: User, day: string) {
  const report = weeklyReport(user.private_bot ? data : publicDetail(data), day);
  if (!report.hasData) return '';
  const tr = (key: Parameters<typeof t>[1], vars?: Record<string, string | number>) => t(user.language, key, vars);
  return [tr('weeklyReport') + ' · ' + report.percent + '%', tr('weeklyChange', {
    n: report.change
  }), ...(report.bestDay ? [tr('bestDay', {
    date: report.bestDay
  })] : []), tr('completedCount', {
    n: report.completed
  }), '🔥 ' + tr('current') + ' · ' + report.streak].join('\n');
}
