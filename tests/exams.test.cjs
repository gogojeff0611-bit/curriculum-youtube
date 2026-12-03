const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'exam-bank-data.js'), 'utf8');
const core = fs.readFileSync(path.join(root, 'exam-bank-core.js'), 'utf8');
const { data, bank } = vm.runInNewContext(source + '\n' + core + ';({data:EXAM_BANK_DATA,bank:ExamBank})');
const research = JSON.parse(fs.readFileSync(path.join(root, 'research/exam-bank/usable-catalog.json'), 'utf8'));
const verification = JSON.parse(fs.readFileSync(path.join(root, 'research/exam-bank/verification.json'), 'utf8'));
const original = JSON.parse(fs.readFileSync(path.join(root, 'tests/exam-bank-original-records.json'), 'utf8'));
const previous = JSON.parse(fs.readFileSync(path.join(root, 'tests/exam-bank-pre-batches6-8-records.json'), 'utf8'));
const receipts = new Map(JSON.parse(fs.readFileSync(path.join(root, 'research/exam-bank/audit-receipts.json'), 'utf8')).results.map(r => [r.url, r]));

test('only approved papers and their actual matching original-file receipts are published', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(data.records)), research.records);
  assert.equal(data.records.length, verification.counts.total);
  assert.equal(new Set(data.records.map(r => r.id)).size, data.records.length);
  assert.deepEqual(Array.from(data.records).flatMap(r => Array.from(r.sourceRecordIds || [r.sourceRecordId])).sort(), [...verification.acceptedSourceRecordIds].sort());
  const excluded = new Set(verification.excludedSourceRecordIds);
  for (const record of data.records) {
    assert.equal(record.reviewStatus, 'usable-source-paper-and-key');
    for (const id of record.sourceRecordIds || [record.sourceRecordId]) {
      assert.equal(excluded.has(id), false);
      assert.match(id, /^B[1-8]-V\d+$/);
    }
    for (const [url, hash, format] of [[record.paperURL, record.paperSHA256, record.paperFormat], [record.answerURL, record.answerSHA256, record.answerFormat]]) {
      const receipt = receipts.get(url);
      assert.equal(receipt?.httpStatus, 200);
      assert.equal(receipt?.curlExitCode, 0);
      assert.equal(receipt?.kind, format.toLowerCase());
      assert.equal(receipt?.sha256, hash);
      assert.match(hash, /^[a-f0-9]{64}$/);
      assert.ok(new URL(url).hostname.endsWith('.edu.tw'));
    }
    assert.ok(record.publisherEvidenceURLs.length);
    assert.ok(record.publisherEvidenceURLs.every(url => receipts.get(url)?.httpStatus === 200));
    assert.equal(record.answerAIGenerated, false);
    assert.equal(record.hasFullExplanation, false);
    assert.equal(record.structuredQuestionsAvailable, false);
    for (const file of [...(record.additionalPaperFiles || []), ...(record.additionalAnswerFiles || [])]) {
      assert.equal(receipts.get(file.url)?.httpStatus, 200);
      assert.equal(receipts.get(file.url)?.sha256, file.sha256);
    }
  }
});

test('archive members and merged social papers identify real distinct question files without duplicate cards', () => {
  const members = JSON.parse(fs.readFileSync(path.join(root, 'research/exam-bank/audit-receipts.json'), 'utf8')).archiveMembers || [];
  const fingerprints = new Set();
  for (const r of data.records) {
    const fingerprint = r.paperContentSHA256 || r.paperSHA256;
    assert.equal(fingerprints.has(fingerprint), false, r.id);
    fingerprints.add(fingerprint);
    if (r.paperFormat === 'ZIP') for (const role of ['paper', 'answer']) {
      const member = members.find(m => m.archiveURL === r[role + 'URL'] && m.memberPath === r[role + 'ArchivePath']);
      assert.equal(member?.sha256, r[role + 'ContentSHA256']);
      assert.equal(member?.kind, 'pdf');
      assert.ok(r[role + 'LocationNote']);
    }
    if (r.sourceRecordIds) assert.ok(r.subject === 'social' && [2, 3].includes(r.includedSubjects.length));
  }
});

test('all original records, URLs, years and stable progress IDs survive the appended catalog', () => {
  for (const record of original.records) assert.deepEqual(JSON.parse(JSON.stringify(data.records.find(r => r.id === record.id))), record);
  assert.equal(data.records.filter(r => bank.matches(r, { g: '5', p: 'hanlin', s: 'sci', y: '113' })).length, 3);
  assert.equal(data.records.filter(r => bank.matches(r, { g: '5', p: 'nanyi', s: 'sci', y: '114' })).length, 1);
  for (const g of ['7', '9']) assert.ok(data.records.filter(r => bank.matches(r, { g })).length > 0);
  assert.equal(data.records.filter(r => bank.matches(r, { g: '5', s: 'math', m: 'a', y: '115' })).length, 1);
  assert.ok(data.records.every(r => r.curriculumUnitIds.length === 0));
});

test('invalid and injected filters recover to valid selections without false matches', () => {
  const f = bank.normalizeFilters({ g: '105', p: '<script>', y: '2026', s: 'math', m: 'b', t: 'unit' });
  assert.equal(f.g, 'all'); assert.equal(f.p, 'all'); assert.equal(f.y, 'all');
  assert.equal(f.s, 'math'); assert.equal(f.m, 'b');
  assert.equal(data.records.filter(r => bank.matches(r, f)).length, 0);
  const midterm = data.records.filter(r => bank.matches(r, { t: 'midterm' }));
  const second = data.records.filter(r => bank.matches(r, { t: 'second' }));
  const final = data.records.filter(r => bank.matches(r, { t: 'final' }));
  assert.equal(midterm.length + second.length + final.length, data.records.length);
});

