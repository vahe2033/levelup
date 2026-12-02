import type { State, Language } from '../shared/core';
import type { Key } from '../shared/i18n';
export interface Context {
  state: State;
  lang: Language;
  tr: (key: Key, vars?: Record<string, string | number>) => string;
  pretty: (n: number) => string;
  cash: (n: number) => string;
  toMajor: (n: number) => number;
  openPlan: () => void;
  openTask: (group: string) => void;
  openWorkout: () => void;
  report: (error: unknown) => void;
  change: (path: string, data: unknown, after?: () => void) => void;
}
