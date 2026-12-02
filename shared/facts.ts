import { timelineFacts, type Fact } from './content/timelines';
import { habit, type Detail, type Task, type Language, type Section } from './core';
import { t, label, translate } from './i18n';
import { baseFacts, quotes } from './content/library';
import { generalLines, motivationLines } from './content/motivation';
const keys = new Set(timelineFacts.map(fact => fact.key + '/' + fact.day));
export const facts: Fact[] = [...timelineFacts, ...baseFacts.filter(fact => !keys.has(fact.key + '/' + fact.day))];
function hash(value: string) {
  let result = 0;
  for (let i = 0; i < value.length; i++) result = (result * 31 + value.charCodeAt(i)) >>> 0;
  return result;
}
export function dailyQuote(lang: Language, section: Section, day: string, salt = '') {
  const lines = [...motivationLines[section], ...generalLines, ...quotes[section]];
  // A prime stride walks the whole list before repeating; the salt spreads tasks apart on the same day.
  const index = (Math.floor(Date.parse(day) / 86400000) * 37 + hash(salt + section)) % lines.length;
  return translate(lang, lines[index]);
}export function motivation(lang: Language, data: Detail, task: Task, day: string) {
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
    message: dailyQuote(lang, task.section, day, task.group_id),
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
