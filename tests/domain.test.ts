import assert from 'node:assert/strict';
import { experience, levelFor, monthlyTransactions, publicDetail, weeklyReport, workoutVolume } from '../shared/activity';
import { addDay, habit, local, progress, scheduled, score, weekday, type Task } from '../shared/core';
import { generalLines, motivationLines } from '../shared/content/motivation';
import { dailyQuote, facts } from '../shared/facts';
import { itemLabels } from '../shared/catalog';
import { messages, t } from '../shared/i18n';
import { fixture, fixtureTask, test } from './support';
test('Monday-first schedules, task ranges and section periods', () => {
  const monday = '2026-01-05';
  const task = {
    ...fixtureTask,
    weekdays: 1,
    added: monday,
    removed: '2026-01-19'
  };
  const data = fixture([task]);
  assert.equal(weekday(monday), 0);
  assert.equal(addDay(monday, -1), '2026-01-04');
  assert.equal(scheduled(task, monday, data.periods), true);
  assert.equal(scheduled(task, '2026-01-06', data.periods), false);
  assert.equal(scheduled(task, '2026-01-19', data.periods), false);
  assert.equal(scheduled(task, monday, [{
    section: 'body',
    start: '2026-01-01',
    end: monday
  }]), false);
});
test('Local days and wall clock times across DST transitions', () => {
  assert.deepEqual(local(new Date('2026-03-08T06:59:00Z'), 'America/New_York'), {
    day: '2026-03-08',
    time: '01:59'
  });
  assert.deepEqual(local(new Date('2026-03-08T07:00:00Z'), 'America/New_York'), {
    day: '2026-03-08',
    time: '03:00'
  });
  assert.deepEqual(local(new Date('2026-11-01T05:30:00Z'), 'America/New_York'), local(new Date('2026-11-01T06:30:00Z'), 'America/New_York'));
  assert.equal(local(new Date('2026-03-08T21:00:00Z'), 'Asia/Yerevan').day, '2026-03-09');
});
test('Scores cap count and time, treat unlogged tasks as zero, and invert limits', () => {
  const limit = {
    ...fixtureTask,
    kind: 'limit' as const
  };
  assert.equal(score(fixtureTask, 12), 1);
  assert.equal(score(fixtureTask, 5), 0.5);
  assert.equal(score(limit, 0), 1);
  assert.equal(score(limit, 10), 1);
  assert.equal(score(limit, 12), 0.8);
  assert.equal(score(limit, 20), 0);
  assert.equal(score(limit, undefined), 0);
  assert.equal(score({
    ...fixtureTask,
    kind: 'yes'
  }, 1), 1);
});
test('Streak includes exactly 65%, ignores off days, and past due tasks break the streak', () => {
  const task = {
    ...fixtureTask,
    weekdays: 31
  };
  const data = fixture([task]);
  data.logs = ['2026-01-01', '2026-01-02', '2026-01-05'].map(day => ({
    task_id: task.id,
    day,
    value: 6.5
  }));
  assert.equal(progress(data, '2026-01-05').current, 3);
  assert.equal(progress(data, '2026-01-05').percent, 65);
  assert.equal(progress(data, '2026-01-07').current, 0);
  assert.equal(progress(data, '2026-01-07').best, 3);
});
test('Savings contribute a single averaged item when money is enabled', () => {
  const data = fixture();
  data.challenge.sections.push('money');
  data.logs = [{
    task_id: 'task',
    day: '2026-01-01',
    value: 10
  }];
  data.goals = [{
    id: 'one',
    label: 'One',
    target: 100,
    saved: 25,
    deadline: '2026-02-01'
  }, {
    id: 'two',
    label: 'Two',
    target: 100,
    saved: 150,
    deadline: '2026-02-01'
  }];
  assert.equal(progress(data, '2026-01-01').percent, 81);
});
test('Relapse resets current clean days and keeps best result and past savings', () => {
  const task: Task = {
    ...fixtureTask,
    section: 'habits',
    kind: 'yes',
    target: 1,
    habit_cost: 150,
    habit_minutes: 10
  };
  const data = fixture([task]);
  data.logs = [1, 1, 0, 1].map((value, index) => ({
    task_id: task.id,
    day: addDay('2026-01-01', index),
    value
  }));
  data.relapses = [{
    task_id: task.id,
    day: '2026-01-03',
    note: 'Trigger'
  }];
  assert.deepEqual(habit(data, task, '2026-01-04'), {
    current: 1,
    best: 2,
    total: 3,
    cost: 450,
    minutes: 30
  });
});
test('Reduction habits estimate savings against measured units', () => {
  const task: Task = {
    ...fixtureTask,
    section: 'habits',
    kind: 'limit',
    target: 5,
    habit_cost: 100,
    habit_minutes: 40,
    settings: {
      baseline: 70,
      period: 'week'
    }
  };
  const data = fixture([task]);
  data.logs = [{
    task_id: task.id,
    day: '2026-01-01',
    value: 5
  }];
  assert.deepEqual(habit(data, task, '2026-01-01'), {
    current: 1,
    best: 1,
    total: 1,
    cost: 50,
    minutes: 20
  });
});
test('XP uses the latest score and counts clean days, workouts and journals', () => {
  const habitTask: Task = {
    ...fixtureTask,
    id: 'habit',
    section: 'habits',
    kind: 'yes',
    target: 1
  };
  const data = fixture([fixtureTask, habitTask]);
  data.logs = [{
    task_id: 'task',
    day: '2026-01-01',
    value: 5
  }, {
    task_id: 'habit',
    day: '2026-01-01',
    value: 1
  }];
  data.workouts = [{
    id: 'a',
    day: '2026-01-01',
    activity: 'Gym',
    minutes: 30,
    note: '',
    exercises: [{
      name: 'Squat',
      sets: 3,
      reps: 5,
      weight: 50
    }]
  }];
  data.wellness = [{
    id: 'journal',
    kind: 'journal',
    day: '2026-01-01',
    name: 'journal',
    value: null,
    content: 'Example'
  }];
  assert.equal(experience(data, '2026-01-01'), 75);
  assert.equal(workoutVolume(data.workouts[0]), 750);
  assert.equal(levelFor(149).current.key, 'beginner');
  assert.equal(levelFor(150).current.key, 'committed');
  assert.equal(levelFor(5000).percent, 100);
});
test('Shared data omits private task groups across all historical versions', () => {
  const hidden = {
    ...fixtureTask,
    id: 'private',
    private: 1,
    group_id: 'private-group'
  };
  const old = {
    ...hidden,
    id: 'old',
    private: 0
  };
  const data = fixture([fixtureTask, hidden, old]);
  data.logs = [{
    task_id: 'task',
    day: '2026-01-01',
    value: 3,
    note: 'private note'
  }, {
    task_id: 'old',
    day: '2026-01-01',
    value: 10
  }];
  data.milestones = [{
    id: 'secret',
    label: 'secret',
    achieved: '2026-01-01',
    task_group: hidden.group_id
  }];
  const safe = publicDetail(data);
  assert.deepEqual(safe.tasks.map(task => task.id), ['task']);
  assert.equal(safe.logs[0].note, '');
  assert.equal(safe.milestones.length, 0);
});
test('Weekly report uses local Monday boundaries and budgets reset by local month', () => {
  const data = fixture();
  data.logs = [{
    task_id: 'task',
    day: '2026-01-11',
    value: 10
  }];
  const report = weeklyReport(data, '2026-01-12');
  assert.equal(report.start, '2026-01-05');
  assert.equal(report.end, '2026-01-11');
  assert.equal(report.bestDay, '2026-01-11');
  assert.equal(report.completed, 1);
  assert.deepEqual(monthlyTransactions([{
    day: '2026-01-31'
  }, {
    day: '2026-02-01'
  }], '2026-02-01'), [{
    day: '2026-02-01'
  }]);
});
test('Every authored i18n row contains text in English, Russian and Armenian with matching variables', () => {
  for (const [key, values] of Object.entries({
    ...messages,
    ...itemLabels
  })) {
    assert.equal(values.length, 3, key);
    assert.match(values[0], /[A-Za-z]/, key);
    assert.match(values[1], /[А-Яа-яЁё]/u, key);
    assert.match(values[2], /[Ա-Ֆա-ֆ]/u, key);
    const names = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map(item => item[1]).sort();
    assert.deepEqual(names(values[0]), names(values[1]), key);
    assert.deepEqual(names(values[0]), names(values[2]), key);
  }
  assert.equal(t('en', 'clean', {
    n: 8
  }), '8 days clean');
});
test('Every fact has a valid HTTPS citation and motivation has 45+ distinct trilingual lines per area', () => {
  for (const fact of facts) {
    const url = new URL(fact.source);
    assert.equal(url.protocol, 'https:');
    assert.ok(fact.day >= 0);
    assert.equal(fact.text.length, 3);
    assert.ok(fact.text.every(line => line.trim().length > 10));
  }
  for (const items of [...Object.values(motivationLines), generalLines]) {
    assert.ok(new Set(items.map(item => item[0])).size >= 45);
    for (const line of items) assert.ok(line.every(text => text.trim().length > 5), line[0]);
  }
  const week = Array.from({ length: 7 }, (_, i) => dailyQuote('hy', 'habits', addDay('2026-03-02', i), 'task-a'));
  assert.equal(new Set(week).size, 7);
  assert.notEqual(dailyQuote('en', 'body', '2026-03-02', 'task-a'), dailyQuote('en', 'body', '2026-03-02', 'task-b'));
});
