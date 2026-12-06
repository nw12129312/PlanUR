// Reads the text of a Workday unofficial transcript (from the PDF or pasted
// from the Workday page) and turns it into terms, courses and grades that can
// be placed on a plan. Everything runs in the browser: the transcript is never
// uploaded or saved, only the courses the student chooses to add.
//
// Workday layouts vary between schools and report versions, so the parser keys
// on things every version has rather than on exact columns: a term heading
// ("Fall 2024", "2024 Fall Semester (08/28/2024-12/20/2024)"), a course code
// that exists in the UR catalog ("CSC 171", "CSC 171-1", "CSC171"), and a
// grade from the College scale next to the credit columns.
//
// Pure functions; no UI or storage imports.

import { listingsOf } from './crossList.js';
import { GRADE_POINTS, NON_GPA_MARKS } from './grades.js';
import { addSemester, addSummerSemester, parseSemesterLabel, semesterChronoKey } from './model.js';

const SEASON = { fall: 'fall', autumn: 'fall', spring: 'spring', summer: 'summer' };
const TERM_LABEL = { fall: 'Fall', spring: 'Spring', summer: 'Summer' };
const TERM_ORDER = { spring: 0, summer: 1, fall: 2 };

// Older UR codes and common abbreviations, tried only when the code as printed
// isn't in the catalog.
const DEPT_ALIASES = {
  MTH: 'MATH', CHM: 'CHEM', PHY: 'PHYS', BIO: 'BIOL', ECO: 'ECON', PSY: 'PSYC',
  PHL: 'PHIL', HIS: 'HIST', ENG: 'ENGL', STT: 'STAT', LIN: 'LING', WRT: 'WRTG',
};

const LETTER_GRADES = new Set(Object.keys(GRADE_POINTS));
const MARKS = new Set(Object.keys(NON_GPA_MARKS));
// Marks that mean "no final grade yet".
const PENDING = new Set(['IP', 'N', 'NR', 'NG']);
// Marks that mean credit came from elsewhere.
const TRANSFER_MARKS = new Set(['T', 'TR', 'CR', 'TC']);
// Marks that leave nothing to place: withdrawn, audited, no credit.
const SKIP_MARKS = { W: 'Withdrawn', AU: 'Audited', NC: 'No credit' };

const GRADE_TOKEN = /^(A-?|B[+-]?|C[+-]?|D[+-]?|E|XE|XF|P|S|F|W(?:\d{2})?|I|N|NR|NG|IP|CR|NC|T|TR|TC|AU)$/;
const NUMBER_TOKEN = /^\d{1,2}(?:\.\d{1,3})?$/;
const CODE_RE = /\b([A-Z]{2,5})\s?-?\s?(\d{3})([A-Z])?(?![\d/])/g;

const TERM_RES = [
  /\b(Fall|Autumn|Spring|Summer)\b(?:\s+(?:Semester|Term|Session(?:\s+[A-Z]\b)?|Quarter))?,?\s+(\d{4})\b/i,
  /\b(\d{4})\s+(Fall|Autumn|Spring|Summer)\b/i,
];
// Lines that name a term but aren't a term heading.
const NOT_A_TERM = /expected|graduat|admit|matriculat|conferred|degree|printed|as of|issued|generated|completion date|anticipated/i;
const TOTALS = /\b(term|cum(?:ulative)?|overall|transfer|institution|career|program)\s+(gpa|totals?)\b|\bgpa\b.*\btotals?\b|^\s*totals?\b/i;
const TRANSFER_HEAD = /transfer\s+credit|credit\s+(?:by|from)\s+exam|test\s+credit|external\s+credit|advanced\s+placement|international\s+baccalaureate|\bAP\b.*\b(exam|credit|test)|\bIB\b.*\b(exam|credit|test)|\bA-?Level\b/i;
const INSTITUTION_HEAD = /beginning of (undergraduate|graduate)? ?record|institution credit|university of rochester credit/i;
const TERM_WORD = /^(Fall|Autumn|Spring|Summer),?$/i;
const IN_PROGRESS_WORDS = /\bin\s*progress\b|\bregistered\b|\benrolled\b|\bcurrently\b/i;

