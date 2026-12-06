import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import coursesData from '../src/data/courses.json';
import programsData from '../src/data/programs.json';
import clustersData from '../src/data/clusters.json';
import policyData from '../src/data/policy.json';
import equivalencyGroupsData from '../src/data/equivalency_groups.json';

import { newPlan } from '../src/engine/model.js';
import { parseTranscript, applyTranscript, pickGrade, countImported } from '../src/engine/transcript.js';
import { cumulativeGpa, getCourseGrade, getCourseStatus, firstOpenSemesterIndex } from '../src/engine/grades.js';
import { autoGenerate } from '../src/engine/autogen.js';
import { checkPrerequisites, checkCreditLoad } from '../src/engine/constraints.js';

const DATA = { courses: coursesData, programs: programsData, clusters: clustersData, policy: policyData, equivalencyGroups: equivalencyGroupsData };
const SAMPLE = readFileSync(new URL('./fixtures/workday-transcript.txt', import.meta.url), 'utf8');

const courseIn = (parsed, label) => parsed.terms.find((t) => t.label === label)?.courses || [];

describe('parseTranscript', () => {
  const parsed = parseTranscript(SAMPLE, DATA);

  it('reads terms in order, ignoring the expected completion date', () => {
    expect(parsed.terms.map((t) => t.label)).toEqual(['Fall 2024', 'Spring 2025', 'Summer 2025', 'Fall 2025', 'Fall 2026']);
  });

  it('reads codes with section numbers and grades after the credit columns', () => {
    const fall = courseIn(parsed, 'Fall 2024');
    expect(fall.find((c) => c.courseId === 'CSC 171')).toMatchObject({ grade: 'A', status: 'completed' });
    expect(fall.find((c) => c.courseId === 'WRTG 105')).toMatchObject({ grade: 'A-' });
  });

  it('keeps the later attempt of a repeated course', () => {
    expect(courseIn(parsed, 'Fall 2024').some((c) => c.courseId === 'MATH 162')).toBe(false);
    expect(courseIn(parsed, 'Summer 2025').find((c) => c.courseId === 'MATH 162')).toMatchObject({ grade: 'A' });
    expect(parsed.repeats).toContain('MATH 162');
  });

  it('skips withdrawals and lists courses missing from the catalog', () => {
    expect(parsed.skipped).toEqual([expect.objectContaining({ courseId: 'PHYS 113', reason: 'Withdrawn' })]);
    expect(parsed.unmatched).toEqual([expect.objectContaining({ code: 'ZZZ 101', label: 'Spring 2025' })]);
  });

  it('does not read a roman numeral in a title as Incomplete', () => {
    expect(courseIn(parsed, 'Fall 2025').find((c) => c.courseId === 'PHIL 110')).toMatchObject({ grade: 'B+' });
  });

  it('marks an ungraded term in progress', () => {
    const now = courseIn(parsed, 'Fall 2026');
    expect(now.map((c) => c.courseId)).toEqual(['CSC 252', 'CSC 254']);
    expect(now.every((c) => c.status === 'in_progress' && c.grade == null)).toBe(true);
  });

  it('sorts AP and transfer credit out of the terms', () => {
    expect(parsed.credit).toEqual([
      expect.objectContaining({ courseId: 'MATH 161', kind: 'ap' }),
      expect.objectContaining({ courseId: 'STAT 212', kind: 'ap' }),
      expect.objectContaining({ courseId: 'MATH 210', kind: 'transfer' }),
    ]);
    expect(countImported(parsed)).toBe(14);
  });

  it('reads pasted Workday grid text with one cell per line and the term in the row', () => {
    const grid = [
      'Course', 'Academic Period', 'Grade', 'Units',
      'CSC 171 - The Science of Programming', '2025 Fall Semester (08/27/2025-12/19/2025)', 'A', '4',
      'MATH 161 - Calculus I', '2025 Fall Semester (08/27/2025-12/19/2025)', 'B+', '4',
      'CSC 172 - The Science of Data Structures', '2026 Spring Semester (01/14/2026-05/07/2026)', '', '4',
    ].join('\n');
    const p = parseTranscript(grid, DATA);
    expect(p.terms.map((t) => t.label)).toEqual(['Fall 2025', 'Spring 2026']);
    expect(courseIn(p, 'Fall 2025').map((c) => [c.courseId, c.grade])).toEqual([['CSC 171', 'A'], ['MATH 161', 'B+']]);
    expect(courseIn(p, 'Spring 2026')[0]).toMatchObject({ courseId: 'CSC 172', status: 'in_progress' });
  });

  it('handles grade-first columns and tab-separated rows', () => {
    const text = 'Fall 2025\nCourse\tTitle\tGrade\tCredits\nCSC 171\tThe Science of Programming\tB\t4.0\nMATH 141\tCalculus I\tA-\t4.0\n';
    const p = parseTranscript(text, DATA);
    expect(courseIn(p, 'Fall 2025').map((c) => [c.courseId, c.grade])).toEqual([['CSC 171', 'B'], ['MATH 141', 'A-']]);
  });

  it('picks the grade next to the numbers', () => {
    expect(pickGrade(['Calculus', 'I', '4.000', '4.000', 'A', '16.000']).grade).toBe('A');
    expect(pickGrade(['Calculus', 'I', '4.000', '0.000'])).toBeNull();
    expect(pickGrade(['A', 'History', 'of', 'Art', '4.000', '4.000', 'C+', '9.200']).grade).toBe('C+');
  });
});

