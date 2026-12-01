/** Each turn is one season; the game opens in Spring 1899. */
export const START_YEAR = 1899;
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

export function turnSeason(turn: number): string {
  return SEASONS[(Math.max(1, turn) - 1) % 4];
}

export function turnYear(turn: number): number {
  return START_YEAR + Math.floor((Math.max(1, turn) - 1) / 4);
}

export function turnDate(turn: number): string {
  return `${turnSeason(turn)} ${turnYear(turn)}`;
}

/** The date of a turn of this game (which may open later than Spring 1899). */
export function gameDate(state: { dateOffset?: number }, turn: number): string {
  return turnDate(turn + (state.dateOffset ?? 0));
}

/** Seasons from Spring 1899 to a date such as 'Autumn 1903'. */
export function seasonsTo(date: string): number {
  const m = /(?:(Spring|Summer|Autumn|Winter)\s+)?(\d{4})/.exec(date);
  if (!m) return 0;
  return Math.max(0, (Number(m[2]) - START_YEAR) * 4 + Math.max(0, ['Spring', 'Summer', 'Autumn', 'Winter'].indexOf(m[1] ?? 'Spring')));
}
