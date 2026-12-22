// Registry of every rule the engine can flag. Each violation carries a ruleId
// pointing here, so the UI (and tests) can always show *which* policy a
// violation came from and where that policy is documented.

export const RULES = {
  PREREQ_ORDER: {
    title: 'Prerequisite ordering',
    text: 'A course has to come after its prerequisites, not before them or in the same semester.',
  },
  PREREQ_UNVERIFIED: {
    title: 'Unverified prerequisite',
    text: 'This prerequisite comes from the department\'s sequence description, not a stated prerequisite. Check with the department.',
  },
  OFFERING_TERM: {
    title: 'Offering term',
    text: 'The course didn\'t run in this term in the recent schedules we have from the Registrar (CDCS). Offerings can change from year to year.',
  },
  OFFERING_INACTIVE: {
    title: 'Not offered recently',
    text: 'The course has had no sections in the Registrar\'s schedules (CDCS) for the last few academic years. It may have been dropped or renumbered.',
  },
  OFFERING_UNVERIFIED: {
    title: 'Offering unverified',
    text: 'We have no schedule data for this course, so its term can\'t be checked.',
  },
  LOAD_MIN: {
    title: 'Under full-time load',
    text: 'Fewer than 12 credit hours in a fall or spring semester is below full time.',
  },
  LOAD_MAX: {
    title: 'Credit overload',
    text: 'More than 18 credit hours in a semester requires College approval.',
  },
  DUPLICATE_COURSE: {
    title: 'Duplicate course',
    text: 'The same course appears more than once in the plan, including when two department codes are cross-listed as one class.',
  },
  EQUIV_CONFLICT: {
    title: 'Equivalent-path conflict',
    text: 'These courses are alternative paths to the same requirement, so a plan can follow only one of them.',
  },
  OVERLAP_MAJOR_MAJOR: {
    title: 'Double-major overlap cap',
    text: 'Two majors may share at most 3 courses (some majors restrict this to 2). Exempt foundational courses do not count.',
  },
  OVERLAP_MAJOR_MINOR: {
    title: 'Major/minor overlap cap',
    text: 'A major and a minor may share at most 2 courses. Exempt foundational courses do not count.',
  },
  OVERLAP_MINOR_MINOR: {
    title: 'Minor/minor overlap cap',
    text: 'Two minors may share at most 2 courses. Exempt foundational courses do not count.',
  },
  OVERLAP_CLUSTER_PROGRAM: {
    title: 'Cluster/program overlap cap',
    text: 'A cluster may share at most 1 course with any major or minor.',
  },
  CLUSTER_UNIQUE_TWO: {
    title: 'Cluster uniqueness',
    text: 'At least 2 of the 3 courses in a cluster can\'t be used toward any major, minor or other cluster.',
  },
  CLUSTER_DIVISION: {
    title: 'Cluster division',
    text: "Each cluster must be in a division other than the major's (engineering majors: humanities or social sciences).",
  },
  CLUSTER_DIVISION_DISTINCT: {
    title: 'Distinct cluster divisions',
    text: 'When two clusters are required, they must cover both divisions outside the major.',
  },
  CLUSTER_OWN_DEPT: {
    title: "Own department's cluster",
    text: "A student may not use a cluster from their own major's department.",
  },
  CLUSTER_SHARED_DEPT: {
    title: 'Clusters sharing a department',
    text: 'Two clusters that share the same home department may not both be used, even across divisions.',
  },
  CLUSTER_COURSE_REUSE: {
    title: 'Course in two clusters',
    text: 'No course may be used to satisfy two different clusters.',
  },
  CLUSTER_WRTG: {
    title: 'WRTG 105 in a cluster',
    text: 'WRTG 105 (and variants 105A/105B/105E) can never count toward a cluster.',
  },
  CLUSTER_APIB: {
    title: 'AP/IB credit in a cluster',
    text: 'AP/IB credit can never satisfy a cluster requirement.',
  },
  CLUSTER_TRANSFER: {
    title: 'Transfer credit in a cluster',
    text: 'Transfer credit generally cannot satisfy cluster requirements (study-abroad exceptions require department approval).',
  },
  DEPT_20_CAP: {
    title: 'Department course cap',
    text: 'No more than 20 courses from a single department may count toward the degree.',
  },
  TOTAL_CREDITS: {
    title: 'Total credit hours',
    text: 'The standard degree requires 128 credit hours; double-degree programs require 136; some Hajim majors require more.',
  },
  PWR_REQUIRED: {
    title: 'Primary Writing Requirement',
    text: 'Complete WRTG 105, WRTG 105E, or both WRTG 105A and 105B with a grade of C or better.',
  },
  PWR_TRANSFER: {
    title: 'PWR via transfer credit',
    text: 'WRTG 105 listed as AP, IB or transfer credit may not satisfy the Primary Writing Requirement. Confirm with the College.',
  },
  ULW_REQUIRED: {
    title: 'Upper-level writing',
    text: "Each major carries its own upper-level writing requirement, separate from WRTG 105.",
  },
  PROGRAM_NEEDS_DATA: {
    title: 'Requirements not loaded',
    text: 'This program\'s requirements haven\'t been entered yet, so progress can\'t be checked. The program card links to the official page.',
  },
  CLUSTER_PARTIAL_PARSE: {
    title: 'Cluster partially parsed',
    text: 'This cluster has an unusual requirement format. The course list is complete, but the completion rule shown is approximate. Check the official listing.',
  },
  PROGRAM_TOTAL_COURSES: {
    title: 'Program course total',
    text: 'This program requires a minimum total number of courses.',
  },
  PROGRAM_MIN_DEPT: {
    title: 'Departmental designation minimum',
    text: 'This program requires a minimum number of its courses to carry specific department designations.',
  },
  PROGRAM_MAX_100: {
    title: '100-level cap',
    text: 'This program caps how many 100-level courses may count.',
  },
  AP_IB_MAJOR_EXCLUDED: {
    title: 'AP/IB credit excluded from this major',
    text: 'This program gives only general credit for AP and IB scores, so AP and IB courses never count toward its major or minor requirements.',
  },
  HOME_INSTITUTION_MIN: {
    title: 'Transfer share of the major',
    text: 'UR courses must fulfill at least half of the requirements in this concentration (courses in allied fields are exempt).',
  },
  MAJOR_GPA_MIN: {
    title: 'Major GPA below minimum',
    text: 'Students must maintain a grade point average of at least 2.0 in the courses submitted for the major (UR Undergraduate Bulletin, probation rules). Some programs leave out allied-field courses. Grades are student-entered and unofficial.',
  },
  CUMULATIVE_GPA_MIN: {
    title: 'Cumulative GPA below 2.0',
    text: 'An overall (cumulative) grade point average of at least 2.0 is required to stay in good academic standing (UR Undergraduate Bulletin, probation rules). Grades are student-entered and unofficial.',
  },
  GRADE_NO_CREDIT: {
    title: 'No credit earned',
    text: 'Failing grades (E, XE, F, XF) and the marks W and I earn no credit, so the course does not count toward requirements or total credit hours (UR Undergraduate Bulletin grading system).',
  },
  UNVERIFIED_COURSE_DATA: {
    title: 'Unverified course data',
    text: 'This course isn\'t in the schedules we have, so its credits and terms are assumed.',
  },
};

export function ruleInfo(ruleId) {
  return RULES[ruleId] || { title: ruleId, text: '' };
}
