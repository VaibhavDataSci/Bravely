// The practice room on the dashboard. It gains one thing at each milestone and never loses any, so it follows
// the longest run of days, not the current one.
export const ROOM = [
  { days: 1, item: 'Your chair' },
  { days: 3, item: 'A plant' },
  { days: 7, item: 'A table and microphone' },
  { days: 14, item: 'A rug' },
  { days: 30, item: 'A second chair' },
  { days: 50, item: 'A lamp' },
  { days: 100, item: 'Two pictures' },
];

/** Which picture of the room to show, 0 to 6. The chair is there from the start. */
export const roomStage = (best = 0) => Math.max(0, ROOM.findLastIndex((r) => best >= r.days));

/** The next thing to earn, or null when the room is complete. */
export const nextForRoom = (best = 0) => ROOM.find((r) => r.days > Math.max(1, best)) ?? null;

/** What a run of exactly this many days adds, or null. */
export const newInRoom = (days) => ROOM.find((r) => r.days === days) ?? null;
