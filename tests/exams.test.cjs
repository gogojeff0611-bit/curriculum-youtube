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
const receipts = new Map(JSON.parse(fs.readFileSync(path.join(root, 'research/exam-bank/audit-receipts.json'), 'utf8')).results.map(r => [r.url, r]));

test('only the thirteen curated papers and their actual matching PDF receipts are published', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(data.records)), research.records);
  assert.equal(data.records.length, 13);
  assert.equal(new Set(data.records.map(r => r.id)).size, 13);
  const excluded = new Set(['B1-V01', 'B1-V04', 'B2-V01', 'B2-V03']);
  for (const record of data.records) {
    assert.equal(record.reviewStatus, 'usable-source-paper-and-key');
    assert.equal(excluded.has(record.sourceRecordId), false);
    assert.match(record.sourceRecordId, /^B[12]-V\d+$/);
    for (const [url, hash] of [[record.paperURL, record.paperSHA256], [record.answerURL, record.answerSHA256]]) {
      const receipt = receipts.get(url);
      assert.equal(receipt?.httpStatus, 200);
      assert.equal(receipt?.kind, 'pdf');
      assert.equal(receipt?.sha256, hash);
      assert.match(hash, /^[a-f0-9]{64}$/);
      assert.ok(new URL(url).hostname.endsWith('.edu.tw'));
    }
    assert.ok(record.publisherEvidenceURLs.length);
    assert.ok(record.publisherEvidenceURLs.every(url => receipts.get(url)?.httpStatus === 200));
    assert.equal(record.answerAIGenerated, false);
    assert.equal(record.hasFullExplanation, false);
    assert.equal(record.structuredQuestionsAvailable, false);
  }
});

test('original exam years and missing editions are never relabelled or borrowed', () => {
  assert.equal(data.records.filter(r => r.grade === 5).length, 7);
  assert.equal(data.records.filter(r => r.grade === 6).length, 6);
  assert.deepEqual([113, 114, 115].map(y => data.records.filter(r => r.sourceAcademicYear === y).length), [6, 6, 1]);
  for (const p of ['hanlin', 'nanyi']) assert.equal(data.records.filter(r => bank.matches(r, { p })).length, 0);
  assert.equal(data.records.filter(r => bank.matches(r, { s: 'sci' })).length, 0);
  for (const g of ['7', '8', '9']) assert.equal(data.records.filter(r => bank.matches(r, { g })).length, 0);
  assert.equal(data.records.filter(r => bank.matches(r, { g: '5', s: 'math', m: 'a', y: '115' })).length, 1);
  assert.ok(data.records.every(r => r.curriculumUnitIds.length === 0));
});

test('invalid and injected filters recover to valid selections without false matches', () => {
  const f = bank.normalizeFilters({ g: '105', p: '<script>', y: '2026', s: 'math', m: 'b', t: 'unit' });
  assert.equal(f.g, 'all'); assert.equal(f.p, 'all'); assert.equal(f.y, 'all');
  assert.equal(f.s, 'math'); assert.equal(f.m, 'b');
  assert.equal(data.records.filter(r => bank.matches(r, f)).length, 0);
  const midterm = data.records.filter(r => bank.matches(r, { t: 'midterm' }));
  const final = data.records.filter(r => bank.matches(r, { t: 'final' }));
  assert.equal(midterm.length + final.length, 13);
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
