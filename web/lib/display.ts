// Display helpers shared by server and client components.

/** Seeded demo creators are stored as "예시: 이름"; show the name and a separate badge. */
export function creatorLabel(name: string): { name: string; example: boolean } {
  const m = /^예시:\s*(.*)$/.exec(name);
  return m ? { name: m[1], example: true } : { name, example: false };
}

export const fmtDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** "$39" for whole dollars, "$6.99" otherwise. */
export const price = (cents: number) => (cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`);
