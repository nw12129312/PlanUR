import { describe, it, expect } from 'vitest';
import coursesData from '../src/data/courses.json';
import programsData from '../src/data/programs.json';
import clustersData from '../src/data/clusters.json';
import policyData from '../src/data/policy.json';
import equivalencyGroupsData from '../src/data/equivalency_groups.json';
import { newPlan } from '../src/engine/model.js';
import { computeProgress } from '../src/engine/progress.js';
import { clustersNeededFor } from '../src/engine/coverage.js';

const DATA = { courses: coursesData, programs: programsData, clusters: clustersData, policy: policyData, equivalencyGroups: equivalencyGroupsData };

const planWith = (majorIds, courseIds = [], minorIds = []) => {
  const p = { ...newPlan('eng', 2026), majorIds, minorIds };
  p.semesters[0].courseIds = courseIds;
  return p;
};
const group = (plan, gid) => {
  const r = computeProgress(plan, DATA);
  return (r.programs || r.programResults)[0].groups.find((g) => (g.groupId || g.id) === gid);
};

describe('Hajim majors accept alternate math/physics sequences', () => {
  const calc14x = ['MATH 141', 'MATH 142', 'MATH 143', 'MATH 164', 'MATH 165'];
  for (const [major, mathGroup] of [['major-bme-bs', 'math'], ['major-me-bs', 'found-calc'], ['major-opt-bs', 'math'], ['major-opte-bs', 'math']]) {
    it(`${major} counts MATH 141-143`, () => {
      expect(group(planWith([major], calc14x), mathGroup).complete).toBe(true);
    });
  }
  it('BME and ME count PHYS 113 for PHYS 121', () => {
    expect(group(planWith(['major-bme-bs'], ['PHYS 113', 'PHYS 122']), 'physics').complete).toBe(true);
    expect(group(planWith(['major-me-bs'], ['PHYS 113', 'PHYS 122']), 'found-phys').complete).toBe(true);
  });
});

describe('ME electives follow the department lists', () => {
  it('ME 104 fills the technical elective', () => {
    expect(group(planWith(['major-me-bs'], ['ME 104']), 'tech-elective').complete).toBe(true);
  });
  it('MATH 141 is not a natural science elective; ASTR 111 is', () => {
    expect(group(planWith(['major-me-bs'], ['MATH 141']), 'natural-science').complete).toBe(false);
    expect(group(planWith(['major-me-bs'], ['ASTR 111']), 'natural-science').complete).toBe(true);
  });
});

describe('updated course requirements', () => {
  const byId = (id) => programsData.find((p) => p.id === id);
  it('ECE requires ECE 350, not PHIL 120', () => {
    const core = byId('major-ece-bs').requirementGroups.find((g) => g.id === 'core').rule.courses;
    expect(core).toContain('ECE 350');
    expect(core).not.toContain('PHIL 120');
  });
  it('Optics requires OPT 197 and WRTG 273', () => {
    for (const id of ['major-opt-bs', 'major-opte-bs']) {
      const p = byId(id);
      expect(p.requirementGroups.find((g) => g.id === 'matlab').rule.courses).toEqual(['OPT 197']);
      expect(p.upperLevelWriting.rule.courses).toEqual(['WRTG 273']);
    }
  });
  it('BME, ME and Optics require one humanities/social science course beyond the cluster', () => {
    for (const id of ['major-bme-bs', 'major-me-bs', 'major-opt-bs', 'major-opte-bs']) {
      expect(byId(id).requirementGroups.some((g) => g.id === 'hum-soc')).toBe(true);
    }
  });
  it('CS BS accepts WRTG 273 and PHIL W courses for upper-level writing', () => {
    const opts = byId('major-csc-bs').upperLevelWriting.rule.options;
    expect(opts).toEqual(expect.arrayContaining(['WRTG 273', 'WRTG 290B', 'PHIL 257W', 'CSC 395H']));
  });
});

describe('clustersNeededFor', () => {
  const minorIn = (division) => programsData.find((p) => p.type === 'minor' && p.division === division).id;
  it('an engineering minor does not replace a Hajim major\'s cluster', () => {
    expect(clustersNeededFor(planWith(['major-bme-bs'], [], ['minor-ece']), DATA)).toBe(1);
  });
  it('a humanities minor does', () => {
    expect(clustersNeededFor(planWith(['major-bme-bs'], [], [minorIn('humanities')]), DATA)).toBe(0);
  });
  it('two humanities minors cover only one of CS BS\'s two clusters', () => {
    const hums = programsData.filter((p) => p.type === 'minor' && p.division === 'humanities').slice(0, 2).map((p) => p.id);
    expect(clustersNeededFor(planWith(['major-csc-bs'], [], hums), DATA)).toBe(1);
  });
});
