export type Instant = string;
export const ms = (i: Instant): number => Date.parse(i);
export const iso = (n: number): Instant => new Date(n).toISOString();
export const addMinutes = (i: Instant, minutes: number): Instant => iso(ms(i) + minutes * 60_000);
export const maxInstant = (a: Instant, b: Instant): Instant => (ms(a) >= ms(b) ? a : b);
export const minInstant = (a: Instant, b: Instant): Instant => (ms(a) <= ms(b) ? a : b);
export const byTimeThenId = (a: { time: Instant; id: string }, b: { time: Instant; id: string }): number =>
  ms(a.time) - ms(b.time) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
