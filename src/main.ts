import { setMediaCapability } from './charts';
import { experience, levelFor } from '../shared/activity';
import { motivation } from '../shared/facts';
import { PlanWizard, areaName, type PlanInput } from './screens/plan';
import { taskDetail, workoutScreen } from './screens/activity';
import { currencyScale, scheduled, score, badgeDays, progress, type Language, type Section, type State, type Detail } from '../shared/core';
import { t, type Key } from '../shared/i18n';
import { api, ApiError, applyPlatform, autoLanguage, botLink, configured, deviceZone, haptic, locale, tg } from './platform';
import { button, card, details, dialog, el, field, form, heading, select, text, check, toggleField, input } from './ui';
import { currencyPicker, languages, sectionChoice, sectionEmoji } from './editors';
import { moneyPage } from './money';
import { progressPage, selectedDay, taskName, todayPage } from './track';
import type { Context } from './context';
import './style.css';
const root = document.querySelector<HTMLElement>('#app')!;
const toast = el('div', 'toast');
toast.setAttribute('role', 'status');
toast.hidden = true;
document.body.append(toast);
type Tab = 'today' | 'progress' | 'money' | 'profile';
let tab: Tab = 'today',
  lastTab: Tab = 'today',
  yesterday = false;
let state: State | null = null,
  history: Detail | null = null;
let lang = autoLanguage,
  busy = false,
  reset = false,
  toastTimer = 0,
  initialError = false,
  deleted = false;
let wizard: PlanWizard | null = null,
  planArea: Section | null = null,
  taskGroup: string | null = null,
  workouts = false;