function readTerm(line) {
  if (NOT_A_TERM.test(line)) return null;
  for (const re of TERM_RES) {
    const m = line.match(re);
    if (!m) continue;
    const [season, year] = /^\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
    const term = SEASON[season.toLowerCase()];
    const y = Number(year);
    if (!term || y < 1950 || y > 2100) continue;
    return { term, year: y, label: `${TERM_LABEL[term]} ${y}` };
  }
  return null;
}

function transferKindOf(line) {
  if (/advanced\s+placement|\bAP\b/i.test(line)) return 'ap';
  if (/international\s+baccalaureate|\bIB\b/i.test(line)) return 'ib';
  return 'transfer';
}

export function termKey(t) {
  return t.year * 10 + TERM_ORDER[t.term];
}

// Catalog id for a code as printed, or null. Tries the suffix-less number and
// the department aliases before giving up.
function resolveCourse(courses, dept, num, suffix) {
  const depts = [dept, DEPT_ALIASES[dept]].filter(Boolean);
  for (const d of depts) {
    for (const id of [`${d} ${num}${suffix || ''}`, `${d} ${num}`]) {
      if (courses[id]) return id;
    }
  }
  return null;
}

function findCodes(line, courses, depts) {
  const out = [];
  CODE_RE.lastIndex = 0;
  let m;
  while ((m = CODE_RE.exec(line))) {
    const [raw, dept, num, suffix] = m;
    const known = depts.has(dept) || depts.has(DEPT_ALIASES[dept]);
    out.push({
      code: `${dept} ${num}${suffix || ''}`,
      courseId: resolveCourse(courses, dept, num, suffix),
      knownDept: known,
      start: m.index,
      end: m.index + raw.length,
    });
  }
  return out;
}

// The grade on a course line. Workday prints Attempted, Earned, Grade, Points,
// so a grade right after a number is the strongest signal; a grade right
// before one comes next (layouts with Grade first). A roman numeral ending a
// title ("Calculus I") is never read as an Incomplete unless a number sits
// right before it.
export function pickGrade(tokens, gradeFirst = false) {
  let best = null;
  tokens.forEach((tok, i) => {
    const t = tok.toUpperCase();
    if (!GRADE_TOKEN.test(t) || tok !== t) return;
    const prevNum = i > 0 && NUMBER_TOKEN.test(tokens[i - 1]);
    const nextNum = i < tokens.length - 1 && NUMBER_TOKEN.test(tokens[i + 1]);
    const last = i === tokens.length - 1;
    let score = 0;
    if (gradeFirst) score = nextNum ? 2 : prevNum ? 1 : last ? 1 : 0;
    else score = prevNum ? 2 : nextNum ? 1 : last ? 1 : 0;
    if (t === 'I' && !prevNum && !(gradeFirst && nextNum)) score = 0;
    if (score > 0 && (!best || score >= best.score)) best = { grade: t, index: i, score };
  });
  return best;
}

function normalizeGrade(g) {
  if (!g) return null;
  if (/^W\d{2}$/.test(g)) return 'W';
  return g;
}

function cleanTitle(tokens, upTo) {
  const words = tokens.slice(0, upTo).filter((t) => !NUMBER_TOKEN.test(t));
  return words.join(' ').replace(/^[-–:·.\s\d]+/, '').replace(/\s+/g, ' ').trim();
}

