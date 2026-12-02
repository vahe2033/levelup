import { timelineFacts, type Fact } from './content/timelines';
import { encouragement } from './content/encouragement';
import { habit, type Detail, type Task, type Language, type Section } from './core';
import { t, label, translate } from './i18n';
import { baseFacts, quotes } from './content/library';
const keys = new Set(timelineFacts.map(fact => fact.key + '/' + fact.day));
export const facts: Fact[] = [...timelineFacts, ...baseFacts.filter(fact => !keys.has(fact.key + '/' + fact.day))];
export function dailyQuote(lang: Language, section: Section, day: string) {
  const lines = [...quotes[section], ...encouragement[section]];
  return translate(lang, lines[Math.floor(Date.parse(day) / 86400000) % lines.length]);
}
export function motivation(lang: Language, data: Detail, task: Task, day: string) {
  const key = ['running', 'pushups', 'gym', 'homeWorkout', 'pullups', 'squats', 'cycling', 'swimming', 'sports', 'dancing', 'martial'].includes(task.preset ?? '') ? 'workout' : task.preset ?? task.section;
  const versions = data.tasks.filter(x => x.group_id === task.group_id);
  const amount = data.logs.filter(x => x.day <= day && versions.some(v => v.id === x.task_id)).reduce((n, x) => n + x.value, 0);
  const format = (n: number) => new Intl.NumberFormat(lang, {
    maximumFractionDigits: 1
  }).format(n);
  if (task.section === 'learn' && task.kind === 'time' && amount) {
    const learningFact = facts.find(f => f.key === key && f.day === 0);
    const words = data.logs.filter(log => log.day <= day && versions.some(version => version.id === log.task_id)).reduce((total, log) => total + (log.words ?? 0), 0);
    const source = learningFact?.source ?? '';
    return {
      message: t(lang, 'studyLine', {
        name: label(lang, task.name),
        n: format(versions.reduce((sum, version) => sum + data.logs.filter(x => x.task_id === version.id && x.day <= day).reduce((n, x) => n + x.value, 0) / (version.unit === 'hours' ? 1 : 60), 0))
      }) + (words ? ' · ' + t(lang, 'words') + ' ' + format(words) : '') + (learningFact ? ' · ' + translate(lang, learningFact.text) : ''),
      source
    };
  }
  const clean = task.section === 'habits' ? habit(data, task, day).current : 0;
  const relevant = facts.filter(f => f.key === key && f.day <= clean).sort((a, b) => a.day - b.day);
  const fact = relevant[relevant.length - 1];
  if (!fact) return {
    message: dailyQuote(lang, task.section, day),
    source: ''
  };
  const line = translate(lang, fact.text);
  return {
    message: clean ? t(lang, 'cleanLine', {
      n: clean,
      fact: line
    }) : amount ? t(lang, 'factLine', {
      n: format(amount),
      unit: label(lang, task.unit),
      fact: line
    }) : line,
    source: fact.source
  };
}
