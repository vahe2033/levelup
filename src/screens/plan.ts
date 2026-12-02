import { bodyGoals, budgetCategories, catalog, studyGroups } from '../../shared/catalog';
import { sections, type Language, type Section, type State, type Task } from '../../shared/core';
import type { BodyPlan } from '../../shared/activity';
import { label, t, translate, type Key } from '../../shared/i18n';
import { currencyPicker, customTask, languages, sectionEmoji, taskEditor, type TaskFields } from '../editors';
import { button, card, check, dateInput, el, field, form, heading, input, number, text, toggleField } from '../ui';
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
      income?: number;
      incomeNote?: string;
      monthday?: number;
      budgets?: {
        name: string;
        amount: number;
      }[];
      goal?: {
        label: string;
        target: number;
        deadline: string;
      };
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
export function areaName(lang: Language, section: Section) {
  return t(lang, section === 'other' ? 'personal' : section);
}
function chips<T extends string>(items: readonly {
  value: T;
  label: string;
  emoji: string;
}[], selected: T[], single = false) {
  const values = new Set(selected);
  const grid = el('div', 'chip-grid');
  const buttons = new Map<T, HTMLButtonElement>();
  function paint() {
    for (const [value, element] of buttons) element.setAttribute('aria-pressed', String(values.has(value)));
  }
  for (const item of items) {
    const chip = button(item.emoji + ' ' + item.label, () => {
      if (single) values.clear();
      if (values.has(item.value)) values.delete(item.value);else values.add(item.value);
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
export class PlanWizard {
  readonly draft: PlanInput;
  private position = 0;
  private submit?: () => void;
  private selections = new Map<Section, string[]>();
  private custom = new Map<Section, TaskFields>();
  private studyCategories: string[] = [];
  private defaultReminder = '';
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
  private makeSteps(): Step[] {
    const {
      draft
    } = this;
    const tr = (key: Key) => t(draft.lang, key);
    const steps: Step[] = [];
    const add = (id: string, title: string, node: HTMLElement | null, save: () => boolean | void = () => {}) => steps.push({
      id,
      title,
      node,
      save
    });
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
      const slider = input('range', draft.days, {
        min: '7',
        max: '365',
        step: '1'
      });
      slider.setAttribute('aria-label', tr('length'));
      function updateLength(value: number) {
        length.value = String(value);
        slider.value = String(value);
      }
      slider.oninput = () => updateLength(slider.valueAsNumber);
      length.oninput = () => {
        if (length.valueAsNumber >= 7 && length.valueAsNumber <= 365) slider.value = length.value;
      };
      add('length', tr('length'), el('div', 'stack', slider, field(tr('length'), length), el('div', 'chip-grid', ...[30, 90, 180, 365].map(amount => button(String(amount), () => updateLength(amount), 'chip')))), () => {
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
        draft.tasks = draft.tasks.filter(task => draft.sections.includes(task.section));
      });
    }
    const ordered: Section[] = ['habits', 'body', 'learn', 'mind', 'money', 'other'];
    for (const section of ordered.filter(area => draft.sections.includes(area))) {
      if (section === 'body') {
        const goal = chips([...Object.entries(bodyGoals).map(([value, translation]) => ({
          value,
          label: translate(draft.lang, translation),
          emoji: '🎯'
        })), {
          value: 'custom',
          label: tr('other'),
          emoji: '➕'
        }], draft.setup.body?.goal ? [Object.hasOwn(bodyGoals, draft.setup.body.goal) ? draft.setup.body.goal : 'custom'] : [], true);
        const customGoal = input('text', draft.setup.body?.goal && !Object.hasOwn(bodyGoals, draft.setup.body.goal) ? draft.setup.body.goal : '', {
          maxLength: 100
        });
        const description = field(tr('addCustom'), customGoal);
        function sync() {
          description.hidden = goal.read()[0] !== 'custom';
          customGoal.required = !description.hidden;
        }
        goal.grid.addEventListener('click', sync);
        sync();
        add('body-goal', tr('fitnessGoal'), el('div', 'stack', goal.grid, description), () => {
          const picked = goal.read()[0];
          draft.setup.body = {
            ...draft.setup.body,
            goal: picked === 'custom' ? customGoal.value : picked
          };
        });
      }
      if (section === 'money') this.moneySteps(add);
      if (section === 'learn') {
        const groups = chips([...studyGroups.map(([value, translation]) => ({
          value: String(value),
          label: translate(draft.lang, translation),
          emoji: '📚'
        })), {
          value: 'custom',
          label: tr('other'),
          emoji: '➕'
        }], this.studyCategories);
        add('study-groups', tr('learnQuestion'), groups.grid, () => {
          this.studyCategories = groups.read();
          const visible = new Set(studyGroups.filter(([key]) => this.studyCategories.includes(key)).flatMap(([,, first, last]) => catalog.learn.slice(first, last).map(item => String(item[0]))));
          if (this.studyCategories.includes('custom')) visible.add('custom');
          this.selections.set('learn', (this.selections.get('learn') ?? []).filter(key => visible.has(key)));
          draft.tasks = draft.tasks.filter(task => task.section !== 'learn' || visible.has(task.preset ?? 'custom'));
        });
      }
      const available = section === 'learn' ? studyGroups.filter(([key]) => this.studyCategories.includes(key)).flatMap(([,, first, last]) => catalog.learn.slice(first, last)) : [...catalog[section]];
      const selection = chips([...available.map(([value, emoji, translation]) => ({
        value: String(value),
        label: translate(draft.lang, translation),
        emoji
      })), {
        value: 'custom',
        label: tr('other'),
        emoji: '➕'
      }], this.selections.get(section) ?? (section === 'other' ? ['custom'] : []));
      add(section + '-catalog', tr(questions[section]), selection.grid, () => {
        this.selections.set(section, selection.read());
        draft.tasks = draft.tasks.filter(task => task.section !== section || selection.read().includes(task.preset ?? 'custom'));
      });
      for (const key of this.selections.get(section) ?? (section === 'other' ? ['custom'] : [])) {
        const preset = catalog[section].find(row => row[0] === key);
        const saved = draft.tasks.find(task => task.section === section && (task.preset ?? 'custom') === key);
        const task: TaskFields = saved ?? (preset ? {
          ...customTask(section),
          name: preset[0],
          preset: preset[0],
          emoji: preset[1],
          kind: preset[3],
          unit: preset[4],
          target: preset[5]
        } : this.custom.get(section) ?? customTask(section));
        const title = preset ? translate(draft.lang, preset[2]) : tr('addCustom');
        if (steps.length !== this.position) {
          add(section + '-' + key, title, null);
          continue;
        }
        const editor = taskEditor(draft.lang, task, draft.currency);
        add(section + '-' + key, title, editor.node, () => {
          const result = editor.read();
          if (!result.weekdays || !result.name) return false;
          draft.tasks = draft.tasks.filter(task => task.section !== section || (task.preset ?? 'custom') !== key);
          draft.tasks.push(result);
          if (!preset) this.custom.set(section, result);
        });
      }
      if (section === 'body') {
        const plan = draft.setup.body ?? {};
        const weight = optionalNumber(plan.startWeight, 1, 700),
          goal = optionalNumber(plan.goalWeight, 1, 700),
          height = optionalNumber(plan.height, 1, 300);
        const units = (['waist', 'chest', 'arms'] as const).map(key => ({
          value: key,
          label: tr(key),
          emoji: '📏'
        }));
        const metrics = chips(units, units.filter(item => plan.measurements?.includes(item.value)).map(item => item.value));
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
    }
    if (!this.editArea) {
      const reminder = input('time', this.defaultReminder);
      const morning = check(draft.setup.morning !== false),
        evening = check(draft.setup.evening !== false);
      const time = input('time', draft.setup.morningTime ?? '08:00', {
        required: true
      });
      add('reminders', tr('reminders'), el('div', 'stack', field(tr('defaultReminder'), reminder), toggleField(tr('morning'), morning), field(tr('morningTime'), time), toggleField(tr('evening'), evening)), () => {
        this.defaultReminder = reminder.value;
        draft.setup.morning = morning.checked;
        draft.setup.evening = evening.checked;
        draft.setup.morningTime = time.value;
      });
    }
    add('summary', this.editArea ? tr('myPlan') : t(draft.lang, 'summaryPlan', {
      n: draft.days
    }), el('div', 'stack', text(draft.start), ...draft.sections.map(section => card(heading(sectionEmoji[section] + ' ' + areaName(draft.lang, section)), ...draft.tasks.filter(task => task.section === section).map(task => text(task.emoji + ' ' + label(draft.lang, task.name)))))));
    return steps;
  }
  private moneySteps(add: (id: string, title: string, node: HTMLElement, save: () => void) => void) {
    const {
      draft
    } = this;
    const tr = (key: Key) => t(draft.lang, key);
    const wallet = draft.setup.money ??= {};
    const currency = currencyPicker(draft.lang, draft.currency);
    currency.disabled = !!this.initial.active;
    add('currency', tr('currency'), field(tr('currency'), currency), () => {
      draft.currency = currency.value;
    });
    const balance = optionalNumber(wallet.balance, -1e10);
    add('balance', tr('freshBalance'), field(tr('balance'), balance), () => {
      wallet.balance = balance.value ? balance.valueAsNumber : undefined;
    });
    const income = optionalNumber(wallet.income);
    const day = number(wallet.monthday ?? 5, 1, 31, '1');
    add('income', tr('initialIncome'), el('div', 'stack', field(tr('amount'), income), field(tr('monthday'), day)), () => {
      wallet.income = income.value ? income.valueAsNumber : undefined;
      wallet.monthday = day.valueAsNumber;
      wallet.incomeNote = tr('initialIncome');
    });
    const entries = budgetCategories.map(([key, translation]) => ({
      key,
      name: translate(draft.lang, translation)
    }));
    const selected = wallet.budgets ?? [];
    const category = chips<string>([...entries.map(({
      key,
      name
    }) => ({
      value: key,
      label: name,
      emoji: '💳'
    })), {
      value: 'custom',
      label: tr('other'),
      emoji: '➕'
    }], selected.map(row => entries.find(c => c.name === row.name)?.key ?? 'custom'));
    const custom = input('text', selected.find(row => !entries.some(c => c.name === row.name))?.name ?? '', {
      maxLength: 80
    });
    const fields = [...entries.map(({
      key,
      name
    }) => ({
      key,
      name
    })), {
      key: 'custom',
      name: tr('other')
    }].map(({
      key,
      name
    }) => {
      const amount = number(selected.find(row => row.name === (key === 'custom' ? custom.value : name))?.amount ?? '', .000001);
      const node = el('div', 'stack', ...(key === 'custom' ? [field(tr('name'), custom)] : []), field(name + ' · ' + tr('amount'), amount));
      return {
        key,
        name,
        amount,
        node
      };
    });
    function sync() {
      for (const entry of fields) {
        entry.node.hidden = !category.read().includes(entry.key);
        entry.amount.disabled = entry.node.hidden;
      }
      custom.required = category.read().includes('custom');
      custom.disabled = !custom.required;
    }
    category.grid.addEventListener('click', sync);
    sync();
    add('budgets', tr('budgetSetup'), el('div', 'stack', category.grid, ...fields.map(entry => entry.node)), () => {
      wallet.budgets = fields.filter(entry => !entry.node.hidden).map(entry => ({
        name: entry.key === 'custom' ? custom.value : entry.name,
        amount: entry.amount.valueAsNumber
      }));
    });
    const goal = input('text', wallet.goal?.label ?? '', {
      maxLength: 100
    });
    const target = optionalNumber(wallet.goal?.target, .000001);
    const deadline = input('date', wallet.goal?.deadline ?? '', {
      min: this.initial.today
    });
    function syncGoal() {
      const enabled = !!goal.value || !!target.value || !!deadline.value;
      goal.required = target.required = deadline.required = enabled;
    }
    for (const field of [goal, target, deadline]) field.oninput = syncGoal;
    syncGoal();
    add('goal', tr('initialGoal'), el('div', 'stack', field(tr('name'), goal), field(tr('target'), target), field(tr('deadline'), deadline)), () => {
      wallet.goal = goal.value ? {
        label: goal.value,
        target: target.valueAsNumber,
        deadline: deadline.value
      } : undefined;
    });
  }
  render() {
    const steps = this.makeSteps();
    const current = steps[this.position] ?? steps[steps.length - 1];
    const final = current.id === 'summary';
    const lang = this.draft.lang;
    const dots = el('div', 'wizard-dots');
    dots.setAttribute('aria-label', this.position + 1 + ' / ' + steps.length);
    for (let i = 0; i < steps.length; i++) dots.append(el('span', i <= this.position ? 'filled' : ''));
    let pane: HTMLFormElement;
    const advance = () => {
      if (current.save() === false) {
        this.hooks.invalid();
        return;
      }
      if (final) {
        this.hooks.finish({
          ...this.draft,
          tasks: this.draft.tasks.map(task => ({
            ...task,
            reminder: task.reminder || this.defaultReminder || null
          }))
        });
      } else {
        this.position++;
        this.hooks.render();
      }
    };
    pane = form(t(lang, final ? this.editArea ? 'save' : 'start' : 'next'), advance, ...(current.node ? [current.node] : []));
    this.submit = () => pane.requestSubmit();
    return el('div', 'stack wizard', dots, heading(current.title), card(pane));
  }
}
export function editableTask(task: Task): TaskFields {
  return {
    ...task,
    private: !!task.private
  };
}