// Split text into logical records: a course line, plus the next few lines
// when the course line has no grade and no numbers (text pasted from a
// Workday grid often puts every cell on its own line).
function toLines(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\t/g, '  ').replace(/[  ]+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Parse transcript text.
 * Returns {
 *   terms: [{ term, year, label, courses: [{ courseId, code, title, grade, status }] }],
 *   credit: [{ courseId, code, title, kind }],
 *   unmatched: [{ code, title, label }],
 *   skipped: [{ courseId, code, title, label, reason }],
 *   repeats: [courseId],
 * }
 */
export function parseTranscript(text, data) {
  const courses = data.courses || {};
  const depts = new Set(Object.values(courses).map((c) => c.dept));
  const lines = toLines(text);

  let gradeFirst = false;
  let current = null; // current term
  let mode = 'institution'; // or 'transfer'
  let transferKind = 'transfer';

  const rows = []; // { courseId, code, title, grade, term, kind, inProgress, line }
  const unmatched = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Column headings tell us whether Grade comes before the credit columns.
    if (/\bgrade\b/i.test(line) && /\b(attempted|earned|units|credits?|hours|points)\b/i.test(line)) {
      const g = line.search(/\bgrade\b/i);
      const n = line.search(/\b(attempted|earned|units|credits?|hours)\b/i);
      gradeFirst = n >= 0 && g < n;
      continue;
    }

    // An unknown department counts only on a line that looks like a course
    // row (credit columns), so ids and addresses aren't read as courses.
    const looksLikeRow = (line.match(/\b\d{1,2}\.\d{1,3}\b/g) || []).length >= 2;
    const codes = findCodes(line, courses, depts).filter((c) => c.courseId || c.knownDept || looksLikeRow);
    const term = readTerm(line);

    if (!codes.length) {
      if (TOTALS.test(line)) continue;
      if (TRANSFER_HEAD.test(line)) {
        mode = 'transfer';
        transferKind = transferKindOf(line);
        if (term) current = term;
        continue;
      }
      if (INSTITUTION_HEAD.test(line)) { mode = 'institution'; continue; }
      if (term) { current = term; mode = 'institution'; }
      continue;
    }
    if (TOTALS.test(line)) continue;

    // A transfer line can name the outside course and the UR equivalent;
    // the one in the catalog wins.
    const code = codes.find((c) => c.courseId) || codes[0];
    let record = line;
    let tokens = line.slice(code.end).split(' ').filter(Boolean);
    const hasSignal = (toks) => toks.some((t) => NUMBER_TOKEN.test(t)) || !!pickGrade(toks, gradeFirst);
    if (!hasSignal(tokens) && !IN_PROGRESS_WORDS.test(line)) {
      for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
        const next = lines[j];
        if (findCodes(next, courses, depts).some((c) => c.courseId || c.knownDept)) break;
        if (TOTALS.test(next) || TRANSFER_HEAD.test(next) || INSTITUTION_HEAD.test(next)) break;
        record += ` ${next}`;
        tokens = tokens.concat(next.split(' ').filter(Boolean));
        i = j;
        if (hasSignal(next.split(' '))) break;
      }
    }

    const inlineTerm = readTerm(record.slice(code.end));
    const lineTerm = inlineTerm || current;
    // Drop a term printed in the row so its year and dates aren't read as columns.
    const termIdx = tokens.findIndex((t) => TERM_WORD.test(t));
    const gradeTokens = tokens.filter((t, k) => !(
      TERM_WORD.test(t) || /^\(?\d{1,2}\/\d{1,2}\/\d{4}/.test(t) || /^\d{4}$/.test(t)
      || (termIdx >= 0 && Math.abs(k - termIdx) <= 2 && /^(semester|term|session|quarter|[A-Z])$/i.test(t) && k > termIdx)
    ));
    const picked = pickGrade(gradeTokens, gradeFirst);
    const firstNum = gradeTokens.findIndex((t) => NUMBER_TOKEN.test(t));
    const titleEnd = Math.min(...[picked?.index, firstNum, gradeTokens.length].filter((x) => x != null && x >= 0));
    const title = cleanTitle(gradeTokens, titleEnd);
    const grade = normalizeGrade(picked?.grade);

    let kind = mode === 'transfer' ? transferKind : null;
    if (grade && TRANSFER_MARKS.has(grade)) kind = kind || 'transfer';

    if (!code.courseId) {
      unmatched.push({ code: code.code, title, label: kind ? creditLabel(kind) : (lineTerm?.label || 'No term') });
      continue;
    }
    rows.push({
      courseId: code.courseId,
      code: code.code,
      title: title || courses[code.courseId]?.title || '',
      grade,
      term: kind ? null : lineTerm,
      kind,
      inProgress: IN_PROGRESS_WORDS.test(record),
    });
  }

  return assemble(rows, unmatched, courses);
}

function creditLabel(kind) {
  return kind === 'ap' ? 'AP credit' : kind === 'ib' ? 'IB credit' : 'Transfer credit';
}

