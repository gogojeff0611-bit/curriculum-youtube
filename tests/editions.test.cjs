const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../edition-data.js'), 'utf8');
const core = fs.readFileSync(path.join(__dirname, '../catalog-core.js'), 'utf8');
const { data, catalog } = vm.runInNewContext(source + '\n' + core + ';({data:EDITION_DATA,catalog:CurriculumCatalog})');
const audit = JSON.parse(fs.readFileSync(path.join(__dirname, '../research/youtube-oembed-audit.json'), 'utf8'));
const receipts = new Map(audit.results.map(result => [result.id, result]));

test('legacy progress keys remain unchanged and all publisher/year ledgers are independent', () => {
  const view = { g: '5', m: 'a', s: 'math' };
  const legacy = { year: 'legacy', publisher: 'kangxuan' };
  assert.equal(catalog.storageKey(view, legacy), 'yt108-progress-v1');
  assert.equal(catalog.unitKey(view, legacy, undefined, 0), 'u:g5a-math:0');
  const keys = ['kangxuan', 'hanlin', 'nanyi'].map(publisher => catalog.storageKey(view, { year: '115', publisher }));
  assert.equal(new Set(keys).size, 3);
  assert.ok(keys.every(key => key !== 'yt108-progress-v1' && key.includes('115')));
  assert.equal(catalog.storageKey({ ...view, g: '7' }, { year: '115', publisher: 'hanlin' }), 'yt108-progress-v1');
});

test('edition unit progress follows stable IDs when units change position', () => {
  const view = { g: '5', m: 'a', s: 'math' }, choice = { year: '115', publisher: 'kangxuan' };
  const unit = data.courses['115:kangxuan:g5a-math'].units[0];
  assert.equal(catalog.unitKey(view, choice, unit, 0), catalog.unitKey(view, choice, unit, 7));
});

test('all twelve Kangxuan course categories carry explicit 115-year primary evidence', () => {
  for (const grade of ['5', '6']) for (const semester of ['a', 'b']) for (const subject of ['math', 'sci', 'soc']) {
    const course = data.courses[`115:kangxuan:g${grade}${semester}-${subject}`];
    assert.ok(course);
    assert.equal(course.academicYear, 115);
    assert.equal(course.publisher, 'kangxuan');
    assert.equal(course.grade, grade);
    assert.equal(course.semester, semester);
    assert.equal(course.subject, subject);
    assert.ok(course.units.length > 0);
    const ids = new Set();
    for (const unit of course.units) {
      assert.ok(unit.id && !ids.has(unit.id)); ids.add(unit.id);
      assert.equal(unit.status, 'verified-outline');
      assert.ok(unit.title && unit.sections.length);
      assert.ok(unit.sourceIds.some(id => {
        const source = data.sources[id];
        return source.kind === 'school-plan' && source.academicYear === 115 && source.grade === grade && source.subject === subject && source.publisher === 'kangxuan';
      }));
      for (const id of unit.sourceIds) assert.ok(data.sources[id]?.url.startsWith('https://'));
    }
  }
});

test('every new video is a verified direct watch URL with exact YouTube metadata and a verified subsection mapping', () => {
  let videos = 0;
  for (const course of Object.values(data.courses)) for (const unit of course.units) {
    const sections = new Set(unit.sections.map(section => section.id));
    assert.equal(sections.size, unit.sections.length);
    for (const video of unit.videos) {
      assert.match(video.id, /^[\w-]{11}$/);
      assert.equal(video.url, `https://www.youtube.com/watch?v=${video.id}`);
      assert.ok(video.sectionIds.length && video.sectionIds.every(id => sections.has(id)));
      assert.ok(video.contentEvidenceURL?.startsWith('https://'));
      assert.equal(video.mappingStatus, 'verified-subsection');
      const receipt = receipts.get(video.id);
      assert.equal(receipt?.status, 'verified');
      assert.equal(receipt.httpStatus, 200);
      assert.equal(video.title, receipt.metadata.title);
      assert.equal(video.channel, receipt.metadata.channel);
      assert.equal(video.channelURL, receipt.metadata.channelURL);
      assert.equal(video.metadataCheckedAt, receipt.checkedAt);
      videos++;
    }
  }
  assert.ok(videos > 0, 'publish an actual verified batch');
});

test('unavailable publishers show an empty course without borrowing legacy or Kangxuan data', () => {
  const view = { g: '5', m: 'a', s: 'math' };
  for (const publisher of ['hanlin', 'nanyi']) {
    const course = catalog.course(view, { year: '115', publisher });
    assert.equal(course.u.length, 0);
    assert.equal(Object.values(course.v).flat().length, 0);
    assert.equal(catalog.videoIds({ publisher }).length, 0);
  }
});
