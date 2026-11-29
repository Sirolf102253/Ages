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
