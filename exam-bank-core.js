/* global EXAM_BANK_DATA */
const ExamBank = (() => {
  'use strict';
  const STORAGE_KEY = 'yt108-exams-v1';
  const options = {
    g: [['all', '全部'], ['5', '小五'], ['6', '小六'], ['7', '國一'], ['8', '國二'], ['9', '國三']],
    p: [['all', '全部'], ['kangxuan', '康軒'], ['hanlin', '翰林'], ['nanyi', '南一']],
    s: [['all', '全部'], ['chi', '國語／國文'], ['math', '數學'], ['sci', '自然'], ['soc', '社會'], ['his', '歷史'], ['geo', '地理'], ['civ', '公民']],
    m: [['all', '全部'], ['a', '上學期'], ['b', '下學期']],
    y: [['all', '不限年份'], ['115', '115 學年度'], ['114', '114 學年度'], ['113', '113 學年度']],
    t: [['all', '全部'], ['unit', '單元練習'], ['midterm', '期中／第一次'], ['second', '第二次（三次制）'], ['final', '期末／最後一次']]
  };
  const subjects = { chi: 'chinese', math: 'math', sci: 'science', soc: 'social', his: 'history', geo: 'geography', civ: 'civics' };
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  function normalizeFilters(input = {}) {
    return Object.fromEntries(Object.entries(options).map(([key, choices]) => [key,
      choices.some(([value]) => value === input[key]) ? input[key] : 'all']));
  }
  function period(record) {
    if (record.examType === 'midterm') return 'midterm';
    if (record.examType === 'unit') return 'unit';
    if (record.examRound && record.assessmentsPerSemester) {
      if (record.examRound === record.assessmentsPerSemester) return 'final';
      return record.examRound === 2 ? 'second' : 'midterm';
    }
    return record.examLabel.includes('第二次') ? 'final' : 'midterm';
  }
  function matches(record, filters) {
    const f = normalizeFilters(filters);
    return (f.g === 'all' || String(record.grade) === f.g)
      && (f.p === 'all' || record.publisher === f.p)
      && (f.s === 'all' || record.subject === subjects[f.s]
        || record.includedSubjects?.includes(subjects[f.s])
        || (f.s === 'soc' && ['history', 'geography', 'civics'].includes(record.subject)))
      && (f.m === 'all' || record.semester === f.m)
      && (f.y === 'all' || String(record.sourceAcademicYear) === f.y)
      && (f.t === 'all' || period(record) === f.t);
  }
  function normalizeMarks(input) {
    const output = Object.create(null);
    if (!isRecord(input)) return output;
    for (const [id, value] of Object.entries(input)) {
      if (!/^[a-z0-9][a-z0-9-]{0,100}$/.test(id) || !isRecord(value)) continue;
      output[id] = { opened: value.opened === true, completed: value.opened === true && value.completed === true };
    }
    return output;
  }
  const progressKey = record => `${record.publisher}-${record.id}`;
  return { STORAGE_KEY, options, normalizeFilters, normalizeMarks, matches, period, progressKey };
})();
