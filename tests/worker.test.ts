import assert from 'node:assert/strict';
import { addDay, currencyScale, type State } from '../shared/core';
import { telegramAuth } from '../worker/auth';
import { accrue, all, record, run } from '../worker/data';
import { botMotivation, botTaskName } from '../worker/bot-content';
import worker from '../worker/index';
import { fixture, fixtureTask, signedData, sqliteBindings, test } from './support';
test('Telegram HMAC accepts authentic data and rejects stale, duplicate and modified fields', async () => {
  const {
    env
  } = sqliteBindings();
  const raw = signedData(env.BOT_TOKEN);
  assert.equal((await telegramAuth(raw, env.BOT_TOKEN)).id, 19);
  await assert.rejects(() => telegramAuth(raw + '&user=%7B%7D', env.BOT_TOKEN));
  await assert.rejects(() => telegramAuth(signedData(env.BOT_TOKEN, 19, 86402), env.BOT_TOKEN));
  await assert.rejects(() => telegramAuth(raw.replace('19', '20'), env.BOT_TOKEN));
});
test('Additive migration preserves old rows and defaults privacy and notes', () => {
  const {
    database
  } = sqliteBindings(db => {
    db.exec("INSERT INTO users(id,last_seen,created) VALUES(19,0,0); INSERT INTO challenges(id,user_id,start,end,days,sections) VALUES('c',19,'2026-01-01','2026-01-07',7,'[\"body\"]');");
    db.exec("INSERT INTO tasks(id,challenge_id,section,name,emoji,kind,unit,target,weekdays,added,group_id) VALUES('t','c','body','Existing','','count','reps',10,127,'2026-01-01','g'); INSERT INTO logs(task_id,day,value) VALUES('t','2026-01-01',15);");
  });
  database.exec("INSERT INTO logs VALUES('t','2026-01-02',2); INSERT INTO relapses VALUES('t','2026-01-02'); INSERT INTO milestones VALUES('m','c','Existing',NULL)");
  const row = database.prepare("SELECT t.name,t.private,l.value,coalesce(d.note,'') note FROM tasks t JOIN logs l ON l.task_id=t.id LEFT JOIN log_details d ON d.task_id=l.task_id AND d.day=l.day ORDER BY l.day").get();
  assert.equal(row?.name, 'Existing');
  assert.equal(row?.private, 0);
  assert.equal(row?.value, 15);
  assert.equal(row?.note, '');
});
test('D1 recurring income clamps 29–31 to the month end and is idempotent', async () => {
  const {
    env
  } = sqliteBindings();
  await run(env, 'INSERT INTO users(id,last_seen,created) VALUES(19,0,0)');
  for (const day of [29, 30, 31]) await run(env, 'INSERT INTO recurring VALUES(?,?,?,?,?,?)', 'r' + day, 19, 100, 'Salary', day, '2026-02');
  await accrue(env, 19, '2026-03-31');
  await accrue(env, 19, '2026-03-31');
  const dates = await all<{
    day: string;
  }>(env, 'SELECT day FROM transactions ORDER BY day');
  assert.deepEqual(dates.map(row => row.day), ['2026-02-28', '2026-02-28', '2026-02-28', '2026-03-29', '2026-03-30', '2026-03-31']);
});
test('Worker saves guide choices, preserves bot log notes, gates R2, and protects the webhook', async () => {
  const {
    env
  } = sqliteBindings();
  async function send(path: string, payload?: unknown, method?: string) {
    return worker.fetch(new Request('https://worker.example/api/' + path, {
      method: method ?? (payload ? 'POST' : 'GET'),
      headers: {
        Origin: new URL(env.APP_URL).origin,
        'X-Telegram-Init-Data': signedData(env.BOT_TOKEN),
        'X-Timezone': 'UTC'
      },
      body: payload ? JSON.stringify(payload) : undefined
    }), env);
  }
  async function write(path: string, payload: unknown) {
    assert.equal((await send(path, payload)).status, 204, path);
  }
  const initial = await (await send('state')).json<State>();
  assert.equal(initial.capabilities.media, false);
  assert.equal((await send('photo/123')).status, 503);
  const habit = {
    ...fixtureTask,
    section: 'habits',
    name: 'Private habit',
    kind: 'yes',
    unit: '',
    preset: 'vaping',
    private: true,
    settings: {
      why: 'Personal reason',
      baseline: 3,
      period: 'day',
      costPerUnit: 2
    }
  };
  const study = {
    ...fixtureTask,
    section: 'learn',
    name: 'German',
    kind: 'time',
    unit: 'min',
    preset: 'languageTask',
    settings: {
      currentLevel: 'A1',
      targetLevel: 'B1'
    },
    milestone: 'Hold a conversation'
  };
  await write('challenge', {
    start: initial.today,
    days: 7,
    sections: ['body', 'habits', 'learn', 'money'],
    language: 'en',
    currency: 'USD',
    tasks: [habit, study],
    setup: {
      body: {
        goal: 'lose',
        startWeight: 82,
        goalWeight: 75
      },
      money: {
        balance: 850,
        income: 1000,
        incomeNote: 'Salary',
        monthday: 1,
        budgets: [{
          name: 'Food',
          amount: 50
        }],
        goal: {
          label: 'Train',
          target: 100,
          deadline: initial.today
        }
      }
    }
  });
  let state = await (await send('state')).json<State>();
  assert.equal(state.active?.challenge.body_plan?.goalWeight, 75);
  assert.equal(state.money.budgets.length, 1);
  assert.equal(state.active?.milestones.length, 1);
  const [habitTask, studyTask] = state.active!.tasks;
  await write('log', {
    id: studyTask.id,
    day: state.today,
    value: 5,
    note: 'Examples',
    words: 8
  });
  await record(env, 19, studyTask.id, state.today, 10, state.today);
  await write('urge', {
    id: habitTask.id,
    day: state.today,
    note: 'Handled'
  });
  await write('relapse', {
    id: habitTask.id,
    day: state.today,
    note: 'Trigger'
  });
  await write('workout', {
    day: state.today,
    activity: 'Gym',
    minutes: 30,
    note: 'Easy',
    exercises: [{
      name: 'Squat',
      sets: 3,
      reps: 8,
      weight: 20
    }]
  });
  assert.equal((await send('log', {
    id: studyTask.id,
    day: addDay(state.today, -2),
    value: 5
  })).status, 403);
  await write('plan-add', {
    section: 'mind',
    tasks: [{
      ...fixtureTask,
      section: 'mind',
      preset: 'moodCheck',
      kind: 'yes'
    }]
  });
  state = await (await send('state')).json<State>();
  assert.ok(state.active?.challenge.sections.includes('mind'));
  assert.equal(state.active?.workouts?.[0].exercises[0].name, 'Squat');
  assert.equal(state.active?.urges?.[0].note, 'Handled');
  assert.equal(state.active?.relapses[0].note, 'Trigger');
  const log = state.active?.logs.find(row => row.task_id === studyTask.id);
  assert.equal(log?.note, 'Examples');
  assert.equal(log?.words, 8);
  assert.equal(log?.value, 10);
  await write('plan-add', {
    section: 'money',
    tasks: [],
    money: {
      incomes: [{ note: 'Shop', amount: 300, monthday: 10 }, { note: 'Factory', amount: 700, monthday: 20 }],
      goals: [{ label: 'Laptop', target: 900, deadline: state.active!.challenge.end }, { label: 'Trip', target: 400, deadline: state.active!.challenge.end }]
    }
  });
  state = await (await send('state')).json<State>();
  assert.deepEqual(state.money.recurring.map(row => row.note).sort(), ['Factory', 'Salary', 'Shop']);
  assert.equal(state.active?.goals.length, 3);
  const shop = state.money.recurring.find(row => row.note === 'Shop')!;
  await write('recurring', { id: shop.id, note: 'Corner shop', amount: 350, monthday: 11 });
  const food = state.money.budgets[0];
  await write('transaction', { kind: 'expense', amount: 5, category: 'Food', note: '', day: state.today });
  await write('budget', { id: food.id, name: 'Groceries', amount: 60 });
  const trip = state.active!.goals.find(goal => goal.label === 'Trip')!;
  await write('goal', { id: trip.id, label: 'Summer trip', target: 450, deadline: trip.deadline, saved: 20 });
  await write('workout', { id: state.active!.workouts![0].id, remove: true });
  await write('milestone', { id: state.active!.milestones[0].id, remove: true });
  state = await (await send('state')).json<State>();
  const renamed = state.money.recurring.find(row => row.note === 'Corner shop');
  assert.equal(renamed?.monthday, 11);
  assert.equal(state.money.budgets[0].name, 'Groceries');
  assert.ok(state.money.transactions.some(row => row.category === 'Groceries'));
  assert.equal(state.active?.goals.find(goal => goal.label === 'Summer trip')?.saved, 2000);
  assert.equal(state.active?.workouts?.length, 0);
  assert.equal(state.active?.milestones.length, 0);
  await write('milestone', { label: 'Finish A1', deadline: state.active!.challenge.end });
  state = await (await send('state')).json<State>();
  await write('milestone', { id: state.active!.milestones[0].id, label: 'Finish A2', deadline: state.today });
  state = await (await send('state')).json<State>();
  assert.equal(state.active?.milestones[0].label, 'Finish A2');
  assert.equal(state.active?.milestones[0].deadline, state.today);
  const customHabit = { ...fixtureTask, section: 'habits', preset: null, name: 'Nail biting at work', emoji: '✨', kind: 'yes', unit: '', target: 1 };
  await write('plan-add', { section: 'habits', tasks: [customHabit, { ...customHabit, name: 'Energy drinks', kind: 'limit', unit: 'cans', target: 1 }] });
  state = await (await send('state')).json<State>();
  assert.ok(state.active?.tasks.some(task => task.name === 'Energy drinks' && task.unit === 'cans'));
  const before = state.user.balance;
  const factor = currencyScale('AMD') / currencyScale(state.user.currency);
  await write('challenge', {
    start: state.today,
    days: 30,
    sections: ['money'],
    language: 'en',
    currency: 'AMD',
    tasks: [],
    restart: true,
    setup: { money: { incomes: [{ note: 'Salary', amount: 1000, monthday: 1 }] } }
  });
  state = await (await send('state')).json<State>();
  assert.equal(state.user.currency, 'AMD');
  assert.equal(state.user.balance, Math.round(before * factor));
  assert.equal((await worker.fetch(new Request('https://worker.example/webhook', {
    method: 'POST'
  }), env)).status, 403);
  assert.equal((await send('data', undefined, 'DELETE')).status, 204);
  assert.equal((await (await send('state')).json<State>()).active, null);
});
test('Bot never emits task names, emojis or reasons for a private task without opt-in', () => {
  const task = {
    ...fixtureTask,
    name: 'Secret name',
    emoji: '🧫',
    private: 1,
    settings: {
      why: 'Secret reason'
    }
  };
  const data = fixture([task]);
  const base = {
    id: 19,
    language: 'en' as const,
    timezone: 'UTC',
    currency: 'USD',
    plan: 'free' as const,
    reminders: 1,
    evening: 1,
    balance: 0
  };
  assert.equal(botTaskName(task, base), '🔒 Private task');
  assert.doesNotMatch(botMotivation(data, base, '2026-01-01', task), /Secret|🧫/);
  assert.equal(botTaskName(task, {
    ...base,
    private_bot: 1
  }), '🧫 Secret name');
});
test('Mock Telegram transport verifies /today controls without revealing a private task', async () => {
  const {
    env
  } = sqliteBindings();
  const {
    user,
    mutation
  } = await import('../worker/data');
  const account = await user(env, 19, 'en', true, 'UTC');
  const today = new Date().toISOString().slice(0, 10);
  await mutation(env, account, today, 'challenge', {
    start: today,
    days: 7,
    sections: ['body'],
    language: 'en',
    tasks: [{
      ...fixtureTask,
      name: 'Secret workout',
      emoji: '🧫',
      private: true
    }, {
      ...fixtureTask,
      name: 'Visible workout'
    }]
  });
  const actualFetch = globalThis.fetch;
  const sent: {
    method: string;
    payload: Record<string, unknown>;
  }[] = [];
  globalThis.fetch = async (url, init) => {
    const target = new URL(String(url));
    assert.equal(target.hostname, 'api.telegram.org');
    const method = target.pathname.split('/').pop()!;
    const payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
    sent.push({
      method,
      payload
    });
    return Response.json({
      ok: true,
      result: {
        message_id: 101
      }
    });
  };
  try {
    const actor = {
      id: 19,
      language_code: 'en'
    };
    const chat = {
      id: 19,
      type: 'private'
    };
    const send = (payload: unknown) => worker.fetch(new Request('https://worker.example/webhook', {
      method: 'POST',
      headers: {
        'X-Telegram-Bot-Api-Secret-Token': env.WEBHOOK_SECRET
      },
      body: JSON.stringify(payload)
    }), env);
    assert.equal((await send({
      message: {
        message_id: 22,
        chat,
        from: actor,
        text: '/today'
      }
    })).status, 200);
    const text = String(sent[0].payload.text);
    assert.match(text, /Private task/);
    assert.match(text, /Visible workout/);
    assert.doesNotMatch(text, /Secret workout|🧫/);
    const markup = sent[0].payload.reply_markup as {
      inline_keyboard: {
        text: string;
        callback_data: string;
      }[][];
    };
    const key = markup.inline_keyboard[0][0].callback_data;
    assert.equal((await send({
      callback_query: {
        id: 'test',
        from: actor,
        data: key,
        message: {
          message_id: 101,
          chat
        }
      }
    })).status, 200);
    assert.equal((await all(env, 'SELECT * FROM logs')).length, 1);
    const edited = sent.find(row => row.method === 'editMessageReplyMarkup');
    const keys = JSON.stringify(edited?.payload.reply_markup);
    assert.match(keys, /Visible workout/);
    assert.doesNotMatch(keys, /Secret workout|🧫/);
  } finally {
    globalThis.fetch = actualFetch;
  }
});
