import { addDay, badgeDays, habit, local, scheduled, score, weekday, type Detail, type Task, type User } from '../shared/core';
import { botMotivation, botPlan, botTaskName, botWeekly, visibleTask } from './bot-content';
import { t } from '../shared/i18n';
import { type Env, Problem, all, one, run, statement, user, current, detail, record, accrueStatement } from './data';
import type { TelegramUser } from './auth';
export class TelegramError extends Error {
  constructor(public code: number, public retry: number) {
    super('Telegram API ' + code);
  }
}
export async function telegram<T>(env: Env, method: string, data: unknown): Promise<T> {
  const res = await fetch('https://api.telegram.org/bot' + env.BOT_TOKEN + '/' + method, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(data)
  });
  const out = await res.json<{
    ok: boolean;
    result: T;
    error_code?: number;
    parameters?: {
      retry_after?: number;
    };
  }>();
  if (!out.ok) throw new TelegramError(out.error_code ?? res.status, out.parameters?.retry_after ?? 60);
  return out.result;
}
type Button = {
  text: string;
  callback_data?: string;
  web_app?: {
    url: string;
  };
};
interface Message {
  message_id: number;
  chat: {
    id: number;
    type: string;
  };
  from?: TelegramUser;
  text?: string;
  reply_to_message?: {
    message_id: number;
  };
}
export interface Update {
  message?: Message;
  callback_query?: {
    id: string;
    from: TelegramUser;
    data?: string;
    message?: Message;
  };
}
interface Delivery {
  id: string;
  user_id: number;
  day: string;
  expires: number;
  status: string;
  task_id: string | null;
  message_id: number | null;
  partial_id: number | null;
}
const open = (env: Env, u: User) => ({
  text: t(u.language, 'open'),
  web_app: {
    url: env.APP_URL
  }
});
function send(env: Env, u: User, text: string, keys: Button[][] = [[open(env, u)]], force = false) {
  return telegram<{
    message_id: number;
  }>(env, 'sendMessage', {
    chat_id: u.id,
    text,
    reply_markup: force ? {
      force_reply: true,
      selective: true
    } : {
      inline_keyboard: keys
    },
    link_preview_options: {
      is_disabled: true
    }
  });
}
const callback = (action: string, row: Delivery) => ({
  callback_data: action + '|' + row.id
});
function controls(u: User, row: Delivery, task: Task): Button[][] {
  return [[{
    text: '✅ ' + t(u.language, 'done'),
    ...callback('d', row)
  }, ...(task.kind === 'yes' ? [] : [{
    text: '⏱ ' + t(u.language, 'partial'),
    ...callback('p', row)
  }]), {
    text: '⏭ ' + t(u.language, 'skip'),
    ...callback('s', row)
  }]];
}
export async function botUpdate(env: Env, update: Update) {
  const cb = update.callback_query;
  const msg = cb?.message ?? update.message;
  const actor = cb?.from ?? msg?.from;
  if (!msg || !actor || msg.chat.type !== 'private' || msg.chat.id !== actor.id || !Number.isSafeInteger(actor.id)) return;
  const command = !cb ? msg.text?.trim().split(/\s+/)[0].split('@')[0] : undefined;
  if (command === '/stats' && String(actor.id) !== env.OWNER_ID) return;
  if (!cb && !['/start', '/stats', '/today', '/help'].includes(command ?? '') && !msg.reply_to_message) return;
  const u = await user(env, actor.id, actor.language_code, command === '/start' || command === '/today' || command === '/help');
  const {
    day
  } = local(new Date(), u.timezone);
  if (command === '/start') {
    await send(env, u, t(u.language, 'greeting'));
    await telegram(env, 'setChatMenuButton', {
      chat_id: u.id,
      menu_button: {
        type: 'web_app',
        ...open(env, u)
      }
    });
    return;
  }
  if (command === '/help') {
    await send(env, u, t(u.language, 'help'));
    return;
  }
  if (command === '/today') {
    const challenge = await current(env, u.id);
    if (!challenge || day < challenge.start || day > challenge.end) {
      await send(env, u, t(u.language, 'noTasks'));
      return;
    }
    const data = await detail(env, challenge, false);
    const tasks = pendingTasks(data, day).slice(0, 15);
    const entries: Delivery[] = tasks.map(task => ({
      id: 'c' + crypto.randomUUID().replaceAll('-', ''),
      user_id: u.id,
      day,
      expires: Date.now() + 2 * 86400000,
      status: 'sent',
      task_id: task.id,
      message_id: null,
      partial_id: null
    }));
    const keys = tasks.map((task, index) => {
      const row = controls(u, entries[index], task)[0];
      row[0].text = '✅ ' + Array.from(botTaskName(task, u)).slice(0, 34).join('');
      return row;
    });
    keys.push([open(env, u)]);
    const sent = await send(env, u, botPlan(data, u, day), keys);
    if (entries.length) await env.DB.batch(entries.map(row => statement(env, "INSERT INTO deliveries(id,user_id,day,expires,status,task_id,message_id) VALUES(?,?,?,?,'sent',?,?)", row.id, u.id, day, row.expires, row.task_id, sent.message_id)));
    return;
  }
  if (command === '/stats') {
    const [users, challenges] = await Promise.all([all<{
      created: number;
      last_seen: number;
      timezone: string;
    }>(env, 'SELECT created,last_seen,timezone FROM users'), all<{
      end: string;
      closed: string | null;
      timezone: string;
    }>(env, 'SELECT c.end,c.closed,u.timezone FROM challenges c JOIN users u ON u.id=c.user_id')]);
    const now = Date.now(),
      active = users.filter(x => local(new Date(x.last_seen), x.timezone).day === local(new Date(now), x.timezone).day).length;
    const within = (n: number) => users.filter(x => x.last_seen >= now - n * 86400000).length;
    const recent = users.filter(x => local(new Date(x.created), x.timezone).day === local(new Date(now), x.timezone).day).length;
    await send(env, u, [t(u.language, 'stats') + ': ' + users.length, t(u.language, 'activeStats') + ': ' + [active, within(7), within(30)].join(' / '), t(u.language, 'newStats') + ': ' + recent, t(u.language, 'challengeStats') + ': ' + challenges.length + ' / ' + challenges.filter(c => c.closed || c.end < local(new Date(now), c.timezone).day).length].join('\n'));
    return;
  }
  try {
    const [action, key] = cb?.data?.split('|') ?? [];
    const delivery = cb ? await one<Delivery>(env, 'SELECT * FROM deliveries WHERE id=? AND user_id=? AND message_id=?', key ?? '', u.id, msg.message_id) : await one<Delivery>(env, 'SELECT * FROM deliveries WHERE partial_id=? AND user_id=?', msg.reply_to_message?.message_id ?? 0, u.id);
    if (delivery?.status !== 'sent' || !delivery.task_id || ![day, addDay(day, -1)].includes(delivery.day)) throw new Problem(403);
    const task = await one<Task>(env, 'SELECT * FROM tasks WHERE id=?', delivery.task_id);
    if (!task) throw new Problem(403);
    const updateKeys = async (replacement: Button[][]) => {
      if (!delivery.id.startsWith('c')) {
        await telegram(env, 'editMessageReplyMarkup', {
          chat_id: u.id,
          message_id: delivery.message_id,
          reply_markup: {
            inline_keyboard: replacement
          }
        });
        return;
      }
      const rows = await all<Delivery>(env, "SELECT * FROM deliveries WHERE user_id=? AND message_id=? AND id LIKE 'c%' AND status='sent' ORDER BY rowid", u.id, delivery.message_id);
      const challenge = await current(env, u.id);
      if (!challenge) return;
      const data = await detail(env, challenge, false);
      const keys = rows.flatMap(row => {
        if (row.id === delivery.id) return replacement;
        const item = data.tasks.find(task => task.id === row.task_id);
        if (!item) return [];
        const [buttons] = controls(u, row, item);
        buttons[0].text = '✅ ' + Array.from(botTaskName(item, u)).slice(0, 34).join('');
        return [buttons];
      });
      keys.push([open(env, u)]);
      await telegram(env, 'editMessageReplyMarkup', {
        chat_id: u.id,
        message_id: delivery.message_id,
        reply_markup: {
          inline_keyboard: keys
        }
      });
    };
    const logged = await one<{
      value: number;
    }>(env, 'SELECT value FROM logs WHERE task_id=? AND day=?', task.id, delivery.day);
    if (logged && score(task, logged.value) >= 1) throw new Problem(403);
    if (action === 'p' && task.kind !== 'yes') {
      const prompt = await send(env, u, t(u.language, 'reply'), [], true);
      await run(env, 'UPDATE deliveries SET partial_id=? WHERE id=?', prompt.message_id, delivery.id);
      await updateKeys([[25, 50, 75].map(n => ({
        text: n + '%',
        ...callback(String(n), delivery)
      })), controls(u, delivery, task)[0]]);
    } else if (action === 's') {
      await run(env, "UPDATE deliveries SET status='skipped',partial_id=NULL WHERE id=?", delivery.id);
      await updateKeys([]);
    } else {
      let value: number;
      if (action === 'd') value = task.target;else if (action && ['25', '50', '75'].includes(action) && task.kind !== 'yes') value = task.target * Number(action) / 100;else if (!cb && task.kind !== 'yes' && /^\d+(?:[.,]\d+)?$/.test(msg.text?.trim() ?? '')) value = Number(msg.text!.trim().replace(',', '.'));else throw new Problem();
      await record(env, u.id, task.id, delivery.day, value, day);
      await run(env, "UPDATE deliveries SET status='logged',partial_id=NULL WHERE id=?", delivery.id);
      const challenge = await current(env, u.id);
      const data = challenge ? await detail(env, challenge, false) : null;
      const fresh = data?.tasks.find(row => row.id === task.id);
      const line = data && fresh ? botMotivation(data, u, delivery.day, fresh) : '';
      await send(env, u, t(u.language, 'saved') + (line ? '\n' + line : ''));
      if (delivery.message_id) await updateKeys([]);
    }
    if (cb) await telegram(env, 'answerCallbackQuery', {
      callback_query_id: cb.id
    });
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    if (cb) await telegram(env, 'answerCallbackQuery', {
      callback_query_id: cb.id,
      text: t(u.language, error.status === 403 ? 'forbidden' : 'invalid')
    });else await send(env, u, t(u.language, 'invalid'));
  }
}
function pendingTasks(data: Detail, day: string) {
  const logged = new Map(data.logs.filter(l => l.day === day).map(l => [l.task_id, l.value]));
  return data.tasks.filter(task => scheduled(task, day, data.periods) && score(task, logged.get(task.id)) < 1);
}
type Candidate = User & {
  start: string;
  end: string;
  sections: string;
  challenge_id: string;
};
async function enqueue(env: Env, now: number) {
  const candidates = await all<Candidate>(env, `SELECT u.*,c.start,c.end,c.sections,c.id challenge_id FROM users u
    JOIN challenges c ON c.user_id=u.id AND c.closed IS NULL WHERE u.bot_active=1 AND u.reminders=1 AND u.deleting=0
    AND c.start<=? AND c.end>=?`, new Date(now + 86400000).toISOString().slice(0, 10), new Date(now - 86400000).toISOString().slice(0, 10));
  const eligible = await all<Task & {
    challenge_id: string;
  }>(env, `SELECT t.* FROM tasks t
    JOIN challenges c ON c.id=t.challenge_id JOIN users u ON u.id=c.user_id
    WHERE u.bot_active=1 AND u.reminders=1 AND u.deleting=0 AND c.closed IS NULL
    AND c.start<=? AND c.end>=? AND t.reminder IS NOT NULL`, new Date(now + 86400000).toISOString().slice(0, 10), new Date(now - 86400000).toISOString().slice(0, 10));
  const byChallenge = new Map<string, Task[]>();
  for (const task of eligible) {
    const group = byChallenge.get(task.challenge_id) ?? [];
    group.push(task);
    byChallenge.set(task.challenge_id, group);
  }
  const items: D1PreparedStatement[] = [];
  const create = (id: string, u: Candidate, day: string, task: string | null = null) => items.push(statement(env, 'INSERT OR IGNORE INTO deliveries(id,user_id,day,expires,status,task_id) VALUES(?,?,?,?,?,?)', id, u.id, day, now + 6 * 3600000, 'pending', task));
  const previous = await one<{
    value: number;
  }>(env, "SELECT value FROM cron_state WHERE key='scan'");
  const from = Math.max(previous?.value ?? now - 60000, now - 15 * 60000);
  const localTimes = new Map<string, ReturnType<typeof local>[]>();
  for (const u of candidates) {
    let times = localTimes.get(u.timezone);
    if (!times) {
      times = [];
      for (let at = from + 60000; at <= now; at += 60000) times.push(local(new Date(at), u.timezone));
      localTimes.set(u.timezone, times);
    }
    const latest = times[times.length - 1];
    if (!latest || latest.day < u.start || latest.day > u.end) continue;
    const day = latest.day;
    const today = times.filter(x => x.day === day);
    const enabled = JSON.parse(u.sections) as string[];
    for (const task of byChallenge.get(u.challenge_id) ?? []) {
      if (enabled.includes(task.section) && task.added <= day && (!task.removed || task.removed > day) && task.weekdays & 1 << weekday(day) && today.some(x => x.time === task.reminder)) create('t' + task.id.replaceAll('-', '') + day.replaceAll('-', ''), u, day, task.id);
    }
    if (u.morning && today.some(x => x.time === u.morning_time)) create('a' + u.id + day, u, day);
    if (weekday(day) === 0 && today.some(x => x.time === (u.morning_time ?? '08:00'))) create('w' + u.id + day, u, day);
    if (u.evening && today.some(x => x.time === '21:00')) create('e' + u.id + day, u, day);
    if (env.MEDIA && enabled.includes('body') && day.slice(-2) === '01' && today.some(x => x.time === '18:00')) create('p' + u.id + day, u, day);
    if (enabled.includes('habits') && today.some(x => x.time === '21:00')) create('m' + u.id + day, u, day);
  }
  if (Math.floor(now / 60000) % 15 === 0) {
    const zones = await all<{
      timezone: string;
    }>(env, 'SELECT DISTINCT u.timezone FROM recurring r JOIN users u ON u.id=r.user_id WHERE u.deleting=0');
    for (const {
      timezone
    } of zones) {
      const day = local(new Date(now), timezone).day;
      if (local(new Date(now - 15 * 60000), timezone).day !== day) items.push(accrueStatement(env, day, {
        timezone
      }));
    }
  }
  for (let i = 0; i < items.length; i += 50) await env.DB.batch(items.slice(i, i + 50));
  await run(env, "INSERT INTO cron_state VALUES('scan',?) ON CONFLICT(key) DO UPDATE SET value=max(value,excluded.value)", now);
}
export async function cron(env: Env, instant: number) {
  const now = Math.floor(instant / 60000) * 60000;
  await enqueue(env, now);
  await run(env, 'DELETE FROM deliveries WHERE expires<?', now - 2 * 86400000);
  const pause = await one<{
    value: number;
  }>(env, "SELECT value FROM cron_state WHERE key='telegram_pause'");
  if (pause && pause.value > Date.now()) return;
  const rows = await all<Delivery>(env, `SELECT d.* FROM deliveries d JOIN users u ON u.id=d.user_id
    WHERE d.status='pending' AND d.retry_at<=? AND d.expires>? AND u.bot_active=1 AND u.reminders=1 AND u.deleting=0
    ORDER BY d.retry_at,d.expires LIMIT 3`, Date.now(), now);
  for (const row of rows) {
    const claim = await run(env, "UPDATE deliveries SET retry_at=? WHERE id=? AND status='pending' AND retry_at<=?", Date.now() + 60000, row.id, Date.now());
    if (!claim.meta.changes) continue;
    try {
      const u = await one<User>(env, 'SELECT * FROM users WHERE id=? AND bot_active=1 AND reminders=1 AND deleting=0', row.user_id);
      const c = u ? await current(env, u.id) : null;
      let message = '';
      let keys: Button[][] | undefined;
      if (u && c && row.day >= c.start && row.day <= c.end && row.day === local(new Date(), u.timezone).day) {
        const data = await detail(env, c, false);
        const tasks = pendingTasks(data, row.day);
        const task = tasks.find(x => x.id === row.task_id);
        if (task) {
          message = botTaskName(task, u) + '\n' + botMotivation(data, u, row.day, task);
          keys = controls(u, row, task);
        } else if (row.id.startsWith('a') && u.morning) message = botPlan(data, u, row.day);else if (row.id.startsWith('w')) message = botWeekly(data, u, row.day);else if (row.id.startsWith('e') && u.evening) message = t(u.language, 'left', {
          n: tasks.length
        }) + '\n' + botMotivation(data, u, row.day);else if (row.id.startsWith('p') && env.MEDIA && c.sections.includes('body')) message = t(u.language, 'photoPing');else if (row.id.startsWith('m') && c.sections.includes('habits')) {
          message = data.tasks.filter(x => x.section === 'habits' && x.kind === 'yes' && visibleTask(x, u) && scheduled(x, row.day, data.periods) && data.logs.some(log => log.day === row.day && log.task_id === x.id && log.value === 1) && badgeDays.includes(habit(data, x, row.day).current)).map(x => {
            return '🎉 ' + botTaskName(x, u) + ' · ' + t(u.language, 'clean', {
              n: habit(data, x, row.day).current
            }) + '\n' + botMotivation(data, u, row.day, x);
          }).join('\n\n');
        }
      }
      const sent = u && message ? await send(env, u, message, keys) : null;
      await run(env, "UPDATE deliveries SET status=?,message_id=? WHERE id=?", sent ? 'sent' : 'skipped', sent?.message_id ?? null, row.id);
      if (sent) await new Promise(resolve => setTimeout(resolve, 1050));
    } catch (error) {
      if (error instanceof TelegramError && error.code === 403) {
        await env.DB.batch([statement(env, 'UPDATE users SET bot_active=0 WHERE id=?', row.user_id), statement(env, "UPDATE deliveries SET status='skipped' WHERE id=?", row.id)]);
      } else if (error instanceof TelegramError && error.code === 429) {
        const retry = Date.now() + error.retry * 1000;
        await env.DB.batch([statement(env, 'UPDATE deliveries SET retry_at=? WHERE id=?', retry, row.id), statement(env, "INSERT INTO cron_state VALUES('telegram_pause',?) ON CONFLICT(key) DO UPDATE SET value=max(value,excluded.value)", retry)]);
        break;
      } else if (error instanceof TelegramError && error.code === 400) {
        await run(env, "UPDATE deliveries SET status='skipped' WHERE id=?", row.id);
      } else console.error('Reminder delivery failed');
    }
  }
}
