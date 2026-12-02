import { addDay, weekday, daysBetween, type Language } from '../shared/core';
import { t } from '../shared/i18n';
import { api, botLink, locale, tg } from './platform';
import { button, card, dialog, el, heading, text } from './ui';
let mediaEnabled = false;
export function setMediaCapability(enabled: boolean) {
  mediaEnabled = enabled;
}
export type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;
export interface Chart {
  height: number;
  draw: Draw;
  pick?: (x: number, y: number, width: number) => string;
  summary?: string;
  accent?: string;
}
function colors(c: CanvasRenderingContext2D, canvas: HTMLCanvasElement, background: string, accent: string, relativeWidth: number, height: number) {
  const scale = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = relativeWidth * scale;
  canvas.height = height * scale;
  c.scale(scale, scale);
  c.fillStyle = background;
  c.fillRect(0, 0, relativeWidth, height);
  c.fillStyle = accent;
  c.strokeStyle = accent;
}
export const ring = (percent: number): Chart => ({
  height: 182,
  summary: percent + '%',
  draw(c, w, h) {
    const r = 64,
      x = w / 2,
      y = h / 2;
    c.lineWidth = 12;
    c.lineCap = 'round';
    c.globalAlpha = .16;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.stroke();
    c.globalAlpha = 1;
    if (percent) {
      c.beginPath();
      c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * percent / 100);
      c.stroke();
    }
    c.font = 'bold 33px system-ui';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(percent + '%', x, y);
  }
});
export function series(entries: {
  label: string;
  value: number;
}[], line = false, goal?: number): Chart {
  return {
    height: 156,
    summary: entries.map(row => row.label + ' · ' + Math.round(row.value * 100) / 100).join(' | '),
    pick(x, _y, w) {
      const entry = entries[Math.floor((x - 20) / ((w - 40) / entries.length))];
      return entry ? entry.label + ' · ' + Math.round(entry.value * 100) / 100 : '';
    },
    draw(c, w, h) {
      if (!entries.length) return;
      const min = Math.min(0, ...entries.map(x => x.value)),
        max = Math.max(1, goal ?? 0, ...entries.map(x => x.value));
      const step = (w - 40) / entries.length;
      const y = (v: number) => h - 24 - (v - min) / (max - min) * (h - 44);
      const zero = y(0);
      c.font = '11px system-ui';
      c.textAlign = 'center';
      c.globalAlpha = .22;
      c.beginPath();
      c.moveTo(15, zero);
      c.lineTo(w - 14, zero);
      c.stroke();
      c.globalAlpha = 1;
      c.fillText(String(Math.round(max * 10) / 10), 22, 15);
      if (goal !== undefined) {
        c.save();
        c.setLineDash([4, 4]);
        c.globalAlpha = .6;
        c.beginPath();
        c.moveTo(15, y(goal));
        c.lineTo(w - 14, y(goal));
        c.stroke();
        c.restore();
      }
      if (line) {
        c.lineWidth = 2;
        c.beginPath();
        entries.forEach((e, i) => {
          const x = 20 + (i + .5) * step;
          if (i === 0) c.moveTo(x, y(e.value));else c.lineTo(x, y(e.value));
        });
        c.stroke();
      }
      entries.forEach((entry, i) => {
        const x = 20 + (i + .5) * step;
        if (line) {
          c.beginPath();
          c.arc(x, y(entry.value), 3, 0, 2 * Math.PI);
          c.fill();
        } else c.fillRect(x - step * .32, Math.min(zero, y(entry.value)), step * .64, Math.max(1, Math.abs(y(entry.value) - zero)));
        if (i === 0 || i === entries.length - 1 || i % Math.ceil(entries.length / 5) === 0) c.fillText(entry.label, x, h - 6, Math.max(25, step * 2));
      });
    }
  };
}
export function heatmap(start: string, end: string, values: Map<string, number>, lang: Language): Chart {
  const first = addDay(start, -weekday(start));
  const total = Math.max(0, daysBetween(first, end) + 1);
  return {
    height: 112,
    summary: [...values].map(([day, value]) => day + ' · ' + Math.round(value * 100) + '%').join(' | '),
    pick(x, y, w) {
      const step = Math.min(14, (w - 38) / Math.max(1, Math.ceil(total / 7)));
      const row = Math.floor((y - 15) / 12),
        col = Math.floor((x - 24) / step);
      if (row < 0 || row > 6 || col < 0) return '';
      const day = addDay(first, col * 7 + row);
      const value = values.get(day);
      return value === undefined ? '' : day + ' · ' + Math.round(value * 100) + '%';
    },
    draw(c, w) {
      const cols = Math.max(1, Math.ceil(total / 7)),
        step = Math.min(14, (w - 38) / cols),
        row = 12;
      const formatter = new Intl.DateTimeFormat(locale(lang), {
        weekday: 'narrow',
        timeZone: 'UTC'
      });
      c.font = '9px system-ui';
      c.textAlign = 'left';
      for (let i = 0; i < 7; i++) c.fillText(formatter.format(new Date(Date.UTC(2024, 0, 1 + i))), 6, 23 + i * row);
      for (let i = 0; i < total; i++) {
        const day = addDay(first, i),
          value = values.get(day);
        if (day < start) continue;
        c.globalAlpha = value === undefined ? .07 : .18 + .82 * value;
        c.fillRect(24 + Math.floor(i / 7) * step, 15 + i % 7 * row, Math.max(1, step - 1), 10);
      }
      c.globalAlpha = 1;
      c.fillText(start, 24, 110);
      c.textAlign = 'right';
      c.fillText(end, w - 10, 110);
    }
  };
}
export function totals(points: {
  day: string;
  value: number;
}[], monthly: boolean) {
  const groups = new Map<string, number>();
  for (const {
    day,
    value
  } of points) {
    const key = monthly ? day.slice(0, 7) : addDay(day, -weekday(day));
    groups.set(key, (groups.get(key) ?? 0) + value);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({
    label: monthly ? key : key.slice(5),
    value
  }));
}
export function paint(chart: Chart, width: number, background: string, accent: string) {
  const canvas = el('canvas', 'chart');
  const c = canvas.getContext('2d')!;
  colors(c, canvas, background, accent, width, chart.height);
  chart.draw(c, width, chart.height);
  return canvas;
}
export function canvasBlob(canvas: HTMLCanvasElement, type = 'image/jpeg') {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error()), type, .87));
}
export async function resizePhoto(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const factor = Math.min(1, 1600 / Math.max(img.naturalHeight, img.naturalWidth));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * factor));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * factor));
    const c = canvas.getContext('2d')!;
    c.fillStyle = 'white';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await canvasBlob(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}
