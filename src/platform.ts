import { language, type Language } from '../shared/core';
import type { Key } from '../shared/i18n';
interface Telegram {
  initData: string;
  initDataUnsafe?: {
    user?: {
      language_code?: string;
      is_premium?: boolean;
    };
  };
  colorScheme?: string;
  safeAreaInset?: {
    top: number;
    bottom: number;
  };
  contentSafeAreaInset?: {
    top: number;
    bottom: number;
  };
  isVersionAtLeast(version: string): boolean;
  ready(): void;
  expand(): void;
  onEvent(name: string, handler: () => void): void;
  openTelegramLink(url: string): void;
  MainButton?: {
    show(): void;
    hide(): void;
    setText(text: string): void;
    onClick(handler: () => void): void;
  };
  BackButton?: {
    show(): void;
    hide(): void;
    onClick(handler: () => void): void;
  };
  HapticFeedback?: {
    notificationOccurred(kind: 'success'): void;
  };
  shareMessage?(id: string, callback: (ok: boolean) => void): void;
  shareToStory?(url: string, params: {
    text: string;
    widget_link?: {
      url: string;
      name: string;
    };
  }): void;
}
export const tg = (window as Window & {
  Telegram?: {
    WebApp: Telegram;
  };
}).Telegram?.WebApp;
export const autoLanguage = language(tg?.initDataUnsafe?.user?.language_code ?? navigator.language);
export const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const botLink = 'https://t.me/LevelUp180Bot';
export const configured = !!import.meta.env.VITE_API_URL;
const apiRoot = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '') + '/api/';
export class ApiError extends Error {
  constructor(public key: Key) {
    super(key);
  }
}
export async function api<T>(path: string, payload?: unknown, method?: string): Promise<T> {
  const headers = new Headers({
    'X-Telegram-Init-Data': tg?.initData ?? '',
    'X-Timezone': deviceZone
  });
  let body: BodyInit | undefined;
  if (payload instanceof Blob) {
    body = payload;
    headers.set('Content-Type', payload.type);
  } else if (payload !== undefined) {
    body = JSON.stringify(payload);
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(apiRoot + path, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers,
    body
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new ApiError(problem?.error === 'invalid' || problem?.error === 'forbidden' || problem?.error === 'telegram' ? problem.error : 'error');
  }
  if (response.status === 204) return undefined as T;
  if (response.headers.get('Content-Type')?.startsWith('image/')) return (await response.blob()) as T;
  return response.json();
}
export function haptic() {
  if (tg?.isVersionAtLeast('6.1')) tg.HapticFeedback?.notificationOccurred('success');
}
export function applyPlatform() {
  if (!tg) return;
  const sync = () => {
    document.documentElement.style.colorScheme = tg.colorScheme ?? 'light';
    if (tg.isVersionAtLeast('8.0')) {
      const safe = tg.safeAreaInset,
        content = tg.contentSafeAreaInset;
      document.documentElement.style.setProperty('--tg-native-top', (safe?.top ?? 0) + (content?.top ?? 0) + 'px');
      document.documentElement.style.setProperty('--tg-native-bottom', Math.max(safe?.bottom ?? 0, content?.bottom ?? 0) + 'px');
    }
  };
  tg.onEvent('themeChanged', sync);
  if (tg.isVersionAtLeast('8.0')) {
    tg.onEvent('safeAreaChanged', sync);
    tg.onEvent('contentSafeAreaChanged', sync);
  }
  sync();
  tg.ready();
  tg.expand();
}
export function locale(lang: Language) {
  return {
    en: 'en-US',
    ru: 'ru-RU',
    hy: 'hy-AM'
  }[lang];
}
