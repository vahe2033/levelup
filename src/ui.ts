export function el<K extends keyof HTMLElementTagNameMap>(tag: K, classes = '', ...children: (Node | string | null | undefined)[]) {
  const node = document.createElement(tag);
  node.className = classes;
  for (const child of children) if (child !== null && child !== undefined) node.append(child);
  return node;
}
export const card = (...content: (Node | string | null | undefined)[]) => el('section', 'card', ...content);
export const heading = (text: string) => el('h2', '', text);
export const text = (value: string) => el('p', 'muted', value);
export function button(label: string, action: () => void, classes = '') {
  const b = el('button', classes, label);
  b.type = 'button';
  b.onclick = action;
  return b;
}
export function field(label: string, input: HTMLElement) {
  return el('label', 'field', el('span', '', label), input);
}
export function input(type: string, value: string | number = '', opts: Partial<HTMLInputElement> = {}) {
  const node = el('input');
  node.type = type;
  node.value = String(value);
  Object.assign(node, opts);
  return node;
}
export function select(options: readonly (readonly [string, string])[], value: string) {
  const node = el('select');
  for (const [key, name] of options) {
    const option = el('option', '', name);
    option.value = key;
    node.append(option);
  }
  node.value = value;
  return node;
}
export function check(value: boolean) {
  return input('checkbox', '', {
    checked: value
  });
}
export function number(value: number | string = '', min = 0, max = 1e9, step = 'any') {
  return input('number', value, {
    min: String(min),
    max: String(max),
    step,
    required: true,
    inputMode: 'decimal'
  });
}
export function form(label: string, run: () => void, ...nodes: HTMLElement[]) {
  const submit = el('button', 'primary', label);
  submit.type = 'submit';
  const f = el('form', 'stack', ...nodes, submit);
  let scrolled = false;
  f.addEventListener('invalid', event => {
    const control = event.target as HTMLInputElement;
    let parent = control.parentElement;
    while (parent && parent !== f) {
      if (parent.tagName === 'DETAILS') (parent as HTMLDetailsElement).open = true;
      parent = parent.parentElement;
    }
    control.classList.add('invalid');
    const holder = control.closest('.field') ?? control.parentElement;
    if (holder && !holder.querySelector(':scope > .field-error')) holder.append(el('small', 'field-error', control.validationMessage));
    if (!scrolled) {
      scrolled = true;
      control.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setTimeout(() => (scrolled = false), 300);
    }
  }, true);
  const clear = (event: Event) => {
    const control = event.target as HTMLInputElement;
    if (!control.classList?.contains('invalid') || !control.checkValidity?.()) return;
    control.classList.remove('invalid');
    (control.closest('.field') ?? control.parentElement)?.querySelector(':scope > .field-error')?.remove();
  };
  f.addEventListener('input', clear, true);
  f.addEventListener('change', clear, true);
  f.onsubmit = event => {
    event.preventDefault();
    run();
  };
  return f;
}
export function toggleField(label: string, box: HTMLInputElement) {
  return el('label', 'toggle', el('span', '', label), box);
}
export function details(label: string, ...content: Node[]) {
  return el('details', '', el('summary', '', label), el('div', 'stack', ...content));
}
export function dateInput(value: string, min?: string, max?: string) {
  const node = input('date', value, {
    required: true
  });
  if (min) node.min = min;
  if (max) node.max = max;
  return node;
}
export function iconButton(symbol: string, labelText: string, action: () => void, classes = '') {
  const b = button(symbol, action, 'icon-button ' + classes);
  b.setAttribute('aria-label', labelText);
  b.title = labelText;
  return b;
}
export interface ListRow<T> {
  node: HTMLElement;
  read: () => T | null;
}
export function listEditor<T>(options: {
  rows: readonly T[];
  row: (value: T | null) => ListRow<T>;
  addLabel: string;
  removeLabel: string;
  max?: number;
}) {
  const container = el('div', 'list-editor');
  const list = el('div', 'list-editor');
  const rows: ListRow<T>[] = [];
  const add = button('➕ ' + options.addLabel, () => {
    append(null);
    rows[rows.length - 1]?.node.querySelector<HTMLInputElement>('input,select')?.focus();
  });
  function sync() {
    add.hidden = rows.length >= (options.max ?? 50);
  }
  function append(value: T | null) {
    const row = options.row(value);
    const wrapper = el('div', 'list-row', el('div', 'fields', row.node));
    const entry = { node: wrapper, read: row.read };
    wrapper.append(iconButton('✕', options.removeLabel, () => {
      rows.splice(rows.indexOf(entry), 1);
      wrapper.remove();
      sync();
    }, 'danger'));
    rows.push(entry);
    list.append(wrapper);
    sync();
  }
  for (const value of options.rows) append(value);
  container.append(list, add);
  return {
    node: container,
    add: (value: T | null) => append(value),
    read: () => rows.map(row => row.read()).filter((value): value is T => value !== null)
  };
}
export function dialog(title: string, closeLabel: string, ...children: Node[]) {
  const modal = el('dialog', '', el('div', 'modal stack', heading(title), ...children));
  modal.firstElementChild?.append(button(closeLabel, () => {
    if (typeof modal.close === 'function') modal.close();else modal.remove();
  }, 'quiet'));
  modal.addEventListener('close', () => modal.remove());
  document.body.append(modal);
  if (typeof modal.showModal === 'function') modal.showModal();else {
    modal.setAttribute('open', '');
    modal.classList.add('fallback');
  }
  return modal;
}
