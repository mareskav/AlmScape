// Which of the display's frames get drawn.

/** If a frame is due at `now`, the time to count the next one from; otherwise null. */
export function due(now, last, interval) {
  if (now - last < interval - 2) return null;
  // Counted from when the frame was wanted, not from when it came: a rate that does not
  // divide the display's (24 on 60 Hz) would otherwise drop to the next one that does (20).
  return Math.max(last + interval, now - interval);
}
