import { hasFeature, local } from '../shared/core';
import { equal, telegramAuth } from './auth';
import { botUpdate, cron, telegram, type Update } from './bot';
import { Problem, all, current, detail, id, mutation, object, one, ownedChallenge, run, state, str, user, type Env } from './data';
const photoLimit = 4 * 1024 * 1024;
const shareLifetime = 24 * 3600 * 1000;
const mediaHeaders = (content: string, cache = 'private, no-store') => ({
  'Content-Type': content,
  'Cache-Control': cache,
  'X-Content-Type-Options': 'nosniff'
});
const authHeader = 'x-telegram-init-data';
function uuid(value: string) {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value)) throw new Problem(404);
  return value;
}
async function picture(request: Request) {
  const mime = request.headers.get('Content-Type');
  if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') throw new Problem(415);
  const reader = request.body?.getReader();
  if (!reader) throw new Problem();
  const parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.length;
    if (length > photoLimit) {
      await reader.cancel();
      throw new Problem(413);
    }
    parts.push(part.value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  const matches = (offset: number, text: string) => [...text].every((char, index) => bytes[offset + index] === char.charCodeAt(0));
  if (length < 32 || mime === 'image/jpeg' && (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) || mime === 'image/png' && (!matches(1, 'PNG') || bytes[0] !== 137) || mime === 'image/webp' && (!matches(0, 'RIFF') || !matches(8, 'WEBP'))) throw new Problem(415);
  return {
    bytes,
    mime
  };
}
async function input(request: Request) {
  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > 65536) throw new Problem(413);
  const data = await request.text();
  if (data.length > 65536) throw new Problem(413);
  try {
    return object(JSON.parse(data));
  } catch {
    throw new Problem();
  }
}
async function purge(env: Env, uid: number) {
  await run(env, 'UPDATE users SET deleting=1 WHERE id=?', uid);
  if (env.MEDIA) for (const prefix of ['photos/', 'share/']) {
    let cursor: string | undefined;
    do {
      const page = await env.MEDIA.list({
        prefix: prefix + uid + '/',
        cursor,
        limit: 1000
      });
      if (page.objects.length) await env.MEDIA.delete(page.objects.map(x => x.key));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  await run(env, 'DELETE FROM users WHERE id=? AND deleting=1', uid);
}
async function expiry(env: Env, now: number) {
  const previous = await one<{
    value: number;
  }>(env, "SELECT value FROM cron_state WHERE key='media'");
  if (previous && previous.value > now - 3600000) return;
  let cursor: string | undefined;
  if (env.MEDIA) do {
    const page = await env.MEDIA.list({
      prefix: 'share/',
      limit: 1000,
      cursor
    });
    const expired = page.objects.filter(x => x.uploaded.getTime() + shareLifetime <= now);
    if (expired.length) await env.MEDIA.delete(expired.map(x => x.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  for (const entry of await all<{
    id: number;
  }>(env, 'SELECT id FROM users WHERE deleting=1 LIMIT 10')) await purge(env, entry.id);
  await run(env, "INSERT INTO cron_state VALUES('media',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", now);
}
async function route(request: Request, env: Env) {
  const url = new URL(request.url);
  const path = url.pathname.split('/').filter(Boolean);
  const method = request.method;
  if (path[0] === 'webhook' && path.length === 1 && method === 'POST') {
    if (!env.WEBHOOK_SECRET || !equal(request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '', env.WEBHOOK_SECRET)) throw new Problem(403);
    await botUpdate(env, (await input(request)) as Update);
    return new Response('OK');
  }
  if (path[0] === 'card' && path.length === 3 && method === 'GET') {
    if (!/^\d{1,16}$/.test(path[1]) || !env.MEDIA) throw new Problem(404);
    const entity = await env.MEDIA.get('share/' + path[1] + '/' + uuid(path[2]));
    if (!entity || entity.uploaded.getTime() + shareLifetime <= Date.now()) throw new Problem(404);
    return new Response(entity.body, {
      headers: mediaHeaders(entity.httpMetadata?.contentType ?? 'image/png', 'no-store')
    });
  }
  if (path[0] !== 'api') throw new Problem(404);
  if (request.headers.get('Origin') !== new URL(env.APP_URL).origin) throw new Problem(403);
  if (method === 'OPTIONS') return new Response(null, {
    status: 204
  });
  const actor = await telegramAuth(request.headers.get(authHeader) ?? '', env.BOT_TOKEN);
  const u = await user(env, actor.id, actor.language_code, false, request.headers.get('X-Timezone') ?? undefined);
  const {
    day
  } = local(new Date(), u.timezone);
  const endpoint = path[1];
  const media = env.MEDIA;
  if (!media && (endpoint === 'photo' || endpoint === 'share' || endpoint === 'prepare')) throw new Problem(503);
  if (method === 'DELETE' && endpoint === 'data' && path.length === 2) {
    await purge(env, u.id);
    return new Response(null, {
      status: 204
    });
  }
  if (!hasFeature(u, 'core') || (await one(env, 'SELECT id FROM users WHERE id=? AND deleting=1', u.id))) throw new Problem(409);
  if (method === 'GET' && endpoint === 'state' && path.length === 2) return Response.json(await state(env, u, day));
  if (method === 'GET' && endpoint === 'history' && path.length === 3) return Response.json(await detail(env, await ownedChallenge(env, u.id, uuid(path[2]))));
  if (endpoint === 'photo') {
    if (method === 'GET' && path.length === 3) {
      const photo = await one<{
        content: string;
      }>(env, `SELECT w.content FROM wellness w JOIN challenges c ON c.id=w.challenge_id
        WHERE w.id=? AND c.user_id=? AND w.kind='photo'`, uuid(path[2]), u.id);
      const entity = photo && (await media!.get(photo.content));
      if (!entity) throw new Problem(404);
      return new Response(entity.body, {
        headers: mediaHeaders(entity.httpMetadata?.contentType ?? 'image/jpeg')
      });
    }
    if (method === 'POST' && path.length === 2) {
      const c = await current(env, u.id);
      if (!c || !c.sections.includes('body') || day < c.start || day > c.end) throw new Problem(403);
      const name = str(url.searchParams.get('name'), 20);
      if (name !== 'before' && name !== 'after') throw new Problem();
      const {
          bytes,
          mime
        } = await picture(request),
        photo = id(),
        key = 'photos/' + u.id + '/' + photo;
      await media!.put(key, bytes, {
        httpMetadata: {
          contentType: mime
        }
      });
      try {
        const result = await run(env, `INSERT INTO wellness SELECT ?,?,?,'photo',?,NULL,?
          WHERE EXISTS(SELECT 1 FROM users WHERE id=? AND deleting=0)`, photo, c.id, day, name, key, u.id);
        if (!result.meta.changes) throw new Problem(409);
      } catch (error) {
        await media!.delete(key);
        throw error;
      }
      return Response.json({
        id: photo
      }, {
        status: 201
      });
    }
  }
  if (method === 'POST' && endpoint === 'share' && path.length === 2) {
    const {
        bytes,
        mime
      } = await picture(request),
      card = id();
    const url = new URL('/card/' + u.id + '/' + card, request.url);
    const key = 'share/' + u.id + '/' + card;
    await media!.put(key, bytes, {
      httpMetadata: {
        contentType: mime
      }
    });
    if (!(await one(env, 'SELECT id FROM users WHERE id=? AND deleting=0', u.id))) {
      await media!.delete(key);
      throw new Problem(409);
    }
    return Response.json({
      url: url.href
    }, {
      status: 201
    });
  }
  if (method === 'POST' && endpoint === 'prepare' && path.length === 2) {
    const inputBody = await input(request);
    const card = uuid(str(inputBody.id, 36));
    const entity = await media!.head('share/' + u.id + '/' + card);
    if (!entity || entity.uploaded.getTime() + shareLifetime <= Date.now() || entity.httpMetadata?.contentType !== 'image/jpeg') throw new Problem(404);
    const photo_url = new URL('/card/' + u.id + '/' + card, request.url).href;
    return Response.json(await telegram(env, 'savePreparedInlineMessage', {
      user_id: u.id,
      allow_user_chats: true,
      allow_bot_chats: true,
      allow_group_chats: true,
      allow_channel_chats: true,
      result: {
        type: 'photo',
        id: card,
        photo_url,
        thumbnail_url: photo_url,
        caption: 'Level Up\nhttps://t.me/' + env.BOT_USERNAME
      }
    }));
  }
  if (method === 'POST' && path.length === 2) {
    await mutation(env, u, day, endpoint, await input(request));
    return new Response(null, {
      status: 204
    });
  }
  throw new Problem(404);
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    let response: Response;
    try {
      response = await route(request, env);
    } catch (error) {
      if (error instanceof Problem) response = Response.json({
        error: error.status === 400 ? 'invalid' : error.status === 401 ? 'telegram' : 'forbidden'
      }, {
        status: error.status
      });else {
        console.error('Request failed', error instanceof Error ? error.name : 'unknown');
        response = Response.json({
          error: 'error'
        }, {
          status: 500
        });
      }
    }
    const headers = new Headers(response.headers);
    headers.set('Vary', 'Origin');
    if (new URL(request.url).pathname.startsWith('/api/')) headers.set('Cache-Control', 'no-store');
    const origin = request.headers.get('Origin');
    if (origin === new URL(env.APP_URL).origin) {
      headers.set('Access-Control-Allow-Origin', origin);
      headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      headers.set('Access-Control-Allow-Headers', authHeader + ', x-timezone, content-type');
      headers.set('Access-Control-Max-Age', '86400');
    }
    return new Response(response.body, {
      status: response.status,
      headers
    });
  },
  async scheduled(controller: ScheduledController, env: Env) {
    await cron(env, controller.scheduledTime);
    await expiry(env, controller.scheduledTime);
  }
} satisfies ExportedHandler<Env>;
