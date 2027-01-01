// Which of the display's frames get drawn.

/** If a frame is due at `now`, the time to count the next one from; otherwise null. */
export function due(now, last, interval) {
  // The display's refreshes come a little early or late, and it may run a hair off the round rate.
  const slack = Math.min(interval * 0.12, 4);
  if (now - last < interval - slack) return null;
  // Counted from when the frame was wanted, not from when it came: a rate that does not
  // divide the display's (24 on 60 Hz) would otherwise drop to the next one that does (20).
  const next = Math.max(last + interval, now - interval);
  // One that came about on time pulls the count towards itself: left to creep away, it would
  // sooner or later give a frame half as long, then one half as long again.
  return Math.abs(now - next) < slack ? next + 0.1 * (now - next) : next;
}