function assemble(rows, unmatched, courses) {
  const credit = [];
  const skipped = [];
  const byCourse = new Map(); // courseId -> row (latest attempt wins)
  const repeats = new Set();

  for (const r of rows) {
    if (r.kind) {
      if (!credit.some((c) => c.courseId === r.courseId)) {
        credit.push({ courseId: r.courseId, code: r.code, title: r.title, kind: r.kind });
      }
      continue;
    }
    if (!r.term) {
      unmatched.push({ code: r.code, title: r.title, label: 'No term found' });
      continue;
    }
    if (r.grade && SKIP_MARKS[r.grade]) {
      skipped.push({ courseId: r.courseId, code: r.code, title: r.title, label: r.term.label, reason: SKIP_MARKS[r.grade] });
      continue;
    }
    // Cross-listed codes are one class: key by the family.
    const family = listingsOf(courses, r.courseId).slice().sort()[0];
    const prev = byCourse.get(family);
    if (prev) {
      repeats.add(r.courseId);
      if (termKey(prev.term) > termKey(r.term)) continue;
    }
    byCourse.set(family, r);
  }

  // Credit also listed as a term course: keep it as credit.
  const creditIds = new Set(credit.flatMap((c) => listingsOf(courses, c.courseId)));
  const terms = new Map();
  for (const r of byCourse.values()) {
    if (creditIds.has(r.courseId)) continue;
    const key = termKey(r.term);
    if (!terms.has(key)) terms.set(key, { ...r.term, courses: [] });
    terms.get(key).courses.push(r);
  }

  const sorted = [...terms.entries()].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
  for (const t of sorted) {
    // A term with no final grades at all is the one in progress. In a graded
    // term, a course whose grade couldn't be read is still completed; the
    // student can type the grade in.
    const anyGraded = t.courses.some((c) => c.grade && !PENDING.has(c.grade));
    t.courses = t.courses.map((c) => {
      const pending = !c.grade || PENDING.has(c.grade);
      const status = c.inProgress || (pending && !anyGraded) ? 'in_progress' : 'completed';
      const grade = status === 'completed' && !pending && (LETTER_GRADES.has(c.grade) || MARKS.has(c.grade)) ? c.grade : null;
      return { courseId: c.courseId, code: c.code, title: c.title, grade, status };
    }).sort((a, b) => a.courseId.localeCompare(b.courseId, 'en'));
  }

  return { terms: sorted, credit, unmatched, skipped, repeats: [...repeats] };
}

export function countImported(parsed) {
  return parsed.terms.reduce((n, t) => n + t.courses.length, 0) + parsed.credit.length;
}

// ------------------------------------------------------------- plan apply ---

function makeSemester(term, year, i) {
  return {
    id: `${term}-${year}-${i}-${Math.random().toString(36).slice(2, 6)}`,
    term,
    label: `${TERM_LABEL[term]} ${year}`,
    courseIds: [],
  };
}

function nextRegularTerm({ term, year }) {
  return term === 'fall' ? { term: 'spring', year: year + 1 } : { term: 'fall', year };
}

function regularKey(sem) {
  const p = parseSemesterLabel(sem.label);
  return p ? termKey(p) : null;
}

// Re-anchor the plan's fall/spring semesters so the first one is the first
// term on the transcript, keeping as many semesters as before. Existing
// semesters with the same label keep their id and courses; ones outside the
// new range are kept only if they still hold courses.
function reanchor(plan, start) {
  const regular = plan.semesters.filter((s) => s.term !== 'summer');
  const count = Math.max(8, regular.length);
  const byLabel = new Map(plan.semesters.map((s) => [s.label, s]));
  const used = new Set();
  const out = [];
  let t = start;
  for (let i = 0; i < count; i++) {
    const label = `${TERM_LABEL[t.term]} ${t.year}`;
    const existing = byLabel.get(label);
    if (existing) { out.push(existing); used.add(existing.id); }
    else out.push(makeSemester(t.term, t.year, i));
    t = nextRegularTerm(t);
  }
  for (const s of plan.semesters) {
    if (used.has(s.id)) continue;
    if (s.courseIds.length) out.push(s);
  }
  out.sort((a, b) => semesterChronoKey(a) - semesterChronoKey(b));
  return { ...plan, semesters: out };
}

function ensureTerm(plan, t) {
  const label = `${TERM_LABEL[t.term]} ${t.year}`;
  if (plan.semesters.some((s) => s.label === label)) return plan;
  if (t.term === 'summer') return addSummerSemester(plan, t.year);
  let next = plan;
  for (let guard = 0; guard < 16 && !next.semesters.some((s) => s.label === label); guard++) {
    const before = next.semesters.length;
    next = addSemester(next);
    if (next.semesters.length === before) break;
  }
  if (!next.semesters.some((s) => s.label === label)) {
    // Falls between existing semesters (a gap year): insert it in order.
    next = {
      ...next,
      semesters: [...next.semesters, makeSemester(t.term, t.year, next.semesters.length)]
        .sort((a, b) => semesterChronoKey(a) - semesterChronoKey(b)),
    };
  }
  return next;
}

