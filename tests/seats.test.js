import { describe, it, expect } from 'vitest';
import coursesData from '../src/data/courses.json';
import programsData from '../src/data/programs.json';
import clustersData from '../src/data/clusters.json';
import policyData from '../src/data/policy.json';
import equivalencyGroupsData from '../src/data/equivalency_groups.json';

import { newPlan } from '../src/engine/model.js';
import { autoGenerate } from '../src/engine/autogen.js';
import { openSeats, seatTier, seatKey } from '../src/engine/seats.js';

const withSeats = (seats) => {
  const courses = { ...coursesData };
  for (const [cid, s] of Object.entries(seats)) courses[cid] = { ...courses[cid], seats: s };
  return {
    courses, programs: programsData, clusters: clustersData,
    policy: policyData, equivalencyGroups: equivalencyGroupsData,
  };
};

// Anthropology of Globalization: "1 of ANTH 101 / ANTH 104", then 2 more.
function plan() {
  const p = newPlan('seats', 2026);
  p.majorIds = ['major-csc-bs'];
  p.clusterIds = ['S1ANT005'];
  return p;
}
const placed = (r) => new Set(r.plan.semesters.flatMap((s) => s.courseIds));

describe('open seats', () => {
  it('reads open seats and tiers from CDCS counts', () => {
    expect(openSeats({ seats: { enrolled: 45, capacity: 140 } })).toBe(95);
    expect(openSeats({ seats: { enrolled: 31, capacity: 30 } })).toBe(0);
    expect(openSeats({})).toBe(null);
    expect(seatTier({ seats: { enrolled: 1, capacity: 30 } })).toBe(0);
    expect(seatTier({})).toBe(1);
    expect(seatTier({ seats: { enrolled: 30, capacity: 30 } })).toBe(2);
    // roomier band sorts first
    expect(seatKey({ seats: { enrolled: 0, capacity: 100 } })[1])
      .toBeLessThan(seatKey({ seats: { enrolled: 0, capacity: 10 } })[1]);
  });

  it('auto-generate skips a full course when another option has room', () => {
    const a = autoGenerate(plan(), withSeats({
      'ANTH 101': { enrolled: 60, capacity: 60 },
      'ANTH 104': { enrolled: 5, capacity: 80 },
    }));
    expect(placed(a).has('ANTH 104')).toBe(true);
    expect(placed(a).has('ANTH 101')).toBe(false);

    const b = autoGenerate(plan(), withSeats({
      'ANTH 101': { enrolled: 10, capacity: 200 },
      'ANTH 104': { enrolled: 22, capacity: 22 },
    }));
    expect(placed(b).has('ANTH 101')).toBe(true);
    expect(placed(b).has('ANTH 104')).toBe(false);
  });

  it('still places a full course when it is the only way to finish', () => {
    const r = autoGenerate(plan(), withSeats({ 'CSC 172': { enrolled: 140, capacity: 140 } }));
    expect(placed(r).has('CSC 172')).toBe(true);
  });
});