describe('applyTranscript', () => {
  const parsed = parseTranscript(SAMPLE, DATA);

  it('starts the plan at the first transcript term and places every course with its grade', () => {
    const base = { ...newPlan('t', 2026), majorIds: ['major-csc-bs'] };
    base.semesters[0].courseIds = ['ECON 207'];
    const { plan, summary } = applyTranscript(base, DATA, parsed);
    expect(summary.reanchored).toBe('Fall 2024');
    expect(plan.semesters[0].label).toBe('Fall 2024');
    expect(plan.semesters.filter((s) => s.term !== 'summer')).toHaveLength(8);
    const sem = (label) => plan.semesters.find((s) => s.label === label);
    expect(sem('Fall 2024').courseIds).toEqual(['CSC 171', 'WRTG 105']);
    expect(sem('Summer 2025').courseIds).toEqual(['MATH 162']);
    // ECON 207 was planned for Fall 2026, which the transcript covers.
    expect(sem('Fall 2026').courseIds).toEqual(['CSC 252', 'CSC 254']);
    expect(summary.removed).toBe(1);
    expect(getCourseStatus(plan, 'CSC 242')).toBe('completed');
    expect(getCourseGrade(plan, 'CSC 242')).toBe('A');
    expect(getCourseStatus(plan, 'CSC 252')).toBe('in_progress');
    expect(plan.courseMeta['CSC 252'].locked).toBe(true);
    expect(plan.transfer.map((t) => [t.courseId, t.kind])).toEqual([['MATH 161', 'ap'], ['STAT 212', 'ap'], ['MATH 210', 'transfer']]);
    expect(summary).toMatchObject({ added: 11, credit: 3, inProgress: 2 });
    expect(cumulativeGpa(plan, DATA).gpa).toBeGreaterThan(3);
  });

  it('keeps planned courses outside the transcript terms', () => {
    const base = newPlan('t', 2024);
    base.semesters[7].courseIds = ['CSC 280'];
    const { plan } = applyTranscript(base, DATA, parsed);
    expect(plan.semesters.find((s) => s.label === 'Spring 2028').courseIds).toEqual(['CSC 280']);
  });

  it('moves a course already on the plan instead of duplicating it', () => {
    const base = newPlan('t', 2024);
    base.semesters[5].courseIds = ['CSC 171', 'DSCC 242'];
    const { plan } = applyTranscript(base, DATA, parsed);
    const all = plan.semesters.flatMap((s) => s.courseIds);
    expect(all.filter((c) => c === 'CSC 171')).toHaveLength(1);
    expect(all).not.toContain('DSCC 242');
  });

  it('auto-generate fills only the semesters after the transcript', () => {
    const base = { ...newPlan('t', 2024), majorIds: ['major-csc-bs'] };
    const { plan } = applyTranscript(base, DATA, parsed);
    const open = firstOpenSemesterIndex(plan);
    expect(plan.semesters[open - 1].label).toBe('Fall 2026');
    const result = autoGenerate(plan, DATA);
    for (let i = 0; i < open; i++) {
      expect(result.plan.semesters[i].courseIds).toEqual(plan.semesters[i].courseIds);
    }
    expect(result.plan.semesters.slice(open).some((s) => s.courseIds.length)).toBe(true);
  });

  it('does not flag prerequisite order or load on courses already taken', () => {
    const { plan } = applyTranscript(newPlan('t', 2024), DATA, parsed);
    expect(checkPrerequisites(plan, DATA)).toEqual([]);
    expect(checkCreditLoad(plan, DATA).filter((x) => x.semesterId === plan.semesters[0].id)).toEqual([]);
  });
});
