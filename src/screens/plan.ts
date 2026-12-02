import { bodyGoals, budgetCategories, catalog, studyGroups } from '../../shared/catalog';
import { sections, type Language, type Section, type State, type Task } from '../../shared/core';
import type { BodyPlan } from '../../shared/activity';
import { label, t, translate, type Key } from '../../shared/i18n';
import { currencyPicker, customTask, languages, sectionEmoji, taskEditor, type TaskFields } from '../editors';
import { button, card, check, dateInput, el, field, form, heading, iconButton, input, listEditor, number, text, toggleField } from '../ui';
export interface IncomeSource {
  note: string;
  amount: number;
  monthday: number;
}
export interface BudgetRow {
  name: string;
  amount: number;
}
export interface GoalRow {
  label: string;
  target: number;
  deadline: string;
}
export interface PlanInput {
  lang: Language;
  days: number;
  start: string;
  sections: Section[];
  currency: string;
  tasks: TaskFields[];
  setup: {
    body?: BodyPlan;
    money?: {
      balance?: number;
      incomes?: IncomeSource[];
      budgets?: BudgetRow[];
      goals?: GoalRow[];
    };
    evening?: boolean;
    morning?: boolean;
    morningTime?: string;
  };
}
type Step = {
  id: string;
  title: string;
  node: HTMLElement | null;
  save: () => boolean | void;
};
type PlanHooks = {
  render: (top?: boolean) => void;
  language: (language: Language) => void;
  invalid: () => void;
  finish: (draft: PlanInput) => void;
};
interface CustomItem {
  id: string;
  label: string;
}
interface ChipItem<T extends string> {
  value: T;
  label: string;
  emoji: string;
}
export function areaName(lang: Language, section: Section) {
  return t(lang, section === 'other' ? 'personal' : section);
}
function chips<T extends string>(items: readonly ChipItem<T>[], selected: T[], single = false) {
  const values = new Set(selected);
  const grid = el('div', 'chip-grid');
  const buttons = new Map<T, HTMLButtonElement>();
  function paint() {
    for (const [value, element] of buttons) element.setAttribute('aria-pressed', String(values.has(value)));
  }
  for (const item of items) {
    const chip = button(item.emoji + ' ' + item.label, () => {
      if (single) values.clear();
      if (values.has(item.value)) values.delete(item.value);
      else values.add(item.value);
      paint();
    }, 'chip');
    buttons.set(item.value, chip);
    grid.append(chip);
  }
  paint();
  return {
    grid,
    read: () => [...values]
  };
}
let customSequence = 0;
const customId = () => 'custom:' + Date.now().toString(36) + (customSequence++).toString(36);
const isCustom = (key: string) => key.startsWith('custom:');
/** Multi-select chips where "Other" adds any number of the user's own items, each renamable and removable. */
function pickList(lang: Language, items: readonly ChipItem<string>[], selected: string[], initial: CustomItem[]) {
  const tr = (key: Key) => t(lang, key);
  const values = new Set(selected);
  const customs = initial.map(item => ({ ...item }));
  const buttons = new Map<string, HTMLButtonElement>();
  const grid = el('div', 'chip-grid');
  function paint() {
    for (const [value, element] of buttons) element.setAttribute('aria-pressed', String(values.has(value)));
  }
  function toggle(value: string) {
    if (values.has(value)) values.delete(value);
    else values.add(value);
    paint();
  }
  for (const item of items) {
    const chip = button(item.emoji + ' ' + item.label, () => toggle(item.value), 'chip');
    buttons.set(item.value, chip);
    grid.append(chip);
  }
  const customZone = el('div', 'list-editor');
  customZone.style.gridColumn = '1 / -1';
  function renderCustom(item: CustomItem) {
    const chip = button('✨ ' + item.label, () => toggle(item.id), 'chip');
    buttons.set(item.id, chip);
    const remove = iconButton('✕', tr('remove'), () => {
      customs.splice(customs.indexOf(item), 1);
      values.delete(item.id);
      buttons.delete(item.id);
      wrap.remove();
    }, 'danger');
    const rename = iconButton('✏️', tr('rename'), () => {
      const name = input('text', item.label, { maxLength: 100 });
      const confirmRename = () => {
        const value = name.value.trim();
        if (value) {
          item.label = value;
          chip.textContent = '✨ ' + value;
        }
        wrap.replaceChildren(chip, rename, remove);
      };
      name.onkeydown = event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          confirmRename();
        }
      };
      wrap.replaceChildren(name, iconButton('✓', tr('save'), confirmRename), remove);
      name.focus();
    });
    const wrap = el('div', 'custom-chip', chip, rename, remove);
    customZone.append(wrap);
    paint();
  }
  for (const item of customs) renderCustom(item);
  const entry = input('text', '', { maxLength: 100 });
  entry.placeholder = tr('otherName');
  const addCustom = () => {
    const value = entry.value.trim();
    if (!value) {
      entry.focus();
      return;
    }
    const item = { id: customId(), label: value };
    customs.push(item);
    values.add(item.id);
    renderCustom(item);
    entry.value = '';
    entry.focus();
  };
  entry.onkeydown = event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addCustom();
    }
  };
  const addRow = el('div', 'chip-add', entry, button('➕ ' + tr('add'), addCustom, 'primary'));
  addRow.hidden = customs.length > 0 || items.length > 0;
  const other = button('➕ ' + tr('other'), () => {
    addRow.hidden = false;
    entry.focus();
  }, 'chip');
  grid.append(other, customZone, addRow);
  paint();
  return {
    node: el('div', 'stack', grid, text(tr('customHint'))),
    read: () => [...values].filter(value => buttons.has(value)),
    customs: () => customs.map(item => ({ ...item }))
  };
}
/** Mirrors the worker's task validation so problems surface on the device, next to the task. */
export function taskProblem(task: TaskFields) {
  const kinds = task.section === 'habits' ? ['yes', 'limit'] : ['time', 'count', 'yes', 'limit'];
  if (!task.name.trim() || task.name.length > 100) return true;
  if (!kinds.includes(task.kind)) return true;
  if (task.kind === 'time' && task.unit !== 'min' && task.unit !== 'hours') return true;
  if ((task.kind === 'count' || task.kind === 'limit') && !task.unit.trim()) return true;
  if (task.kind !== 'yes' && !(task.target > 0)) return true;
  if (!task.weekdays) return true;
  return !!task.reminder && !/^([01]\d|2[0-3]):[0-5]\d$/.test(task.reminder);
}
function optionalNumber(value: number | undefined, min = 0, max = 1e10) {
  const control = number(value ?? '', min, max);
  control.required = false;
  return control;
}
const questions: Record<Section, Key> = {
  habits: 'quitHabits',
  body: 'activities',
  learn: 'learnQuestion',
  mind: 'mindQuestion',
  money: 'tasks',
  other: 'personal'
};
const ordered: Section[] = ['habits', 'body', 'learn', 'mind', 'money', 'other'];
export class PlanWizard {
  readonly draft: PlanInput;
  private position = 0;
  private submit?: () => void;
  private selections = new Map<Section, string[]>();
  private customItems = new Map<Section, CustomItem[]>();
  private tasks = new Map<string, TaskFields>();
  private studyCategories: string[] = [];
  private defaultReminder = '';
  private returnToSummary = false;
  private readonly initial: State;
  private readonly hooks: PlanHooks;
  constructor(state: State, hooks: PlanHooks, private readonly editArea?: Section) {
    this.initial = state;
    this.hooks = hooks;
    this.draft = {
      lang: state.user.language,
      days: 180,
      start: state.today,
      sections: editArea ? [editArea] : [],
      currency: state.user.currency,
      tasks: [],
      setup: {
        body: editArea === 'body' ? state.active?.challenge.body_plan : undefined,
        evening: !!state.user.evening,
        morning: state.user.morning !== 0,
        morningTime: state.user.morning_time ?? '08:00'
      }
    };
  }
  get canBack() {
    return this.position > 0;
  }
  back() {
    if (this.canBack) this.position--;
    this.hooks.render();
  }
  get action() {
    return this.submit;
  }
  /** Rebuilds the draft task list from the current selections so removed or renamed items never leak through. */
  private syncTasks() {
    const result: TaskFields[] = [];
    for (const section of ordered.filter(area => this.draft.sections.includes(area))) {
      const customs = this.customItems.get(section) ?? [];
      for (const key of this.selections.get(section) ?? []) {
        const task = this.tasks.get(section + '|' + key);
        if (!task) continue;
        const custom = customs.find(item => item.id === key);
        result.push(custom ? { ...task, name: custom.label } : task);
      }
    }
    this.draft.tasks = result;
  }
  private makeSteps(): Step[] {
    const { draft } = this;
    const tr = (key: Key) => t(draft.lang, key);
    const steps: Step[] = [];
    const add = (id: string, title: string, node: HTMLElement | null, save: () => boolean | void = () => {}) =>
      steps.push({ id, title, node, save });
    if (!this.editArea) {
      const language = chips(languages.map(([value, name]) => ({
        value,
        label: name,
        emoji: value === 'en' ? '🇬🇧' : value === 'ru' ? '🇷🇺' : '🇦🇲'
      })), [draft.lang], true);
      add('language', tr('language'), language.grid, () => {
        const picked = language.read()[0];
        if (picked) {
          draft.lang = picked;
          this.hooks.language(picked);
        }
      });
      add('intro', tr('intro'), card(el('div', 'wizard-emoji', '⚡'), text(tr('introBody'))));
      const length = number(draft.days, 7, 365, '1');
      const slider = input('range', draft.days, { min: '7', max: '365', step: '1' });
      slider.setAttribute('aria-label', tr('length'));
      function updateLength(value: number) {
        length.value = String(value);
        slider.value = String(value);
      }
      slider.oninput = () => updateLength(slider.valueAsNumber);
      length.oninput = () => {
        if (length.valueAsNumber >= 7 && length.valueAsNumber <= 365) slider.value = length.value;
      };
      const presets = el('div', 'chip-grid', ...[30, 90, 180, 365].map(amount => button(String(amount), () => updateLength(amount), 'chip')));
      add('length', tr('length'), el('div', 'stack', slider, field(tr('length'), length), presets), () => {
        draft.days = length.valueAsNumber;
      });
      const start = dateInput(draft.start, '1970-01-01', '2099-12-31');
      add('date', tr('startDate'), field(tr('startDate'), start), () => {
        draft.start = start.value;
      });
      const areas = chips(sections.map(value => ({
        value,
        label: areaName(draft.lang, value),
        emoji: sectionEmoji[value]
      })), draft.sections);
      add('areas', tr('changeAreas'), areas.grid, () => {
        draft.sections = areas.read();
        if (!draft.sections.length) return false;
        this.syncTasks();
      });
    }
    for (const section of ordered.filter(area => draft.sections.includes(area))) {
      if (section === 'body') this.bodyGoalStep(add);
      if (section === 'money') this.moneySteps(add);
      if (section === 'learn') {
        const groups = chips([...studyGroups.map(([value, translation]) => ({
          value: String(value),
          label: translate(draft.lang, translation),
          emoji: '📚'
        })), { value: 'custom', label: tr('other'), emoji: '➕' }], this.studyCategories);
        add('study-groups', tr('learnQuestion'), groups.grid, () => {
          this.studyCategories = groups.read();
          if (!this.studyCategories.length) return false;
          const visible = new Set(this.learnItems().map(item => String(item[0])));
          this.selections.set('learn', (this.selections.get('learn') ?? []).filter(key => visible.has(key) || isCustom(key)));
          this.syncTasks();
        });
      }
      const available = section === 'learn' ? this.learnItems() : [...catalog[section]];
      const selection = pickList(draft.lang, available.map(([value, emoji, translation]) => ({
        value: String(value),
        label: translate(draft.lang, translation),
        emoji
      })), this.selections.get(section) ?? [], this.customItems.get(section) ?? []);
      add(section + '-catalog', tr(questions[section]), selection.node, () => {
        const picked = selection.read();
        if (!picked.length && section !== 'money') return false;
        this.selections.set(section, picked);
        this.customItems.set(section, selection.customs());
        this.syncTasks();
      });
      const customs = this.customItems.get(section) ?? [];
      for (const key of this.selections.get(section) ?? []) {
        const preset = catalog[section].find(row => row[0] === key);
        const custom = customs.find(item => item.id === key);
        if (!preset && !custom) continue;
        const title = preset ? preset[1] + ' ' + translate(draft.lang, preset[2]) : '✨ ' + custom!.label;
        if (steps.length !== this.position) {
          add(section + '-' + key, title, null);
          continue;
        }
        const saved = this.tasks.get(section + '|' + key);
        const task: TaskFields = saved
          ? { ...saved, name: custom ? custom.label : saved.name }
          : preset
            ? { ...customTask(section), name: preset[0], preset: preset[0], emoji: preset[1], kind: preset[3], unit: preset[4], target: preset[5] }
            : { ...customTask(section), name: custom!.label };
        const editor = taskEditor(draft.lang, task, draft.currency);
        add(section + '-' + key, title, editor.node, () => {
          const result = editor.read();
          if (!result.weekdays || !result.name) return false;
          if (custom) custom.label = result.name;
          this.tasks.set(section + '|' + key, result);
          this.syncTasks();
        });
      }
      if (section === 'body') this.metricsStep(add);
    }
    if (!this.editArea) {
      const reminder = input('time', this.defaultReminder);
      const morning = check(draft.setup.morning !== false),
        evening = check(draft.setup.evening !== false);
      const time = input('time', draft.setup.morningTime ?? '08:00', { required: true });
      add('reminders', tr('reminders'), el('div', 'stack', field(tr('defaultReminder'), reminder), toggleField(tr('morning'), morning), field(tr('morningTime'), time), toggleField(tr('evening'), evening)), () => {
        this.defaultReminder = reminder.value;
        draft.setup.morning = morning.checked;
        draft.setup.evening = evening.checked;
        draft.setup.morningTime = time.value;
      });
    }
    add('summary', this.editArea ? tr('myPlan') : t(draft.lang, 'summaryPlan', { n: draft.days }), this.summary());
    return steps;
  }
  /** Selected items that still lack a valid task, with the wizard step that fixes each one. */
  private problems() {
    const result: { section: Section; key: string; title: string }[] = [];
    for (const section of ordered.filter(area => this.draft.sections.includes(area))) {
      for (const key of this.selections.get(section) ?? []) {
        const task = this.tasks.get(section + '|' + key);
        if (task && !taskProblem(task)) continue;
        const preset = catalog[section].find(row => row[0] === key);
        const custom = this.customItems.get(section)?.find(item => item.id === key);
        if (!preset && !custom) continue;
        result.push({ section, key, title: preset ? preset[1] + ' ' + translate(this.draft.lang, preset[2]) : '✨ ' + custom!.label });
      }
    }
    return result;
  }
  private jump(stepId: string) {
    const index = this.makeSteps().findIndex(step => step.id === stepId);
    if (index < 0) return;
    this.position = index;
    this.returnToSummary = !stepId.endsWith('-catalog') && stepId !== 'areas' && stepId !== 'study-groups';
    this.hooks.render();
  }
  private learnItems() {
    return studyGroups
      .filter(([key]) => this.studyCategories.includes(key))
      .flatMap(([, , first, last]) => catalog.learn.slice(first, last));
  }
  private summary() {
    const { draft } = this;
    const tr = (key: Key) => t(draft.lang, key);
    const money = draft.setup.money;
    const problems = this.problems();
    const item = (line: string, stepId: string, broken = false) =>
      button((broken ? '⚠️ ' : '') + line + (broken ? ' — ' + tr('fixThis') : ''), () => this.jump(stepId), 'row' + (broken ? ' problem' : ''));
    const general = this.editArea ? [] : [item('📅 ' + draft.start + ' · ' + draft.days, 'length')];
    return el('div', 'stack', text(tr('tapToEdit')), ...general, ...draft.sections.map(section => {
      const lines: HTMLElement[] = [];
      for (const key of this.selections.get(section) ?? []) {
        const task = this.tasks.get(section + '|' + key);
        const problem = problems.find(entry => entry.section === section && entry.key === key);
        if (problem) lines.push(item(problem.title, section + '-' + key, true));
        else if (task) lines.push(item(task.emoji + ' ' + label(draft.lang, task.name), section + '-' + key));
      }
      if (section === 'body' && draft.setup.body?.goal) lines.unshift(item('🎯 ' + (Object.hasOwn(bodyGoals, draft.setup.body.goal) ? translate(draft.lang, bodyGoals[draft.setup.body.goal as keyof typeof bodyGoals]) : draft.setup.body.goal), 'body-goal'));
      if (section === 'money' && money) {
        for (const source of money.incomes ?? []) lines.push(item('💵 ' + source.note + ' · ' + source.amount, 'income'));
        for (const budget of money.budgets ?? []) lines.push(item('💳 ' + budget.name + ' · ' + budget.amount, 'budgets'));
        for (const goal of money.goals ?? []) lines.push(item('🎯 ' + goal.label + ' · ' + goal.target, 'goal'));
      }
      lines.push(button('➕ ' + tr('add'), () => this.jump(section + '-catalog'), 'quiet'));
      return card(heading(sectionEmoji[section] + ' ' + areaName(draft.lang, section)), ...lines);
    }));
  }
  private bodyGoalStep(add: (id: string, title: string, node: HTMLElement, save: () => boolean | void) => void) {
    const { draft } = this;
    const tr = (key: Key) => t(draft.lang, key);
    const current = draft.setup.body?.goal;
    const known = !!current && Object.hasOwn(bodyGoals, current);
    const goal = chips([...Object.entries(bodyGoals).map(([value, translation]) => ({
      value,
      label: translate(draft.lang, translation),
      emoji: '🎯'
    })), { value: 'custom', label: tr('other'), emoji: '➕' }], current ? [known ? current : 'custom'] : [], true);
    const customGoal = input('text', current && !known ? current : '', { maxLength: 100 });
    customGoal.placeholder = tr('otherName');
    const description = field(tr('addCustom'), customGoal);
    function sync() {
      description.hidden = goal.read()[0] !== 'custom';
      customGoal.required = !description.hidden;
    }
    goal.grid.addEventListener('click', sync);
    sync();
    add('body-goal', tr('fitnessGoal'), el('div', 'stack', goal.grid, description), () => {
      const picked = goal.read()[0];
      draft.setup.body = { ...draft.setup.body, goal: picked === 'custom' ? customGoal.value.trim() : picked };
    });
  }
  private metricsStep(add: (id: string, title: string, node: HTMLElement, save: () => boolean | void) => void) {
    const { draft } = this;
    const tr = (key: Key) => t(draft.lang, key);
    const plan = draft.setup.body ?? {};
    const weight = optionalNumber(plan.startWeight, 1, 700),
      goal = optionalNumber(plan.goalWeight, 1, 700),
      height = optionalNumber(plan.height, 1, 300);
    const units = (['waist', 'chest', 'arms'] as const).map(key => ({ value: key as string, label: tr(key), emoji: '📏' }));
    const knownMetric = (name: string) => units.some(item => item.value === name);
    const ownMetrics = (plan.measurements ?? []).filter(name => !knownMetric(name)).map((name, index) => ({ id: 'custom:m' + index, label: name }));
    const picked = pickList(draft.lang, units, [...(plan.measurements ?? []).filter(knownMetric), ...ownMetrics.map(item => item.id)], ownMetrics);
    const metrics = {
      grid: picked.node,
      read: () => {
        const labels = new Map(picked.customs().map(item => [item.id, item.label]));
        return picked.read().map(value => labels.get(value) ?? value);
      }
    };
    add('metrics', tr('measurement') + ' · ' + tr('optional'), el('div', 'stack', field(tr('startWeight'), weight), field(tr('goalWeight'), goal), field(tr('height'), height), metrics.grid), () => {
      draft.setup.body = {
        ...plan,
        startWeight: weight.value ? weight.valueAsNumber : undefined,
        goalWeight: goal.value ? goal.valueAsNumber : undefined,
        height: height.value ? height.valueAsNumber : undefined,
        measurements: metrics.read()
      };
    });
  }
  private moneySteps(add: (id: string, title: string, node: HTMLElement, save: () => boolean | void) => void) {
    const { draft } = this;
    const tr = (key: Key) => t(draft.lang, key);
    const wallet = (draft.setup.money ??= {});
    const currency = currencyPicker(draft.lang, draft.currency);
    currency.disabled = !!this.editArea;
    add('currency', tr('currency'), field(tr('currency'), currency), () => {
      draft.currency = currency.value;
    });
    const balance = optionalNumber(wallet.balance, -1e10);
    add('balance', tr('freshBalance'), field(tr('balance'), balance), () => {
      wallet.balance = balance.value ? balance.valueAsNumber : undefined;
    });
    const incomes = listEditor<IncomeSource>({
      rows: wallet.incomes ?? [{ note: '', amount: NaN, monthday: 5 }],
      addLabel: tr('addIncome'),
      removeLabel: tr('remove'),
      max: 50,
      row: value => {
        const note = input('text', value?.note ?? '', { maxLength: 120 });
        note.placeholder = tr('sourceName');
        const amount = number(value && Number.isFinite(value.amount) ? value.amount : '', 0.000001);
        const day = number(value?.monthday ?? 5, 1, 31, '1');
        return {
          node: el('div', 'stack', field(tr('name'), note), el('div', 'grid', field(tr('amount'), amount), field(tr('monthday'), day))),
          read: () => ({ note: note.value.trim() || tr('income'), amount: amount.valueAsNumber, monthday: day.valueAsNumber })
        };
      }
    });
    add('income', tr('incomeSetup'), el('div', 'stack', text(tr('incomeHint')), incomes.node), () => {
      wallet.incomes = incomes.read();
    });
    const presetNames = budgetCategories.map(([, translation]) => translate(draft.lang, translation));
    const budgets = listEditor<BudgetRow>({
      rows: wallet.budgets ?? [],
      addLabel: tr('addCategory'),
      removeLabel: tr('remove'),
      max: 50,
      row: value => {
        const name = input('text', value?.name ?? '', { maxLength: 80, required: true });
        name.placeholder = tr('otherName');
        const amount = number(value?.amount ?? '', 0.000001);
        return {
          node: el('div', 'grid', field(tr('category'), name), field(tr('amount'), amount)),
          read: () => ({ name: name.value.trim(), amount: amount.valueAsNumber })
        };
      }
    });
    const quick = el('div', 'chip-grid', ...budgetCategories.map(([, translation], index) => button('💳 ' + presetNames[index], () => {
      budgets.add({ name: presetNames[index], amount: NaN });
    }, 'chip')));
    add('budgets', tr('budgetSetup'), el('div', 'stack', quick, budgets.node), () => {
      const rows = budgets.read();
      const names = rows.map(row => row.name.toLowerCase());
      if (new Set(names).size !== names.length) return false;
      wallet.budgets = rows;
    });
    const goals = listEditor<GoalRow>({
      rows: wallet.goals ?? [],
      addLabel: tr('addGoal'),
      removeLabel: tr('remove'),
      max: 30,
      row: value => {
        const name = input('text', value?.label ?? '', { maxLength: 100, required: true });
        const target = number(value?.target ?? '', 0.000001);
        const deadline = dateInput(value?.deadline ?? '', this.initial.today);
        return {
          node: el('div', 'stack', field(tr('name'), name), el('div', 'grid', field(tr('target'), target), field(tr('deadline'), deadline))),
          read: () => ({ label: name.value.trim(), target: target.valueAsNumber, deadline: deadline.value })
        };
      }
    });
    add('goal', tr('goalsSetup'), el('div', 'stack', text(tr('optional')), goals.node), () => {
      wallet.goals = goals.read();
    });
  }
  render() {
    const steps = this.makeSteps();
    if (this.position >= steps.length) this.position = steps.length - 1;
    const current = steps[this.position];
    const final = current.id === 'summary';
    const lang = this.draft.lang;
    const dots = el('div', 'wizard-dots');
    dots.setAttribute('aria-label', this.position + 1 + ' / ' + steps.length);
    for (let i = 0; i < steps.length; i++) dots.append(el('span', i <= this.position ? 'filled' : ''));
    const advance = () => {
      if (current.save() === false) {
        this.hooks.invalid();
        return;
      }
      if (final) {
        this.syncTasks();
        if (this.problems().length) {
          this.hooks.invalid();
          this.hooks.render();
          return;
        }
        this.hooks.finish({
          ...this.draft,
          tasks: this.draft.tasks.map(task => ({ ...task, reminder: task.reminder || this.defaultReminder || null }))
        });
      } else if (this.returnToSummary) {
        this.returnToSummary = false;
        this.position = this.makeSteps().length - 1;
        this.hooks.render();
      } else {
        this.position++;
        this.hooks.render();
      }
    };
    const pane = form(t(lang, final ? (this.editArea ? 'save' : 'start') : 'next'), advance, ...(current.node ? [current.node] : []));
    this.submit = () => pane.requestSubmit();
    return el('div', 'stack wizard', dots, heading(current.title), card(pane));
  }
}
export function editableTask(task: Task): TaskFields {
  return { ...task, private: !!task.private };
}
