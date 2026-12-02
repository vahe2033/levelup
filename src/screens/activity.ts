import { bodyGoals } from '../../shared/catalog';
import { addDay, habit, progress, scheduled, type Detail } from '../../shared/core';
import { workoutVolume, type Exercise } from '../../shared/activity';
import { facts } from '../../shared/facts';
import { label, translate } from '../../shared/i18n';
import type { Context } from '../context';
import { chartCard, heatmap, series, shareButton, totals } from '../charts';
import { editableTask } from './plan';
import { taskEditor } from '../editors';
import { button, card, dateInput, details, el, field, form, heading, iconButton, input, number, text } from '../ui';
function noteBox(value = '', limit = 2000) {
  const control = el('textarea');
  control.rows = 3;
  control.maxLength = limit;
  control.value = value;
  return control;
}
export function taskDetail(ctx: Context, data: Detail, group: string, readonly = false) {
  const {
    lang,
    tr,
    state,
    pretty,
    cash,
    change,
    report
  } = ctx;
  const versions = data.tasks.filter(task => task.group_id === group);
  const task = versions[versions.length - 1];
  if (!task) return card(text(tr('empty')));
  const title = task.emoji + ' ' + label(lang, task.name);
  const ids = new Set(versions.map(task => task.id));
  const logs = data.logs.filter(log => ids.has(log.task_id)).slice().reverse();
  const progressData = progress(data, state.today);
  const cells = new Map<string, number>();
  for (const [key, points] of progressData.scores) {
    const [id, day] = key.split('/');
    if (ids.has(id)) cells.set(day, points);
  }
  const screen = el('div', 'stack', heading(title));
  screen.append(chartCard(lang, tr('heatmap'), heatmap(data.challenge.start, progressData.last, cells, lang), report, undefined, !task.private));
  const points = logs.map(log => ({
    day: log.day,
    value: task.kind === 'time' && task.unit === 'min' ? log.value / 60 : log.value
  }));
  if (logs.length) {
    screen.append(chartCard(lang, tr('weekly'), series(totals(points, false)), report, undefined, !task.private), chartCard(lang, tr('monthly'), series(totals(points, true)), report, undefined, !task.private));
  }
  const editableDays = (readonly ? [] : [state.today, addDay(state.today, -1)]).filter(day => day >= data.challenge.start && day <= data.challenge.end);
  for (const day of editableDays) {
    const version = versions.find(row => scheduled(row, day, data.periods));
    if (!version) continue;
    const saved = logs.find(log => log.day === day);
    const value = number(saved?.value ?? version.target, 0, version.kind === 'yes' ? 1 : 1e9, version.kind === 'yes' ? '1' : 'any');
    const note = noteBox(saved?.note);
    const words = number(saved?.words ?? 0, 0, 100000, '1');
    screen.append(card(details((day === state.today ? tr('today') : tr('yesterday')) + ' · ' + tr('edit'), form(tr('save'), () => change('log', {
      id: version.id,
      day,
      value: value.valueAsNumber,
      note: note.value,
      ...(version.preset === 'languageTask' ? {
        words: words.valueAsNumber
      } : {})
    }), field(tr('amount') + (version.unit ? ' · ' + label(lang, version.unit) : ''), value), field(tr(version.section === 'learn' ? 'learnedToday' : 'note'), note), ...(version.preset === 'languageTask' ? [field(tr('words'), words)] : [])))));
  }
  const isHabit = task.section === 'habits';
  if (isHabit) {
    const stats = habit(data, task, state.today);
    const clean = tr(task.kind === 'limit' ? 'withinLimit' : 'clean', {
      n: stats.current
    });
    const timeline = facts.filter(item => item.key === task.preset).sort((a, b) => a.day - b.day);
    const next = timeline.find(item => item.day > stats.current);
    const trigger = noteBox();
    const urge = noteBox();
    const current = versions.find(row => scheduled(row, state.today, data.periods));
    const entries = data.relapses.filter(item => ids.has(item.task_id));
    const wins = (data.urges ?? []).filter(item => ids.has(item.task_id));
    screen.append(card(el('strong', 'big', clean), text(tr('best') + ' · ' + stats.best), text(tr('moneySaved') + ' · ' + cash(stats.cost)), text(tr('timeSaved') + ' · ' + pretty(stats.minutes / 60) + ' ' + tr('hours')), task.settings?.why ? text(task.settings.why) : null, next ? text(tr('nextMilestone', {
      n: next.day - stats.current,
      fact: translate(lang, next.text)
    })) : null, text(tr('urges') + ' · ' + wins.length), ...wins.map(entry => text(entry.day + (entry.note ? ' · ' + entry.note : ''))), ...entries.map(entry => text(tr('relapse') + ' · ' + entry.day + (entry.note ? ' · ' + entry.note : ''))), ...(current && editableDays.includes(state.today) ? [details(tr('relapse'), form(tr('save'), () => change('relapse', {
      id: current.id,
      day: state.today,
      note: trigger.value
    }), field(tr('trigger'), trigger))), details(tr('craving'), form(tr('save'), () => change('urge', {
      id: current.id,
      day: state.today,
      note: urge.value
    }), field(tr('note'), urge)))] : []), ...(timeline.length ? [details(tr('health'), ...timeline.map(item => {
      const link = el('a', 'source', new URL(item.source).hostname);
      link.href = item.source;
      link.target = '_blank';
      link.rel = 'noopener';
      return el('div', 'group', text((stats.current >= item.day ? '✓ ' : '') + tr('badge', {
        n: item.day
      }) + ' · ' + translate(lang, item.text)), link);
    }))] : [])));
  }
  if (task.section === 'learn') {
    const hours = logs.reduce((sum, log) => {
      const version = versions.find(item => item.id === log.task_id);
      return sum + (version?.kind === 'time' ? log.value / (version.unit === 'min' ? 60 : 1) : 0);
    }, 0);
    const milestones = data.milestones.filter(item => item.task_group === group);
    const name = input('text', '', {
      maxLength: 160,
      required: true
    });
    const deadline = input('date', '');
    screen.append(card(heading(tr('milestones')), text(tr('hoursStudied', {
      n: pretty(hours)
    })), task.preset === 'languageTask' ? text(tr('words') + ' · ' + logs.reduce((sum, log) => sum + (log.words ?? 0), 0)) : null, task.settings?.currentLevel ? text(task.settings.currentLevel + ' → ' + task.settings.targetLevel) : null, ...(task.settings?.books ?? '').split('\n').filter(Boolean).map(book => text('📖 ' + book)), task.settings?.examDate ? text(tr('examDate') + ' · ' + task.settings.examDate) : null, ...milestones.map(item => {
      const line = (item.achieved ? '✓ ' : '○ ') + item.label + (item.deadline ? ' · ' + item.deadline : '') + (item.achieved ? ' · ' + item.achieved : '');
      if (readonly) return text(line);
      const editLabel = input('text', item.label, { maxLength: 160, required: true });
      const editDeadline = input('date', item.deadline ?? '');
      return el('div', 'stack', el('div', 'list-row', button(line, () => change('milestone', {
        id: item.id,
        achieved: !item.achieved
      }), 'row'), iconButton('✕', tr('remove'), () => {
        if (confirm(tr('remove') + '?')) change('milestone', {
          id: item.id,
          remove: true
        });
      }, 'danger')), details('✏️ ' + tr('edit'), form(tr('save'), () => change('milestone', {
        id: item.id,
        label: editLabel.value,
        deadline: editDeadline.value
      }), field(tr('milestone'), editLabel), field(tr('deadline'), editDeadline))));
    }), readonly ? null : details('➕ ' + tr('add'), form(tr('save'), () => change('milestone', {
      task_group: group,
      label: name.value,
      deadline: deadline.value
    }), field(tr('milestone'), name), field(tr('deadline'), deadline)))));
  }
  screen.append(card(heading(tr('history')), ...(logs.length ? logs.map(log => el('div', 'group', text(log.day + ' · ' + pretty(log.value) + ' ' + label(lang, versions.find(row => row.id === log.task_id)?.unit ?? '')), log.note ? text(log.note) : null)) : [text(tr('empty'))])));
  if (!readonly && !task.removed && state.today <= data.challenge.end) {
    const editor = taskEditor(lang, editableTask(task), state.user.currency);
    screen.append(card(details(tr('edit'), form(tr('save'), () => {
      const values = editor.read();
      if (!values.weekdays || !values.name) {
        report(new Error());
        return;
      }
      change('task', {
        ...values,
        id: task.id
      });
    }, editor.node)), button(tr('remove'), () => {
      if (confirm(tr('remove') + '?')) change('task', {
        id: task.id,
        remove: true
      });
    }, 'danger')));
  }
  return screen;
}
export function workoutScreen(ctx: Context, data: Detail) {
  const {
    tr,
    change,
    state,
    pretty,
    lang,
    report
  } = ctx;
  const rows = data.workouts ?? [];
  const activity = input('text', '', {
    required: true,
    maxLength: 100
  });
  const date = dateInput(state.today, data.challenge.start, state.today);
  const minutes = number(30, 1, 1440);
  const note = noteBox();
  const exercises = el('div', 'stack');
  const editors = new Map<HTMLElement, () => Exercise>();
  function addExercise() {
    if (editors.size >= 30) return;
    const name = input('text', '', {
      maxLength: 100,
      required: true
    });
    const sets = number(3, 1, 100, '1'),
      reps = number(10, 1, 500, '1'),
      weight = number(0, 0, 2000);
    const row = el('div', 'group', field(tr('exercise'), name), el('div', 'grid', field(tr('sets'), sets), field(tr('reps'), reps), field(tr('weightKg'), weight)));
    row.append(button(tr('remove'), () => {
      editors.delete(row);
      row.remove();
    }, 'quiet'));
    exercises.append(row);
    editors.set(row, () => ({
      name: name.value,
      sets: sets.valueAsNumber,
      reps: reps.valueAsNumber,
      weight: weight.valueAsNumber
    }));
  }
  const goal = data.challenge.body_plan?.goal;
  const known = goal && Object.prototype.hasOwnProperty.call(bodyGoals, goal) ? bodyGoals[goal as keyof typeof bodyGoals] : null;
  const content = el('div', 'stack', heading(tr('workoutLog')), goal ? text(known ? translate(lang, known) : goal) : null, card(form(tr('save'), () => change('workout', {
    day: date.value,
    activity: activity.value,
    minutes: minutes.valueAsNumber,
    note: note.value,
    exercises: [...editors.values()].map(read => read())
  }), field(tr('date'), date), field(tr('kind'), activity), field(tr('duration'), minutes), exercises, button(tr('add') + ' · ' + tr('exercise'), addExercise, 'quiet'), field(tr('note'), note))));
  const records = new Map<string, Exercise>();
  for (const workout of rows) {
    for (const exercise of workout.exercises) {
      const key = exercise.name.toLocaleLowerCase();
      const previous = records.get(key);
      if (!previous || exercise.weight > previous.weight || exercise.weight === previous.weight && exercise.reps > previous.reps) records.set(key, exercise);
    }
  }
  if (rows.length) {
    const recordLines = [...records.values()].map(row => row.name + ' · ' + pretty(row.weight) + ' kg × ' + row.reps);
    content.append(chartCard(lang, tr('volume'), series(totals(rows.map(row => ({
      day: row.day,
      value: workoutVolume(row)
    })), false)), report), card(el('div', 'split', heading(tr('records')), shareButton(lang, {
      title: tr('records'),
      lines: recordLines
    }, report)), ...recordLines.map(text)), card(heading(tr('history')), ...rows.map(row => details(row.day + ' · ' + row.activity + ' · ' + pretty(row.minutes) + ' ' + tr('min'), ...row.exercises.map(exercise => text(exercise.name + ' · ' + exercise.sets + ' × ' + exercise.reps + ' × ' + pretty(exercise.weight) + ' kg')), ...(row.note ? [text(row.note)] : []), button(tr('remove'), () => {
      if (confirm(tr('remove') + '?')) change('workout', {
        id: row.id,
        remove: true
      });
    }, 'danger')))));
  } else content.append(card(text('🏋️ ' + tr('empty'))));
  return content;
}