export type ShareContent = {
  title: string;
  lines?: string[];
  chart?: Chart;
  photos?: HTMLImageElement[];
};
function wrap(c: CanvasRenderingContext2D, value: string, x: number, y: number, max: number, step: number) {
  let line = '';
  for (const word of value.split(' ')) {
    if (line && c.measureText(line + ' ' + word).width > max) {
      c.fillText(line, x, y, max);
      y += step;
      line = '';
    }
    line += (line ? ' ' : '') + word;
  }
  if (line) {
    c.fillText(line, x, y, max);
    y += step;
  }
  return y;
}
async function shareBlob(content: ShareContent, photos: HTMLImageElement[]) {
  const width = 720,
    chart = content.chart;
  const canvas = el('canvas');
  canvas.width = width;
  canvas.height = 280 + (content.lines?.length ?? 0) * 64 + (chart ? chart.height * 1.45 : 0) + (photos.length ? 270 : 0);
  const c = canvas.getContext('2d')!;
  const background = c.createLinearGradient(0, 0, width, canvas.height);
  background.addColorStop(0, '#101c38');
  background.addColorStop(1, '#173773');
  c.fillStyle = background;
  c.fillRect(0, 0, width, canvas.height);
  c.fillStyle = '#9ec8ff';
  c.font = 'bold 27px system-ui';
  c.fillText('LEVEL UP', 48, 70);
  c.fillStyle = '#fff';
  c.font = 'bold 38px system-ui';
  let y = wrap(c, content.title, 48, 142, width - 96, 43) + 8;
  c.font = '24px system-ui';
  for (const line of content.lines ?? []) y = wrap(c, line, 48, y, width - 96, 29) + 9;
  if (chart) {
    c.save();
    c.translate(44, y);
    c.scale(1.45, 1.45);
    c.fillStyle = '#badaff';
    c.strokeStyle = '#badaff';
    chart.draw(c, (width - 88) / 1.45, chart.height);
    c.restore();
    y += chart.height * 1.45 + 12;
  }
  if (photos.length) {
    const w = (width - 100) / photos.length;
    photos.forEach((photo, i) => {
      const fit = Math.min(w / photo.naturalWidth, 225 / photo.naturalHeight);
      c.drawImage(photo, 48 + i * w, y, photo.naturalWidth * fit, photo.naturalHeight * fit);
    });
  }
  c.fillStyle = '#9ec8ff';
  c.font = '21px system-ui';
  c.fillText(botLink, 48, canvas.height - 42);
  return canvasBlob(canvas);
}
export function shareButton(lang: Language, content: ShareContent, report: (error: unknown) => void) {
  return button(t(lang, mediaEnabled ? 'share' : 'publicSummary'), () => {
    if (!mediaEnabled) {
      const summary = ['Level Up', content.title, ...(content.lines ?? []), content.chart?.summary].filter(Boolean).join('\n').slice(0, 1000);
      const url = 'https://t.me/share/url?url=' + encodeURIComponent(botLink) + '&text=' + encodeURIComponent(summary);
      if (tg?.openTelegramLink) tg.openTelegramLink(url);else window.open(url, '_blank', 'noopener');
      return;
    }
    const photos = content.photos?.length && confirm(t(lang, 'sharePhoto')) ? content.photos : [];
    const supportsStory = tg?.isVersionAtLeast('7.8') && tg.shareToStory;
    const supportsChat = tg?.isVersionAtLeast('8.0') && tg.shareMessage;
    const blob = shareBlob(content, photos ?? []);
    let uploaded: Promise<{
      url: string;
    }> | undefined;
    const upload = () => uploaded ??= blob.then(file => api<{
      url: string;
    }>('share', file)).catch(error => {
      uploaded = undefined;
      throw error;
    });
    const actions: HTMLElement[] = [];
    actions.push(button(t(lang, 'chat'), () => void upload().then(async result => {
      if (supportsChat) {
        try {
          const prepared = await api<{
            id: string;
          }>('prepare', {
            id: new URL(result.url).pathname.split('/').pop()
          });
          tg?.shareMessage?.(prepared.id, () => {});
          return;
        } catch {/* Telegram can still share the card link. */}
      }
      const url = 'https://t.me/share/url?url=' + encodeURIComponent(result.url) + '&text=' + encodeURIComponent('Level Up ' + botLink);
      if (tg?.openTelegramLink) tg.openTelegramLink(url);else window.open(url, '_blank', 'noopener');
    }).catch(report), 'primary'));
    if (supportsStory) actions.push(button(t(lang, 'story'), () => void upload().then(result => tg?.shareToStory?.(result.url, {
      text: 'Level Up ' + botLink,
      ...(tg?.initDataUnsafe?.user?.is_premium ? {
        widget_link: {
          url: botLink,
          name: 'Level Up'
        }
      } : {})
    })).catch(report)));
    actions.push(button(t(lang, 'download'), () => void blob.then(file => {
      const link = el('a');
      link.href = URL.createObjectURL(file);
      link.download = 'level-up.jpg';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }).catch(report)));
    dialog(t(lang, 'share'), t(lang, 'cancel'), ...actions);
  }, 'quiet');
}
export function chartCard(lang: Language, title: string, chart: Chart, report: (error: unknown) => void, lines?: string[], share = true) {
  const style = getComputedStyle(document.documentElement);
  const accent = chart.accent || style.getPropertyValue('--tg-theme-link-color').trim() || '#2987e8';
  const graph = paint(chart, 420, 'transparent', accent);
  graph.setAttribute('role', 'img');
  graph.setAttribute('aria-label', [title, ...(lines ?? [])].join(' '));
  const value = el('output', 'muted');
  value.setAttribute('aria-live', 'polite');
  if (chart.pick) graph.onclick = event => {
    const bounds = graph.getBoundingClientRect();
    value.value = chart.pick?.((event.clientX - bounds.left) / bounds.width * 420, (event.clientY - bounds.top) / bounds.height * chart.height, 420) ?? '';
  };
  return card(el('div', 'split', heading(title), share ? shareButton(lang, {
    title,
    chart,
    lines
  }, report) : null), graph, value, ...(lines ?? []).map(text));
}
