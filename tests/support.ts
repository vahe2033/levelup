import { test as nodeTest } from 'node:test';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import type { Env } from '../worker/data';
import type { Detail, Task } from '../shared/core';
export const test = process.env.VITEST ? (globalThis as typeof globalThis & {
  test: typeof nodeTest;
}).test : nodeTest;
export const fixtureTask: Task = {
  id: 'task',
  name: 'workout',
  emoji: '💪',
  group_id: 'group',
  kind: 'count',
  unit: 'reps',
  target: 10,
  section: 'body',
  weekdays: 127,
  added: '2026-01-01',
  removed: null,
  preset: 'workout',
  reminder: null,
  habit_cost: 0,
  habit_minutes: 0
};
export function fixture(tasks = [fixtureTask]): Detail {
  return {
    challenge: {
      id: 'challenge',
      start: '2026-01-01',
      end: '2026-02-01',
      days: 32,
      closed: null,
      sections: ['body', 'habits']
    },
    tasks,
    logs: [],
    periods: [{
      section: 'body',
      start: '2026-01-01',
      end: null
    }, {
      section: 'habits',
      start: '2026-01-01',
      end: null
    }],
    goals: [],
    wellness: [],
    milestones: [],
    relapses: [],
    workouts: [],
    urges: []
  };
}
export function signedData(token: string, id = 19, age = 0) {
  const fields = new URLSearchParams({
    user: JSON.stringify({
      id,
      language_code: 'hy'
    }),
    auth_date: String(Math.floor(Date.now() / 1000) - age)
  });
  fields.sort();
  const message = [...fields].map(pair => pair.join('=')).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  fields.set('hash', createHmac('sha256', secret).update(message).digest('hex'));
  return fields.toString();
}
export function sqliteBindings(seed?: (database: DatabaseSync) => void) {
  const database = new DatabaseSync(':memory:');
  database.exec(readFileSync('migrations/0001_init.sql', 'utf8'));
  seed?.(database);
  database.exec(readFileSync('migrations/0002_plan_and_activity.sql', 'utf8'));
  const prepared = (query: string, params: unknown[] = []): D1PreparedStatement => {
    const bindings = params as Parameters<ReturnType<DatabaseSync['prepare']>['run']>;
    return {
      bind: (...items: unknown[]) => prepared(query, items),
      all: async () => ({
        results: database.prepare(query).all(...bindings)
      }),
      first: async () => database.prepare(query).get(...bindings) ?? null,
      run: async () => ({
        meta: database.prepare(query).run(...bindings)
      })
    } as unknown as D1PreparedStatement;
  };
  const DB = {
    prepare: prepared,
    batch: async (statements: D1PreparedStatement[]) => {
      database.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        database.exec('COMMIT');
        return results;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    }
  } as D1Database;
  const env: Env = {
    DB,
    APP_URL: 'https://app.example/levelup/',
    BOT_TOKEN: 'offline-test-token',
    OWNER_ID: '19',
    BOT_USERNAME: 'ExampleBot',
    WEBHOOK_SECRET: 'offline-webhook'
  };
  return {
    database,
    env
  };
}