test('three-assessment schools keep the second exam separate from the final and combined papers remain discoverable', () => {
  const r = { grade: 8, subject: 'social', includedSubjects: ['history', 'geography', 'civics'], examRound: 2, assessmentsPerSemester: 3 };
  assert.equal(bank.matches(r, { t: 'second', s: 'geo', g: '8' }), true);
  assert.equal(bank.matches(r, { t: 'final' }), false);
  assert.equal(bank.matches(r, { s: 'sci' }), false);
  assert.equal(bank.period({ ...r, examRound: 3 }), 'final');
  assert.equal(bank.period({ ...r, assessmentsPerSemester: 2 }), 'final');
  assert.equal(bank.matches({ ...r, subject: 'geography', includedSubjects: [] }, { s: 'soc' }), true);
});

test('Chinese papers retain their verified years and publishers while known mismatched or incomplete files are excluded', () => {
  const papers = Array.from(data.records).filter(r => r.grade <= 6 && bank.matches(r, { s: 'chi' }));
  assert.equal(papers.length, 11);
  assert.ok(papers.every(r => r.subject === 'chinese' && [113, 114].includes(r.sourceAcademicYear)));
  assert.deepEqual(papers.filter(r => r.publisher === 'hanlin').map(r => r.sourceRecordId), ['B5-V02', 'B5-V04', 'B5-V06', 'B5-V08', 'B5-V09', 'B5-V13', 'B5-V15']);
  for (const id of ['B5-V07', 'B5-V10', 'B5-V11', 'B5-V14', 'B5-V16']) assert.ok(!data.records.some(r => r.sourceRecordId === id));
  assert.equal(data.records.filter(r => bank.matches(r, { g: '5', s: 'chi', y: '115' })).length, 0);
  assert.equal(bank.period(data.records.find(r => r.sourceRecordId === 'B4-V01')), 'second');
  assert.equal(bank.period(data.records.find(r => r.sourceRecordId === 'B4-V02')), 'final');
});

test('every previously deployed paper and progress identity remains unchanged after batches six to eight', () => {
  assert.equal(previous.records.length, 74);
  for (const record of previous.records) {
    const current = data.records.find(r => r.id === record.id);
    assert.deepEqual(JSON.parse(JSON.stringify(current)), record);
    assert.equal(bank.progressKey(current), bank.progressKey(record));
  }
  for (const batch of [6, 7, 8]) {
    const review = JSON.parse(fs.readFileSync(path.join(root, `research/exam-bank/batch${batch}-review.json`), 'utf8'));
    assert.equal(review.acceptedSourceRecords + review.heldSourceRecords, review.inputRecords);
    assert.equal(review.acceptedSourceRecords - review.mergedDuplicateEntries, review.acceptedPapers);
    const published = Array.from(data.records).flatMap(r => Array.from(r.sourceRecordIds || [r.sourceRecordId]));
    for (const id of review.acceptedSourceRecordIds) assert.ok(published.includes(id), id);
    for (const id of review.heldSourceRecordIds) assert.ok(!published.includes(id), id);
  }
});

test('real junior-high combined subjects, partial public papers and original office files remain accurately described', () => {
  const both = data.records.find(r => r.sourceRecordId === 'B8-V013');
  assert.equal(bank.matches(both, { g: '9', s: 'geo' }), true);
  assert.equal(bank.matches(both, { g: '9', s: 'his' }), true);
  assert.equal(bank.matches(both, { s: 'civ' }), false);
  assert.equal(bank.matches(both, { s: 'soc' }), true);
  for (const format of ['DOC', 'DOCX', 'XLSX', 'ZIP']) {
    assert.ok(data.records.some(r => r.paperFormat === format || r.answerFormat === format), format);
  }
  const worksheet = data.records.find(r => r.sourceRecordId === 'B7-V011');
  assert.equal(worksheet.additionalPaperFiles.length, 1);
  assert.equal(worksheet.additionalAnswerFiles.length, 1);
  assert.notEqual(worksheet.additionalPaperFiles[0].url, worksheet.additionalAnswerFiles[0].url);
  for (const r of data.records.filter(r => r.publishedPaperPoints === 94)) {
    assert.match(r.paperLocationNote, /94分.*6分.*未收錄/);
    assert.equal(r.hasFullExplanation, false);
  }
  assert.equal(bank.period(data.records.find(r => r.sourceRecordId === 'B8-V007')), 'final');
  assert.equal(data.records.find(r => r.sourceRecordId === 'B8-V025').assessmentsPerSemester, null);
  assert.equal(bank.period(data.records.find(r => r.sourceRecordId === 'B8-V025')), 'midterm');
});

test('exam storage is isolated and completion requires a genuine opened-paper mark', () => {
  assert.equal(bank.STORAGE_KEY, 'yt108-exams-v1');
  assert.ok(!bank.STORAGE_KEY.startsWith('yt108-progress'));
  assert.notEqual(bank.progressKey({ publisher: 'kangxuan', id: 'same-paper' }), bank.progressKey({ publisher: 'hanlin', id: 'same-paper' }));
  for (const malformed of [null, [], 'invalid']) assert.equal(Object.keys(bank.normalizeMarks(malformed)).length, 0);
  const marks = bank.normalizeMarks(JSON.parse('{"safe-id":{"opened":true,"completed":true},"unopened-id":{"completed":true},"__proto__":{"opened":true,"completed":true}}'));
  assert.equal(marks['safe-id'].completed, true);
  assert.equal(marks['unopened-id'].completed, false);
  assert.equal(Object.hasOwn(marks, '__proto__'), false);
  assert.equal(Object.getPrototypeOf(marks), null);
});
