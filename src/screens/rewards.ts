import { experience, levelFor, weeklyReport } from '../../shared/activity';
import { progress, type Detail } from '../../shared/core';
import type { Context } from '../context';
import { shareButton } from '../charts';
import { card, el, heading, text } from '../ui';
export function levelPanel(ctx: Context, data: Detail) {
  const {
    tr,
    state
  } = ctx;
  const level = levelFor(experience(data, state.today));
  const indicator = el('progress', 'xp-bar');
  indicator.value = level.percent;
  indicator.max = 100;
  indicator.setAttribute('aria-label', tr('xp', {
    n: level.xp
  }));
  return el('div', 'stack level', el('div', 'split', el('strong', '', '⚡ ' + tr(level.current.key)), text(tr('xp', {
    n: level.xp
  }) + (level.next ? ' / ' + level.next.xp : ''))), indicator);
}
export function weeklyPanel(ctx: Context, data: Detail, safeData: Detail) {
  const {
    tr,
    state,
    lang,
    report
  } = ctx;
  const weekly = weeklyReport(data, state.today);
  if (!weekly.hasData) return null;
  const safe = weeklyReport(safeData, state.today);
  const lines = (week: typeof weekly) => [week.start + ' – ' + week.end + ' · ' + week.percent + '%', tr('weeklyChange', {
    n: (week.change > 0 ? '+' : '') + week.change
  }), ...(week.bestDay ? [tr('bestDay', {
    date: week.bestDay
  })] : []), tr('completedCount', {
    n: week.completed
  }), '🔥 ' + tr('current') + ' · ' + week.streak];
  const title = tr('weeklyReport');
  return card(el('div', 'split', heading(title), safe.hasData ? shareButton(lang, {
    title,
    lines: lines(safe)
  }, report) : null), ...lines(weekly).map(text));
}
export function streakLine(ctx: Context, data: Detail) {
  const result = progress(data, ctx.state.today);
  return '🔥 ' + ctx.tr('current') + ' · ' + result.current + '  ·  ' + ctx.tr('best') + ' · ' + result.best;
}
