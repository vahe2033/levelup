import { monthlyTransactions } from '../shared/activity';
import type { Transaction } from '../shared/core';
import type { Context } from './context';
import { chartCard, series, shareButton, totals } from './charts';
import { button, card, dateInput, details, el, field, form, heading, input, number, select, text } from './ui';
export function moneyPage(ctx: Context) {
  const {
      state,
      tr,
      cash,
      toMajor,
      change,
      pretty,
      lang,
      report
    } = ctx,
    {
      budgets,
      recurring,
      transactions
    } = state.money;
  const month = state.today.slice(0, 7);
  const monthly = monthlyTransactions(transactions, state.today);
  const tally = (entries: Transaction[], kind: Transaction['kind']) => entries.filter(x => x.kind === kind).reduce((sum, x) => sum + x.amount, 0);
  const income = tally(monthly, 'income'),
    expenses = tally(monthly, 'expense');
  const balance = state.user.balance + tally(transactions, 'income') - tally(transactions, 'expense');
  const limit = budgets.reduce((sum, x) => sum + x.amount, 0);
  const output = el('div', 'stack');
  const current = number(toMajor(balance), -1e10, 1e10);
  output.append(card(el('div', 'split', heading(tr('balance')), shareButton(lang, {
    title: tr('balance'),
    lines: [cash(balance)]
  }, report)), el('strong', 'big', cash(balance)), text(tr('income') + ' ' + cash(income) + ' · ' + tr('expense') + ' ' + cash(expenses)), details(tr('edit'), form(tr('save'), () => change('balance', {
    amount: current.valueAsNumber
  }), field(tr('balance'), current)))));
  const categoryList = el('datalist');
  categoryList.id = 'budget-categories';
  for (const name of new Set([...budgets.map(x => x.name), ...transactions.filter(x => x.kind === 'expense').map(x => x.category)])) {
    const option = el('option');
    option.value = name;
    categoryList.append(option);
  }
  output.append(categoryList);
  function transactionForm(existing?: Transaction) {
    const kind = select([['expense', tr('expense')], ['income', tr('income')]], existing?.kind ?? 'expense');
    const amount = number(existing ? toMajor(existing.amount) : '', .000001, 1e10),
      day = dateInput(existing?.day ?? state.today, undefined, state.today);
    const category = input('text', existing?.category ?? '', {
      maxLength: 80,
      required: true
    });
    category.setAttribute('list', categoryList.id);
    const note = input('text', existing?.note ?? '', {
      maxLength: 300
    });
    const catField = field(tr('category'), category);
    const sync = () => {
      catField.hidden = kind.value !== 'expense';
      category.disabled = catField.hidden;
    };
    kind.onchange = sync;
    sync();
    return form(tr('save'), () => change('transaction', {
      id: existing?.id,
      kind: kind.value,
      amount: amount.valueAsNumber,
      day: day.value,
      category: category.value,
      note: note.value
    }), field(tr('kind'), kind), field(tr('amount'), amount), catField, field(tr('note'), note), field(tr('date'), day));
  }
  output.append(card(details(tr('add') + ' · ' + tr('expense') + ' / ' + tr('income'), transactionForm())));
  if (transactions.length) {
    output.append(card(heading(tr('income') + ' / ' + tr('expense')), ...transactions.map(row => details((row.kind === 'income' ? '+' : '−') + cash(row.amount) + ' · ' + (row.category || row.note || tr(row.kind)) + ' · ' + row.day, transactionForm(row), button(tr('remove'), () => {
      if (confirm(tr('remove') + '?')) change('transaction', {
        id: row.id,
        remove: true
      });
    }, 'danger')))));
  }
  const note = input('text', '', {
      required: true,
      maxLength: 120
    }),
    recurringAmount = number('', .000001, 1e10),
    monthday = number(5, 1, 31, '1');
  note.placeholder = tr('sourceName');
  output.append(card(heading('💵 ' + tr('incomeSources')), ...recurring.map(row => {
    const editNote = input('text', row.note, { required: true, maxLength: 120 }),
      editAmount = number(toMajor(row.amount), .000001, 1e10),
      editDay = number(row.monthday, 1, 31, '1');
    return el('div', 'group', el('div', 'split', el('strong', '', row.note), text(cash(row.amount) + ' · ' + tr('monthday') + ' ' + row.monthday)), details(tr('edit'), form(tr('save'), () => change('recurring', {
      id: row.id,
      note: editNote.value,
      amount: editAmount.valueAsNumber,
      monthday: editDay.valueAsNumber
    }), field(tr('name'), editNote), el('div', 'grid', field(tr('amount'), editAmount), field(tr('monthday'), editDay))), button(tr('remove'), () => {
      if (confirm(tr('remove') + '?')) change('recurring', {
        id: row.id,
        remove: true
      });
    }, 'danger')));
  }), details('➕ ' + tr('addIncome'), form(tr('save'), () => change('recurring', {
    note: note.value,
    amount: recurringAmount.valueAsNumber,
    monthday: monthday.valueAsNumber
  }), field(tr('name'), note), el('div', 'grid', field(tr('amount'), recurringAmount), field(tr('monthday'), monthday))))));
  const name = input('text', '', {
      required: true,
      maxLength: 80
    }),
    budgetAmount = number('', .000001, 1e10);
  output.append(card(heading(tr('budget') + ' · ' + month), ...budgets.map(row => {
    const spent = tally(monthly.filter(x => x.category === row.name), 'expense');
    const edit = number(toMajor(row.amount), .000001, 1e10);
    const rename = input('text', row.name, { required: true, maxLength: 80 });
    const bar = el('progress');
    bar.max = row.amount;
    bar.value = spent;
    const summary = tr('spent') + ' ' + cash(spent) + ' · ' + tr('remaining') + ' ' + cash(row.amount - spent);
    return el('div', 'group', el('div', 'split', el('strong', '', row.name + ' · ' + cash(row.amount)), shareButton(lang, {
      title: row.name,
      lines: [summary]
    }, report)), bar, text(summary), details(tr('edit'), form(tr('save'), () => change('budget', {
      id: row.id,
      name: rename.value,
      amount: edit.valueAsNumber
    }), field(tr('category'), rename), field(tr('amount'), edit)), button(tr('remove'), () => {
      if (confirm(tr('remove') + '?')) change('budget', {
        id: row.id,
        remove: true
      });
    }, 'danger')));
  }), details('➕ ' + tr('addCategory'), form(tr('save'), () => change('budget', {
    name: name.value,
    amount: budgetAmount.valueAsNumber
  }), field(tr('category'), name), field(tr('amount'), budgetAmount)))));
  const goalName = input('text', '', {
      required: true,
      maxLength: 100
    }),
    target = number('', .000001, 1e10),
    deadline = dateInput(state.today, state.today);
  const goals = state.active?.goals ?? [];
  output.append(card(heading(tr('goals')), ...goals.map(goal => {
    const saved = number(toMajor(goal.saved), 0, 1e10),
      bar = el('progress');
    const goalLabel = input('text', goal.label, { required: true, maxLength: 100 }),
      goalTarget = number(toMajor(goal.target), .000001, 1e10),
      goalDeadline = dateInput(goal.deadline);
    bar.max = goal.target;
    bar.value = goal.saved;
    const summary = cash(goal.saved) + ' / ' + cash(goal.target) + ' · ' + goal.deadline;
    return el('div', 'group', el('div', 'split', el('strong', '', goal.label), shareButton(lang, {
      title: goal.label,
      lines: [summary]
    }, report)), bar, text(summary), details(tr('edit'), form(tr('save'), () => change('goal', {
      id: goal.id,
      label: goalLabel.value,
      target: goalTarget.valueAsNumber,
      deadline: goalDeadline.value,
      saved: saved.valueAsNumber
    }), field(tr('name'), goalLabel), field(tr('saved'), saved), el('div', 'grid', field(tr('target'), goalTarget), field(tr('deadline'), goalDeadline))), button(tr('remove'), () => {
      if (confirm(tr('remove') + '?')) change('goal', {
        id: goal.id,
        remove: true
      });
    }, 'danger')));
  }), details('➕ ' + tr('addGoal'), form(tr('save'), () => change('goal', {
    label: goalName.value,
    target: target.valueAsNumber,
    deadline: deadline.value
  }), field(tr('goal'), goalName), field(tr('target'), target), field(tr('deadline'), deadline)))));
  for (const kind of ['income', 'expense'] as const) {
    const entries = totals(transactions.filter(x => x.kind === kind).map(x => ({
      day: x.day,
      value: toMajor(x.amount)
    })), true);
    if (entries.length) output.append(chartCard(lang, tr(kind) + ' · ' + tr('monthly'), series(entries), report));
  }
  const item = input('text', '', {
      required: true,
      maxLength: 100
    }),
    price = number('', .000001, 1e10),
    comparison = el('div', 'stack');
  output.append(card(heading(tr('advisor')), form(tr('compare'), () => {
    const p = price.valueAsNumber / toMajor(1),
      surplus = income - expenses;
    const verdict = p > balance || income > 0 && p / income > .5 ? 'worthNo' : income > 0 && p / income > .2 || limit > 0 && p / limit > .25 ? 'worthThink' : 'worthOk';
    const compared = budgets.find(x => x.name.toLowerCase() === item.value.trim().toLowerCase()) ?? budgets.reduce<typeof budgets[number] | undefined>((best, x) => !best || x.amount > best.amount ? x : best, undefined);
    const lines = [...(limit > 0 ? [tr('budgetRatio', {
      n: pretty(p / limit)
    })] : []), ...(income > 0 ? [tr('incomeRatio', {
      n: pretty(100 * p / income)
    })] : []), ...(surplus > 0 && goals.some(g => g.saved < g.target) ? [tr('delay', {
      n: pretty(p / surplus)
    })] : []), ...(compared ? [tr('categoryRatio', {
      n: pretty(p / compared.amount),
      name: compared.name
    })] : [])];
    comparison.replaceChildren(el('strong', '', item.value + ' · ' + tr(verdict)), ...lines.map(text), text(tr('rules')));
  }, field(tr('item'), item), field(tr('price'), price)), comparison));
  const a = number('', -1e10, 1e10),
    b = number('', -1e10, 1e10),
    op = select([['+', '+'], ['−', '−'], ['×', '×'], ['÷', '÷']], '+');
  const result = el('output', 'big');
  output.append(card(heading(tr('calculator')), form('=', () => {
    const x = a.valueAsNumber,
      y = b.valueAsNumber;
    const value = op.value === '+' ? x + y : op.value === '−' ? x - y : op.value === '×' ? x * y : x / y;
    result.value = Number.isFinite(value) ? pretty(value) : tr('invalid');
  }, el('div', 'calculator', a, op, b)), result));
  return output;
}