const tr = (key: Key, vars?: Record<string, string | number>) => t(lang, key, vars);
function notify(message: string) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 3500);
}
function report(error: unknown) {
  notify(tr(error instanceof ApiError ? error.key : 'error'));
}
async function refresh() {
  state = await api<State>('state');
  setMediaCapability(state.capabilities?.media === true);
  if (!reset) lang = state.user.language;
}
function change(path: string, payload: unknown, after?: () => void) {
  if (busy) return;
  busy = true;
  root.setAttribute('aria-busy', 'true');
  const old = state?.active;
  const then = state?.today ?? '';
  const previous = old ? experience(old, then) : 0;
  void api(path, payload).then(refresh).then(() => {
    after?.();
    haptic();
    render(false);
    const active = state?.active;
    if (active && state && old?.challenge.id === active.challenge.id) {
      const next = experience(active, state.today),
        gained = next - previous;
      const taskId = payload && typeof payload === 'object' && 'id' in payload ? payload.id : null;
      const task = active.tasks.find(item => item.id === taskId);
      const line = task && path === 'log' ? motivation(lang, active, task, state.today).message : '';
      notify(gained > 0 ? '+' + tr('xp', {
        n: gained
      }) + (line ? ' · ' + line : '') : tr('saved'));
      const due = active.tasks.filter(item => scheduled(item, state!.today, active.periods));
      const previousToday = old?.logs.filter(log => log.day === state!.today) ?? [];
      const nowToday = active.logs.filter(log => log.day === state!.today);
      const complete = (logs: Detail['logs']) => due.length > 0 && due.every(item => score(item, logs.find(log => log.task_id === item.id)?.value) === 1);
      const early = levelFor(previous),
        later = levelFor(next);
      const streak = progress(active, state.today).current;
      if (gained > 0 && later.index > early.index) celebrate(tr('levelUp'), tr(later.current.key));else if (path === 'log' && complete(nowToday) && !complete(previousToday)) celebrate(tr('dayComplete'), '🎉');else if (gained > 0 && badgeDays.includes(streak) && old && progress(old, then).current < streak) celebrate(tr('badge', {
        n: streak
      }), '🔥');
    } else notify(tr('saved'));
  }).catch(report).finally(() => {
    busy = false;
    root.removeAttribute('aria-busy');
  });
}
function celebrate(title: string, message: string) {
  const sparks = el('div', 'confetti', ...Array.from({
    length: 12
  }, (_, i) => {
    const dot = el('span');
    dot.style.setProperty('--i', String(i));
    return dot;
  }));
  sparks.setAttribute('aria-hidden', 'true');
  dialog(title, tr('cancel'), sparks, el('strong', 'big', message));
}
function setup(area?: Section) {
  if (!state) return;
  lang = state.user.language;
  planArea = area ?? null;
  wizard = new PlanWizard(state, {
    render,
    language: value => {
      lang = value;
    },
    invalid: () => report(new ApiError('invalid')),
    finish: finishPlan
  }, area);
}
function finishPlan(draft: PlanInput) {
  if (planArea) {
    change('plan-add', {
      section: planArea,
      tasks: draft.tasks,
      body: draft.setup.body,
      money: draft.setup.money
    }, () => {
      planArea = null;
      wizard = null;
    });
    return;
  }
  change('challenge', {
    language: draft.lang,
    days: draft.days,
    start: draft.start,
    sections: draft.sections,
    currency: draft.currency,
    tasks: draft.tasks,
    setup: draft.setup,
    restart: reset
  }, () => {
    reset = false;
    wizard = null;
    tab = 'today';
    yesterday = false;
    lang = state!.user.language;
    window.scrollTo(0, 0);
  });
}
function startNew() {
  if (!state) return;
  if (state.active && state.today <= state.active.challenge.end && !confirm(tr('restartConfirm'))) return;
  setup();
  reset = true;
  history = null;
  render();
}
function context(): Context {
  const s = state!;
  const formatter = new Intl.NumberFormat(locale(lang), {
    style: 'currency',
    currency: s.user.currency
  });
  const numeric = new Intl.NumberFormat(locale(lang), {
    maximumFractionDigits: 2
  });
  const scale = currencyScale(s.user.currency);
  return {
    state: s,
    lang,
    tr,
    pretty: n => numeric.format(n),
    cash: n => s.user.currency === 'AMD' ? numeric.format(n / scale) + ' ֏' : formatter.format(n / scale),
    toMajor: n => n / scale,
    report,
    change,
    openPlan: () => {
      lastTab = tab;
      tab = 'profile';
      render();
    },
    openTask: group => {
      taskGroup = group;
      render();
    },
    openWorkout: () => {
      workouts = true;
      render();
    }
  };
}
function profile(ctx: Context) {
  const {
    user,
    active
  } = ctx.state;
  const today = ctx.state.today;
  const language = select(languages, user.language),
    currency = currencyPicker(lang, user.currency);
  const tz = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [user.timezone, deviceZone, 'UTC'];
  const zones = el('datalist');
  zones.id = 'timezones';
  for (const zone of new Set([user.timezone, deviceZone, 'UTC', ...tz])) {
    const option = el('option');
    option.value = zone;
    zones.append(option);
  }
  const timezone = input('text', user.timezone, {
    maxLength: 100,
    required: true
  });
  timezone.setAttribute('list', zones.id);
  const reminders = check(!!user.reminders),
    evening = check(!!user.evening);
  const morning = check(user.morning !== 0),
    morningTime = input('time', user.morning_time ?? '08:00', {
      required: true
    });
  const reveal = check(!!user.private_bot);
  const wrap = el('div', 'stack', card(form(tr('save'), () => change('profile', {
    language: language.value,
    currency: currency.value,
    timezone: timezone.value,
    reminders: reminders.checked,
    evening: evening.checked,
    morning: morning.checked,
    morning_time: morningTime.value,
    private_bot: reveal.checked
  }), field(tr('language'), language), field(tr('currency'), currency), field(tr('timezone'), timezone), zones, toggleField(tr('reminders'), reminders), toggleField(tr('evening'), evening), toggleField(tr('morning'), morning), field(tr('morningTime'), morningTime), toggleField(tr('revealPrivate'), reveal))));
  ;
  if (active && today <= active.challenge.end) {
    const choose = sectionChoice(lang, active.challenge.sections);
    wrap.append(card(heading(tr('sections')), form(tr('save'), () => change('sections', {
      sections: choose.read()
    }), ...choose.nodes)));
    wrap.append(card(heading(tr('myPlan')), ...active.challenge.sections.map(section => {
      const tasks = active.tasks.filter(task => task.section === section && !task.removed);
      return details(sectionEmoji[section] + ' ' + areaName(lang, section), ...tasks.map(task => button(taskName(lang, task), () => ctx.openTask(task.group_id), 'row')), button(tr('add') + ' · ' + tr('tasks'), () => {
        setup(section);
        render();
      }, 'quiet'));
    }), ...(['body', 'learn', 'habits', 'mind', 'money', 'other'] as Section[]).filter(section => !active.challenge.sections.includes(section)).map(section => button('➕ ' + areaName(lang, section), () => {
      setup(section);
      render();
    }, 'row'))));
  }
  const archived = ctx.state.history.filter(c => c.closed || today > c.end);
  if (archived.length) wrap.append(card(heading(tr('history')), ...archived.map(c => button(c.start + ' – ' + (c.closed ?? c.end), () => void api<Detail>('history/' + c.id).then(reportData => {
    history = reportData;
    render();
  }).catch(report), 'row'))));
  wrap.append(card(button(tr('restart'), startNew), button(tr('delete'), () => {
    if (busy || !confirm(tr('deleteConfirm'))) return;
    busy = true;
    void api('data', undefined, 'DELETE').then(() => {
      state = null;
      history = null;
      deleted = true;
      render();
    }).catch(report).finally(() => {
      busy = false;
    });
  }, 'danger')), card(heading(tr('about')), text(tr('medical'))));
  return wrap;
}
function back() {
  const modal = document.querySelector<HTMLDialogElement>('dialog[open]');
  if (modal) {
    if (typeof modal.close === 'function') modal.close();else modal.remove();
    return;
  }
  if (taskGroup) taskGroup = null;else if (history) history = null;else if (workouts) workouts = false;else if (wizard?.canBack) {
    wizard.back();
    return;
  } else if (planArea) {
    planArea = null;
    wizard = null;
  } else if (reset) {
    reset = false;
    wizard = null;
    lang = state!.user.language;
  } else if (tab !== 'today') {
    tab = tab === lastTab ? 'today' : lastTab;
    lastTab = 'today';
  } else if (yesterday) yesterday = false;
  render();
}
function render(top = true) {
  document.documentElement.lang = lang;
  if (top) window.scrollTo(0, 0);
  const title = el('h1', 'brand', 'Level Up');
  const frame = el('div', 'frame', title);
  root.replaceChildren(frame);
  const backButton = tg?.isVersionAtLeast('6.1') ? tg.BackButton : undefined;
  const onboardingVisible = !!state && (reset || !state.active || !!planArea);
  const nativeMain = tg?.isVersionAtLeast('6.1') ? tg.MainButton : undefined;
  nativeMain?.hide();
  if (history || taskGroup || workouts || onboardingVisible && wizard?.canBack || planArea || reset || tab !== 'today' || yesterday) backButton?.show();else backButton?.hide();
  if (!state) {
    if (!tg?.initData) {
      const link = el('a', 'primary action', tr('open'));
      link.href = botLink;
      frame.append(card(text(tr('telegram')), link));
    } else if (deleted) {
      frame.append(card(text(tr('deleted')), button(tr('start'), () => void boot(), 'primary')));
    } else if (!configured || initialError) {
      frame.append(card(text(tr('error')), button(tr('open'), () => void boot(), 'primary')));
    } else frame.append(card(text(tr('loading'))));
    return;
  }
  if (onboardingVisible) {
    if (!wizard) setup();
    const screen = wizard!.render();
    frame.append(screen);
    if (!backButton && (wizard!.canBack || reset || planArea)) frame.append(button(tr(wizard!.canBack ? 'back' : 'cancel'), back, 'quiet'));
    if (nativeMain) {
      const submit = screen.querySelector<HTMLButtonElement>('button[type=submit]');
      nativeMain.setText(submit?.textContent ?? tr('next'));
      if (submit) submit.hidden = true;
      nativeMain.show();
    }
    return;
  }
  const ctx = context(),
    active = state.active!;
  if (taskGroup || workouts) {
    frame.append(button('← ' + tr('back'), back, 'quiet'), taskGroup ? taskDetail(ctx, history ?? active, taskGroup, !!history) : workoutScreen(ctx, active));
    return;
  }
  if (history) {
    frame.append(button('← ' + tr('back'), back, 'quiet'), progressPage(ctx, history, true));
    return;
  }
  const enabled = active.challenge.sections.includes('money');
  if (tab === 'money' && !enabled) tab = 'today';
  const ended = state.today > active.challenge.end;
  if (tab === 'profile') frame.append(profile(ctx));else if (tab === 'money') frame.append(moneyPage(ctx));else if (ended) {
    frame.append(progressPage(ctx, active, true, startNew));
    if (tab === 'today' && selectedDay(state.today, true) === active.challenge.end && yesterday) frame.append(todayPage(ctx, active, active.challenge.end, showYesterday));else if (tab === 'today' && selectedDay(state.today, true) === active.challenge.end) frame.append(button(tr('yesterday'), () => showYesterday(true), 'quiet'));
  } else if (tab === 'progress') frame.append(progressPage(ctx, active));else frame.append(todayPage(ctx, active, selectedDay(state.today, yesterday), showYesterday));
  if (!state.capabilities?.media && tab === 'progress') frame.append(text(tr('mediaSoon')));
  const tabs: Tab[] = enabled ? ['today', 'progress', 'money', 'profile'] : ['today', 'progress', 'profile'];
  const icons = {
    today: '◉',
    progress: '▥',
    money: '◈',
    profile: '●'
  };
  frame.append(el('nav', 'tabs', ...tabs.map(key => {
    const b = button('', () => {
      lastTab = tab;
      tab = key;
      render();
    }, tab === key ? 'active' : '');
    b.append(el('span', 'tab-icon', icons[key]), el('span', '', tr(key)));
    if (tab === key) b.setAttribute('aria-current', 'page');
    return b;
  })));
}
function showYesterday(value: boolean) {
  yesterday = value;
  render();
}
async function boot() {
  initialError = false;
  deleted = false;
  render();
  if (!tg?.initData || !configured) return;
  try {
    await refresh();
    if (!state?.active) setup();
    render();
  } catch (error) {
    initialError = true;
    render();
    report(error);
  }
}
applyPlatform();
if (tg?.isVersionAtLeast('6.1')) {
  tg.BackButton?.onClick(back);
  tg.MainButton?.onClick(() => wizard?.action?.());
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !state || reset || busy) return;
  const knownDay = state.today;
  void refresh().then(() => {
    if (state?.today !== knownDay) {
      yesterday = false;
      render();
    }
  }).catch(report);
});
void boot();