function withoutCourses(plan, ids) {
  if (!ids.size) return plan;
  const courseMeta = { ...(plan.courseMeta || {}) };
  for (const id of ids) delete courseMeta[id];
  return {
    ...plan,
    semesters: plan.semesters.map((s) => ({ ...s, courseIds: s.courseIds.filter((c) => !ids.has(c)) })),
    courseMeta,
  };
}

/**
 * Put parsed transcript courses on a plan.
 * options.replace: drop other planned (not completed / in-progress) courses
 * from the semesters the transcript covers. Default true.
 * Returns { plan, summary }.
 */
export function applyTranscript(plan, data, parsed, { replace = true } = {}) {
  const courses = data.courses || {};
  let p = {
    ...plan,
    semesters: plan.semesters.map((s) => ({ ...s, courseIds: [...s.courseIds] })),
    transfer: [...(plan.transfer || [])],
    courseMeta: { ...(plan.courseMeta || {}) },
  };
  const summary = { added: 0, credit: 0, removed: 0, reanchored: null, inProgress: 0 };

  // 1. Take every imported course (and its cross-listings) off the semesters.
  const importIds = new Set();
  for (const t of parsed.terms) for (const c of t.courses) listingsOf(courses, c.courseId).forEach((id) => importIds.add(id));
  for (const c of parsed.credit) listingsOf(courses, c.courseId).forEach((id) => importIds.add(id));
  const onSemesters = new Set(p.semesters.flatMap((s) => s.courseIds).filter((id) => importIds.has(id)));
  p = withoutCourses(p, onSemesters);
  // Term courses also leave the transfer list (the transcript says where they were taken).
  const termIds = new Set();
  for (const t of parsed.terms) for (const c of t.courses) listingsOf(courses, c.courseId).forEach((id) => termIds.add(id));
  p.transfer = p.transfer.filter((x) => !termIds.has(x.courseId) || (x.examIds || x.examId));

  // 2. Line the semesters up with the transcript.
  const regularTerms = parsed.terms.filter((t) => t.term !== 'summer');
  if (regularTerms.length) {
    const start = regularTerms[0];
    const first = p.semesters.find((s) => s.term !== 'summer');
    if (!first || regularKey(first) !== termKey(start)) {
      p = reanchor(p, start);
      summary.reanchored = `${TERM_LABEL[start.term]} ${start.year}`;
    }
  }
  for (const t of parsed.terms) p = ensureTerm(p, t);

  // 3. The transcript is the record for the terms it covers.
  if (replace) {
    const covered = new Set(parsed.terms.map((t) => `${TERM_LABEL[t.term]} ${t.year}`));
    const drop = new Set();
    for (const s of p.semesters) {
      if (!covered.has(s.label)) continue;
      for (const cid of s.courseIds) {
        const st = p.courseMeta[cid]?.status;
        if (st !== 'completed' && st !== 'in_progress') drop.add(cid);
      }
    }
    summary.removed = drop.size;
    p = withoutCourses(p, drop);
  }

  // 4. Place the courses with their status and grade, locked.
  for (const t of parsed.terms) {
    const label = `${TERM_LABEL[t.term]} ${t.year}`;
    const idx = p.semesters.findIndex((s) => s.label === label);
    if (idx < 0) continue;
    for (const c of t.courses) {
      p.semesters[idx] = { ...p.semesters[idx], courseIds: [...p.semesters[idx].courseIds, c.courseId] };
      const meta = { source: 'manual', locked: true, reason: null, status: c.status };
      if (c.grade) meta.grade = c.grade;
      p.courseMeta[c.courseId] = meta;
      summary.added += 1;
      if (c.status === 'in_progress') summary.inProgress += 1;
    }
  }

  // 5. AP, IB and transfer credit.
  for (const c of parsed.credit) {
    const family = new Set(listingsOf(courses, c.courseId));
    if (p.transfer.some((x) => family.has(x.courseId))) continue;
    p.transfer.push({ courseId: c.courseId, kind: c.kind });
    delete p.courseMeta[c.courseId];
    summary.credit += 1;
  }

  return { plan: { ...p, lastEdited: Date.now() }, summary };
}
