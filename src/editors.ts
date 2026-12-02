import { languageCodes, languageLevels } from '../shared/catalog';
import type { TaskSettings } from '../shared/activity';
import { currencies, sections, currencyScale, type Task, type Section, type Language, type Kind } from '../shared/core';
import { label, t } from '../shared/i18n';
import { locale } from './platform';
import { button, check, details, el, field, input, listEditor, number, select, toggleField } from './ui';
export const sectionEmoji: Record<Section, string> = {
  body: '💪',
  learn: '🧠',
  habits: '🚫',
  mind: '🧘',
  money: '💰',
  other: '➕'
};
export const languages = [['en', 'English'], ['ru', 'Русский'], ['hy', 'Հայերեն']] as const;
export function currencyPicker(lang: Language, value: string) {
  const display = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(locale(lang), {
    type: 'currency'
  }) : null;
  return select(currencies.map(code => [code, code + ' · ' + (code === 'AMD' ? '֏ · ' : '') + (display?.of(code) ?? code)]), value);
}
export function sectionChoice(lang: Language, enabled: Section[]) {
  const boxes = sections.map(s => [s, check(enabled.includes(s))] as const);
  return {
    nodes: boxes.map(([s, b]) => toggleField(sectionEmoji[s] + ' ' + t(lang, s), b)),
    read: () => boxes.filter(([, b]) => b.checked).map(([s]) => s),
    boxes
  };
}
export type TaskFields = Pick<Task, 'section' | 'name' | 'emoji' | 'kind' | 'unit' | 'target' | 'weekdays' | 'reminder' | 'preset' | 'habit_cost' | 'habit_minutes' | 'settings'> & {
  private?: boolean;
  milestone?: string;
};
export const customTask = (section: Section = 'other'): TaskFields => ({
  section,
  name: '',
  emoji: '✨',
  kind: 'count',
  unit: '',
  target: 1,
  weekdays: 127,
  reminder: null,
  preset: null,
  habit_cost: 0,
  habit_minutes: 0
});
export function taskEditor(lang: Language, task: TaskFields, currency: string) {
  const isLanguage = task.preset === 'languageTask';
  const needsName = isLanguage || ['instrument', 'school', 'course', 'exam'].includes(task.preset ?? '');
  const name = input('text', task.preset === task.name ? '' : task.name, {
    maxLength: 100,
    required: !task.preset || needsName
  });
  name.placeholder = task.preset ? label(lang, task.preset) : '';
  const nameField = field(t(lang, isLanguage ? 'targetLanguage' : 'name'), name);
  let languageList: HTMLElement | null = null;
  if (isLanguage) {
    const display = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(locale(lang), {
      type: 'language'
    }) : null;
    const current = languageCodes.find(code => display?.of(code) === name.value);
    name.placeholder = '';
    const grid = el('div', 'chip-grid');
    const buttons: HTMLButtonElement[] = [];
    function activate(active: HTMLButtonElement) {
      for (const chip of buttons) chip.setAttribute('aria-pressed', String(chip === active));
    }
    for (const code of languageCodes) {
      const title = display?.of(code) ?? code.toUpperCase();
      const chip = button(title, () => {
        name.value = title;
        activate(chip);
      }, 'chip');
      chip.setAttribute('aria-pressed', String(code === current));
      buttons.push(chip);
      grid.append(chip);
    }
    const custom = button('➕ ' + t(lang, 'other'), () => {
      name.value = '';
      activate(custom);
      name.focus();
    }, 'chip');
    buttons.push(custom);
    grid.append(custom);
    languageList = details(t(lang, 'targetLanguage'), grid);
  }
  const emoji = input('text', task.emoji, {
    maxLength: 24
  });
  const kinds = task.section === 'habits' ? ['yes', 'limit'] as const : ['time', 'count', 'yes', 'limit'] as const;
  const kind = select(kinds.map(k => [k, t(lang, task.section === 'habits' ? k === 'yes' ? 'quitCompletely' : 'reduce' : k)]), task.kind);
  const originalUnit = label(lang, task.unit);
  const unit = input('text', originalUnit || (task.section === 'habits' ? t(lang, 'min') : ''), {
    required: true,
    maxLength: 40
  });
  const timeUnit = select([['min', t(lang, 'min')], ['hours', t(lang, 'hours')]], task.unit === 'hours' ? 'hours' : 'min');
  const target = number(task.target, .000001);
  const reminder = input('time', task.reminder ?? '');
  const timeField = field(t(lang, 'unit'), timeUnit),
    unitField = field(t(lang, 'unit'), unit),
    targetField = field(t(lang, 'target'), target);
  function kindSync() {
    timeField.hidden = kind.value !== 'time';
    unitField.hidden = kind.value === 'time' || kind.value === 'yes';
    targetField.hidden = kind.value === 'yes';
    unit.disabled = unitField.hidden;
    target.disabled = targetField.hidden;
  }
  kind.onchange = kindSync;
  kindSync();
  const everyday = check(task.weekdays === 127);
  const weekday = new Intl.DateTimeFormat(locale(lang), {
    weekday: 'short',
    timeZone: 'UTC'
  });
  const days = Array.from({
    length: 7
  }, (_, i) => check(!!(task.weekdays & 1 << i)));
  const week = el('div', 'week', ...days.map((box, i) => el('label', '', box, weekday.format(new Date(Date.UTC(2024, 0, i + 1))))));
  week.hidden = everyday.checked;
  everyday.onchange = () => {
    week.hidden = everyday.checked;
  };
  const cost = number(task.habit_cost / currencyScale(currency));
  const minutes = number(task.habit_minutes, 0, 1440);
  const privacy = check(!!task.private);
  const settings = task.settings ?? {};
  const baseline = number(settings.baseline ?? 0, 0, 100000);
  const period = select([['day', t(lang, 'perDay')], ['week', t(lang, 'perWeek')]], settings.period ?? 'day');
  const costPerUnit = number(settings.costPerUnit ?? 0, 0, 1e7);
  const minutesPerUnit = number(settings.minutesPerUnit ?? 0, 0, 1440);
  const why = input('text', settings.why ?? '', {
    maxLength: 500
  });
  const options = languageLevels.map(level => [level, level] as const);
  const currentLevel = select(options, settings.currentLevel ?? 'A0');
  const targetLevel = select(options, settings.targetLevel ?? 'A2');
  const books = listEditor<string>({
    rows: (settings.books ?? '').split('\n').map(title => title.trim()).filter(Boolean),
    addLabel: t(lang, 'addBook'),
    removeLabel: t(lang, 'remove'),
    max: 40,
    row: value => {
      const title = input('text', value ?? '', { maxLength: 120, required: true });
      title.placeholder = t(lang, 'bookTitle');
      return { node: title, read: () => title.value.trim() || null };
    }
  });
  const exam = input('date', settings.examDate ?? '');
  const milestone = input('text', task.milestone ?? '', {
    maxLength: 160
  });
  const node = el('div', 'stack', languageList, nameField, el('div', 'grid', field(t(lang, 'emoji'), emoji), field(t(lang, 'kind'), kind)), timeField, unitField, targetField, field(t(lang, 'reminder'), reminder), details(t(lang, 'schedule'), toggleField(t(lang, 'every'), everyday), week), toggleField('🔒 ' + t(lang, 'privateTask'), privacy), ...(task.section === 'habits' ? [field(t(lang, 'baseline'), baseline), field(t(lang, 'usagePeriod'), period), field(t(lang, 'costPerUnit'), costPerUnit), field(t(lang, 'minutesPerUnit'), minutesPerUnit), field(t(lang, 'why'), why), ...(settings.baseline === undefined && task.habit_cost ? [field(t(lang, 'perDayCost'), cost), field(t(lang, 'perDayTime'), minutes)] : [])] : []), ...(isLanguage ? [field(t(lang, 'currentLevel'), currentLevel), field(t(lang, 'targetLevel'), targetLevel)] : []), ...(task.preset === 'reading' ? [el('div', 'stack', el('span', 'muted', '📚 ' + t(lang, 'books')), books.node)] : []), ...(task.preset === 'exam' ? [field(t(lang, 'examDate'), exam)] : []), ...(task.section === 'learn' ? [field(t(lang, 'milestone'), milestone)] : []));
  function readSettings(): TaskSettings {
    if (task.section === 'habits') return {
      baseline: baseline.valueAsNumber,
      period: period.value as 'day' | 'week',
      costPerUnit: costPerUnit.valueAsNumber,
      minutesPerUnit: minutesPerUnit.valueAsNumber,
      why: why.value
    };
    if (isLanguage) return {
      currentLevel: currentLevel.value,
      targetLevel: targetLevel.value
    };
    if (task.preset === 'reading') return {
      books: books.read().join('\n').slice(0, 2000)
    };
    if (task.preset === 'exam') return {
      examDate: exam.value
    };
    return {};
  }
  return {
    node,
    read: (): TaskFields => ({
      ...task,
      private: privacy.checked,
      settings: readSettings(),
      milestone: milestone.value,
      name: name.value.trim() || task.preset || '',
      emoji: emoji.value,
      kind: kind.value as Kind,
      unit: kind.value === 'time' ? timeUnit.value : kind.value === 'yes' ? '' : unit.value === originalUnit ? task.unit : unit.value,
      target: kind.value === 'yes' ? 1 : target.valueAsNumber,
      weekdays: everyday.checked ? 127 : days.reduce((mask, day, i) => mask | (day.checked ? 1 << i : 0), 0),
      reminder: reminder.value || null,
      habit_cost: baseline.valueAsNumber ? Math.round(baseline.valueAsNumber * costPerUnit.valueAsNumber / (period.value === 'week' ? 7 : 1) * currencyScale(currency)) / currencyScale(currency) : cost.valueAsNumber,
      habit_minutes: baseline.valueAsNumber ? baseline.valueAsNumber * minutesPerUnit.valueAsNumber / (period.value === 'week' ? 7 : 1) : minutes.valueAsNumber
    })
  };
}
