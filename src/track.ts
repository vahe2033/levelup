import { dailyMotivation } from '../shared/content/daily';
import { publicDetail } from '../shared/activity';
import { levelPanel, weeklyPanel, streakLine } from './screens/rewards';
import { areaName } from './screens/plan';
import { addDay, badgeDays, habit, scheduled, progress, type Detail, type Task, type Wellness } from '../shared/core';
import { facts, dailyQuote, motivation } from '../shared/facts';
import { label, translate, type Key } from '../shared/i18n';
import { api } from './platform';
import type { Context } from './context';
import { chartCard, paint, heatmap, resizePhoto, ring, series, shareButton, totals } from './charts';
import { button, card, dateInput, details, el, field, form, heading, input, number, select, text } from './ui';
import { sectionEmoji } from './editors';
export const sectionAccent = {
  body: '#db672a',
  learn: '#2579df',
  habits: '#26875f',
  mind: '#925ad2',
  money: '#b98117',
  other: '#687387'
};
export const taskName = (lang: Context['lang'], task: Task) => task.emoji + ' ' + label(lang, task.name);
export function todayPage(ctx: Context, data: Detail, day: string, setYesterday: (value: boolean) => void) {
  const {
      state,
      lang,
      tr,
      pretty,
      change
    } = ctx,
    {
      challenge,
      tasks,
      logs,
      periods
    } = data;
  const wrap = el('div', 'stack', el('div', 'segments', button(tr('today'), () => setYesterday(false), day === state.today ? 'selected' : ''), button(tr('yesterday'), () => setYesterday(true), day !== state.today ? 'selected' : '')));
  const result = progress(data, state.today);
  const visual = paint(ring(result.percent), 320, 'transparent', '#3d8df5');
  visual.setAttribute('aria-label', result.percent + '%');
  visual.setAttribute('role', 'img');
  const focus = dailyMotivation(lang, data, day, state.user.currency);
  const link = focus.source ? el('a', 'source', new URL(focus.source).hostname) : null;
  if (link) {
    link.href = focus.source;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  const hero = card(el('div', 'hero-head', el('div', 'stack', el('strong', 'hero-day', tr('day', {
    day: result.day,
    total: challenge.days
  })), text(streakLine(ctx, data))), visual), levelPanel(ctx, data), day < challenge.start ? text(tr('challengePending', {
    date: challenge.start
  })) : null);
  hero.classList.add('hero');
  wrap.append(hero, card(el('strong', '', '✨ ' + focus.message), link));
  if (day < challenge.start || day > challenge.end) return wrap;
  const active = tasks.filter(task => scheduled(task, day, periods));
  if (!active.length) wrap.append(card(el('div', 'wizard-emoji', '🌱'), text(tr('noTasks')), button(tr('myPlan'), ctx.openPlan, 'primary')));
  for (const section of challenge.sections) {
    const own = active.filter(task => task.section === section);
    const group = el('div', 'stack', heading(sectionEmoji[section] + ' ' + areaName(lang, section)), text(dailyQuote(lang, section, day)));
    group.style.setProperty('--section-accent', sectionAccent[section]);
    for (const task of own) {
      const entry = logs.find(row => row.task_id === task.id && row.day === day);
      const value = entry?.value;
      const unit = label(lang, task.unit);
      const line = motivation(lang, data, task, day);
      const write = (amount: number) => change('log', {
        id: task.id,
        day,
        value: amount
      });
      const amount = number(value ?? task.target, 0, task.kind === 'yes' ? 1 : 1e9, task.kind === 'yes' ? '1' : 'any');
      const note = el('textarea');
      note.value = entry?.note ?? '';
      note.maxLength = 2000;
      note.rows = 2;
      const words = number(entry?.words ?? 0, 0, 100000, '1');
      const target = task.kind === 'yes' ? '' : (task.kind === 'limit' ? '≤ ' : '') + pretty(task.target) + ' ' + unit;
      const actions = el('div', 'wrap', button('✓ ' + tr('done'), () => write(task.kind === 'limit' ? value !== undefined && value <= task.target ? value : task.target : Math.max(value ?? 0, task.target)), 'primary'), task.kind === 'yes' ? button(tr('skip'), () => write(0)) : null);
      if (task.section === 'habits') actions.append(button(tr('relapse'), () => ctx.openTask(task.group_id), 'danger'));
      const saved = value === undefined ? '' : task.kind === 'yes' ? tr(value === 1 ? 'done' : 'skip') : pretty(value) + ' ' + unit;
      const source = line.source ? el('a', 'source', new URL(line.source).hostname) : null;
      if (source) {
        source.href = line.source;
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
      }
      const taskCard = card(el('div', 'split', button((task.private ? '🔒 ' : '') + taskName(lang, task), () => ctx.openTask(task.group_id), 'task-link'), text(saved || target)), actions, details(tr(task.kind === 'yes' ? 'note' : 'partial'), form(tr('save'), () => change('log', {
        id: task.id,
        day,
        value: amount.valueAsNumber,
        note: note.value,
        ...(task.preset === 'languageTask' ? {
          words: words.valueAsNumber
        } : {})
      }), ...(task.kind === 'yes' ? [] : [field(tr('amount') + ' · ' + unit, amount)]), field(tr(task.section === 'learn' ? 'learnedToday' : 'note'), note), ...(task.preset === 'languageTask' ? [field(tr('words'), words)] : []))), text(line.message), source);
      taskCard.classList.add('task-card');
      if (value !== undefined) taskCard.classList.add('logged');
      group.append(taskCard);
    }
    wrap.append(group);
  }
  if (day === state.today) {
    if (challenge.sections.includes('mind')) wrap.append(wellnessEntry(ctx, 'mind'));
    if (challenge.sections.includes('body')) wrap.append(card(button('🏋️ ' + tr('workoutLog'), ctx.openWorkout, 'primary')), wellnessEntry(ctx, 'body'));
  }
  return wrap;
}
function wellnessEntry(ctx: Context, section: 'mind' | 'body') {
  const {
    tr,
    state,
    change,
    report
  } = ctx;
  const {
    today,
    active
  } = state;
  const day = dateInput(today, active?.challenge.start, today);
  if (section === 'mind') {
    const mood = select(Array.from({
      length: 5
    }, (_, i) => [String(i + 1), tr('mood' + (i + 1) as Key)]), '3');
    const journal = el('textarea');
    journal.required = true;
    journal.maxLength = 8000;
    journal.rows = 4;
    return card(heading(tr('mind')), details(tr('mood'), form(tr('save'), () => change('wellness', {
      kind: 'mood',
      day: day.value,
      value: Number(mood.value)
    }), field(tr('date'), day), field(tr('mood'), mood))), details(tr('journal'), form(tr('save'), () => change('wellness', {
      kind: 'journal',
      day: today,
      content: journal.value
    }), field(tr('journal'), journal))));
  }
  const weight = number('', .01, 1500),
    measurement = number('', .01, 1500),
    name = input('text', '', {
      maxLength: 100,
      required: true
    });
  const measurements = el('datalist');
  measurements.id = 'measurement-types';
  for (const type of active?.challenge.body_plan?.measurements ?? []) {
    const option = el('option');
    option.value = label(ctx.lang, type);
    measurements.append(option);
  }
  name.setAttribute('list', measurements.id);
  const file = input('file', '', {
    accept: 'image/*',
    required: true
  });
  const phase = select([['before', tr('before')], ['after', tr('after')]], 'before');
  return card(heading(tr('body')), details(tr('weight'), form(tr('save'), () => change('wellness', {
    kind: 'weight',
    day: day.value,
    value: weight.valueAsNumber
  }), field(tr('date'), day), field(tr('weight'), weight))), details(tr('measurement'), form(tr('save'), () => change('wellness', {
    kind: 'measurement',
    day: today,
    name: name.value,
    value: measurement.valueAsNumber
  }), field(tr('name'), name), measurements, field(tr('measurement'), measurement))), state.capabilities?.media ? details(tr('photo'), form(tr('save'), () => {
    const photo = file.files?.[0];
    if (photo) void resizePhoto(photo).then(blob => change('photo?name=' + phase.value, blob)).catch(report);
  }, field(tr('photo'), file), field(tr('kind'), phase))) : text(tr('mediaSoon')));
}
export function photosBlock(ctx: Context, entries: Wellness[], loaded: HTMLImageElement[]) {
  const {
    tr,
    report
  } = ctx;
  if (!entries.length || !ctx.state.capabilities?.media) return null;
  return card(heading(tr('photo')), ...entries.map(entry => {
    const name = tr(entry.name === 'before' ? 'before' : 'after') + ' · ' + entry.day;
    const figure = el('figure', '', el('figcaption', '', name));
    const load = button(name, () => void api<Blob>('photo/' + entry.id).then(blob => {
      if (!figure.isConnected) return;
      const url = URL.createObjectURL(blob);
      const image = el('img', 'progress-photo');
      image.alt = name;
      image.onload = () => {
        URL.revokeObjectURL(url);
        loaded.push(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        report(new Error());
      };
      image.src = url;
      figure.replaceChildren(image, el('figcaption', '', name));
    }).catch(report), 'quiet');
    figure.append(load);
    return figure;
  }));
}
export function progressPage(ctx: Context, data: Detail, final = false, newChallenge?: () => void) {
  const {
      state,
      lang,
      tr,
      pretty,
      cash,
      report,
      change
    } = ctx,
    {
      challenge,
      tasks,
      logs,
      wellness,
      milestones
    } = data;
  const result = progress(data, state.today),
    {
      day,
      current,
      best,
      percent
    } = result;
  const dayLabel = tr('day', {
    day,
    total: challenge.days
  });
  const streaks = tr('current') + ' ' + current + ' · ' + tr('best') + ' ' + best;
  const publicData = publicDetail(data);
  const safeProgress = progress(publicData, state.today);
  const allPublic = publicData.tasks.length === tasks.length;
  const safeStreaks = streakLine(ctx, publicData);
  const wrap = el('div', 'stack', chartCard(lang, final ? tr('final') : tr('progress'), ring(percent), report, [dayLabel, streaks], allPublic), levelPanel(ctx, data), weeklyPanel(ctx, data, publicData));
  if (!allPublic) wrap.append(shareButton(lang, {
    title: tr('progress'),
    chart: ring(safeProgress.percent),
    lines: [dayLabel, safeStreaks]
  }, report));
  const badges = badgeDays.filter(n => best >= n).map(n => '🏅 ' + tr('badge', {
    n
  }));
  const loaded: HTMLImageElement[] = [];
  const summary = [dayLabel, safeStreaks];
  const publicIds = new Set(publicData.tasks.map(task => task.id));
  if (badges.length) wrap.append(card(el('div', 'split', heading(tr('badges')), allPublic ? shareButton(lang, {
    title: tr('badges'),
    lines: badges
  }, report) : null), el('div', 'wrap', ...badges.map(x => el('span', 'pill', x)))));
  for (const section of challenge.sections) {
    const sectionTasks = tasks.filter(task => task.section === section);
    if (!sectionTasks.length) continue;
    const scoped = progress({
      ...data,
      tasks: sectionTasks,
      goals: []
    }, state.today);
    const title = sectionEmoji[section] + ' ' + areaName(lang, section);
    const lines = [tr('current') + ' ' + scoped.current, tr('best') + ' ' + scoped.best, ...badgeDays.filter(n => scoped.best >= n).map(n => '🏅 ' + tr('badge', {
      n
    }))];
    wrap.append(card(el('div', 'split', heading(title), sectionTasks.every(task => publicIds.has(task.id)) ? shareButton(lang, {
      title,
      lines
    }, report) : null), el('div', 'wrap', ...lines.map(line => el('span', 'pill', line)))));
  }
  const groups = [...new Set(tasks.map(task => task.group_id))].map(id => tasks.filter(task => task.group_id === id));
  let habitSavings = 0,
    publicHabitSavings = 0,
    learnHours = 0,
    publicLearnHours = 0;
  for (const versions of groups) {
    const task = versions[versions.length - 1];
    const ids = new Set(versions.map(x => x.id));
    const rows = logs.filter(x => ids.has(x.task_id) && x.day <= result.last);
    const name = taskName(lang, task);
    const sources = new Map(versions.map(version => [version.id, version]));
    const byUnit = new Map<string, {
      day: string;
      value: number;
    }[]>();
    for (const row of rows) {
      const version = sources.get(row.task_id)!;
      const unit = version.kind === 'yes' ? 'done' : version.kind === 'time' ? 'hours' : version.unit;
      const value = version.kind === 'time' && version.unit === 'min' ? row.value / 60 : row.value;
      if (version.kind === 'time' && version.section === 'learn') {
        learnHours += value;
        if (publicIds.has(version.id)) publicLearnHours += value;
      }
      const points = byUnit.get(unit) ?? [];
      points.push({
        day: row.day,
        value
      });
      byUnit.set(unit, points);
    }
    if (!byUnit.size) byUnit.set(task.kind === 'yes' ? 'done' : task.kind === 'time' ? 'hours' : task.unit, []);
    const amount = [...byUnit].map(([unit, points]) => pretty(points.reduce((sum, point) => sum + point.value, 0)) + ' ' + label(lang, unit)).join(' · ');
    const visible = challenge.sections.includes(task.section);
    const habitStats = task.section === 'habits' ? habit(data, task, state.today) : null;
    if (habitStats) {
      habitSavings += habitStats.cost;
      if (publicIds.has(task.id)) publicHabitSavings += habitStats.cost;
    }
    if (!visible && !final) continue;
    const canShare = publicIds.has(task.id);
    if (canShare) summary.push(name + ' · ' + amount);
    const expandable = details(name + ' · ' + amount);
    expandable.addEventListener('toggle', () => {
      const content = expandable.querySelector('div');
      if (!expandable.open || !content || content.childElementCount) return;
      const heat = new Map<string, number>();
      for (const [key, point] of result.scores) {
        const [version, day] = key.split('/');
        if (ids.has(version)) heat.set(day, point);
      }
      const children = [chartCard(lang, name + ' · ' + tr('heatmap'), {
        ...heatmap(challenge.start, result.last, heat, lang),
        accent: sectionAccent[task.section]
      }, report, [amount], canShare)];
      for (const [unit, points] of byUnit) {
        if (!points.length) continue;
        const suffix = ' · ' + label(lang, unit);
        children.push(chartCard(lang, name + ' · ' + tr('weekly') + suffix, {
          ...series(totals(points, false)),
          accent: sectionAccent[task.section]
        }, report, undefined, canShare), chartCard(lang, name + ' · ' + tr('monthly') + suffix, {
          ...series(totals(points, true)),
          accent: sectionAccent[task.section]
        }, report, undefined, canShare));
      }
      if (habitStats) {
        const clean = tr(task.kind === 'limit' ? 'withinLimit' : 'clean', {
            n: habitStats.current
          }),
          saved = tr('moneySaved') + ' ' + cash(habitStats.cost);
        const habitLines = [clean, tr('best') + ' ' + habitStats.best, saved, tr('timeSaved') + ' ' + pretty(habitStats.minutes / 60) + ' ' + tr('hours')];
        const timeline = facts.filter(f => f.key === task.preset);
        children.push(card(el('div', 'split', heading(name), canShare ? shareButton(lang, {
          title: name,
          lines: habitLines
        }, report) : null), ...habitLines.map(text), timeline.length ? details(tr('health'), ...timeline.map(f => {
          const a = el('a', 'source', new URL(f.source).hostname);
          a.href = f.source;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          return el('div', 'group', text((habitStats.current >= f.day ? '✓ ' : '') + tr('badge', {
            n: f.day
          }) + ' · ' + translate(lang, f.text)), a);
        })) : null));
      }
      content.append(...children);
    });
    wrap.append(card(expandable, button(tr('history'), () => ctx.openTask(task.group_id), 'quiet')));
  }
  if (challenge.sections.includes('learn')) {
    const labelInput = input('text', '', {
      maxLength: 160,
      required: true
    });
    const studied = tr('hoursStudied', {
      n: pretty(learnHours)
    });
    wrap.append(card(el('div', 'split', heading(tr('milestones')), shareButton(lang, {
      title: tr('learn'),
      lines: [tr('hoursStudied', {
        n: pretty(publicLearnHours)
      }), ...publicData.milestones.filter(m => m.achieved).map(m => m.label)]
    }, report)), text(studied), ...milestones.map(m => el('div', 'split', text((m.achieved ? '✓ ' : '') + m.label), !final ? button(m.achieved ? tr('edit') : tr('achieved'), () => change('milestone', {
      id: m.id,
      achieved: !m.achieved
    }), 'quiet') : null)), !final ? form(tr('add'), () => change('milestone', {
      label: labelInput.value
    }), field(tr('milestone'), labelInput)) : null));
  }
  for (const kind of ['weight', 'measurement', 'mood'] as const) {
    if (!challenge.sections.includes(kind === 'mood' ? 'mind' : 'body') && !final) continue;
    const entries = wellness.filter(x => x.kind === kind && x.value !== null);
    const initial = challenge.body_plan?.startWeight;
    if (kind === 'weight' && initial) entries.unshift({
      id: 'initial',
      day: challenge.start,
      kind: 'weight',
      name: 'weight',
      value: initial,
      content: null
    });
    for (const name of new Set(entries.map(x => x.name))) {
      const rows = entries.filter(x => x.name === name);
      wrap.append(chartCard(lang, tr(kind) + (name === kind ? '' : ' · ' + name), series(rows.map(x => ({
        label: x.day.slice(5),
        value: x.value!
      })), true, kind === 'weight' ? challenge.body_plan?.goalWeight : undefined), report, [rows[rows.length - 1].day + ' · ' + pretty(rows[rows.length - 1].value!), ...(kind === 'weight' && challenge.body_plan?.goalWeight ? [tr('weightGoalLine', {
        n: challenge.body_plan.goalWeight
      })] : [])]));
    }
  }
  const journals = wellness.filter(x => x.kind === 'journal');
  if (journals.length && challenge.sections.includes('mind')) wrap.append(card(heading(tr('journal')), ...journals.map(x => details(x.day, text(x.content ?? '')))));
  if (challenge.sections.includes('body') || final) {
    const photos = wellness.filter(x => x.kind === 'photo');
    const preview = photosBlock(ctx, final ? [photos.find(p => p.name === 'before') ?? photos[0], [...photos].reverse().find(p => p.name === 'after') ?? photos[photos.length - 1]].filter((p, i, a): p is Wellness => !!p && a.indexOf(p) === i) : photos, loaded);
    if (preview) wrap.append(preview);
  }
  if (challenge.sections.includes('money')) {
    if (data.goals.length) {
      const lines = data.goals.map(g => g.label + ' · ' + cash(g.saved) + ' / ' + cash(g.target) + ' · ' + g.deadline);
      wrap.append(card(el('div', 'split', heading(tr('goals')), shareButton(lang, {
        title: tr('goals'),
        lines
      }, report)), ...lines.map(text)));
    }
    for (const kind of ['income', 'expense'] as const) {
      const entries = state.money.transactions.filter(row => row.kind === kind && row.day >= challenge.start && row.day <= result.last);
      if (entries.length) wrap.append(chartCard(lang, tr(kind) + ' · ' + tr('monthly'), series(totals(entries.map(row => ({
        day: row.day,
        value: ctx.toMajor(row.amount)
      })), true)), report));
    }
  }
  if (final) {
    const savings = [];
    if (challenge.sections.includes('habits') || habitSavings) savings.push(tr('moneySaved') + ' · ' + cash(habitSavings));
    if (data.goals.length) savings.push(tr('goals') + ' · ' + cash(data.goals.reduce((sum, g) => sum + g.saved, 0)));
    if (publicHabitSavings) summary.push(tr('moneySaved') + ' · ' + cash(publicHabitSavings));
    if (data.goals.length) summary.push(tr('goals') + ' · ' + cash(data.goals.reduce((sum, g) => sum + g.saved, 0)));
    wrap.prepend(card(el('div', 'split', heading(tr('final')), shareButton(lang, {
      title: tr('final'),
      chart: ring(safeProgress.percent),
      lines: summary,
      photos: loaded
    }, report)), text(challenge.start + ' – ' + result.last), ...savings.map(text), newChallenge ? button(tr('start'), newChallenge, 'primary') : null));
  }
  return wrap;
}
export function selectedDay(today: string, yesterday: boolean) {
  return yesterday ? addDay(today, -1) : today;
}
