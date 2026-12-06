// Open seats from the CDCS enrollment counts (newest term that listed the
// course). Used to break ties when auto-generate or a prerequisite fill picks
// between courses that satisfy the same requirement: a course with more room
// is easier to actually get into.
//
// Pure functions; no UI or storage imports.

// Open seats, or null when CDCS gave no counts for the course.
export function openSeats(course) {
  const s = course?.seats;
  if (!s || !(s.capacity > 0)) return null;
  return Math.max(0, s.capacity - (s.enrolled || 0));
}

// 0 = has open seats, 1 = no seat data, 2 = full. A full course still gets
// placed when nothing else satisfies the requirement; it just goes last.
export function seatTier(course) {
  const open = openSeats(course);
  if (open == null) return 1;
  return open > 0 ? 0 : 2;
}

// Coarse size band (1, 2-3, 4-7, 8-15, ...) as a negative number so that
// sorting ascending puts the roomiest band first. Bands keep a 61-seat and a
// 60-seat course level so later preferences (schedule style) still apply.
export function seatBand(course) {
  const open = openSeats(course);
  return open ? -Math.floor(Math.log2(open + 1)) : 0;
}

// Sort key fragment: [tier, band, -open].
export function seatKey(course) {
  const open = openSeats(course);
  return [seatTier(course), seatBand(course), open == null ? 0 : -open];
}
