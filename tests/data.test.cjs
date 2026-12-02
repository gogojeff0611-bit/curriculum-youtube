const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const baseline = require('./original-data-manifest.json');
const source = fs.readFileSync(path.join(__dirname, '../curriculum-data.js'), 'utf8');
const data = vm.runInNewContext(source + ';({CH,COL,D,TAGS,G,S})');

test('every original curriculum value, title, channel, duration and YouTube ID is unchanged', () => {
  for (const [key, expected] of Object.entries(baseline.hashes)) {
    const actual = crypto.createHash('sha256').update(JSON.stringify(data[key])).digest('hex');
    assert.equal(actual, expected, key + ' differs from original commit ' + baseline.originalCommit);
  }
});

test('all 44 grade/semester/subject combinations retain their data', () => {
  let combinations = 0;
  for (const [grade, , subjects] of data.G) {
    for (const subject of subjects) for (const semester of ['a', 'b']) {
      assert.ok(data.D[`g${grade}${semester}-${subject}`]);
      combinations++;
    }
  }
  assert.equal(combinations, baseline.counts.datasets);
  assert.equal(Object.keys(data.D).length, combinations);
});

test('every video is assigned to a real unit and original channel', () => {
  const ids = new Set();
  let units = 0, entries = 0;
  for (const course of Object.values(data.D)) {
    units += course.u.length;
    for (const [slot, videos] of Object.entries(course.v)) {
      const [unitIndex, channelIndex] = slot.split('-').map(Number);
      assert.ok(course.u[unitIndex]);
      assert.ok(data.CH[course.c[channelIndex]]);
      for (const [id, title, duration, tag] of videos) {
        assert.match(id, /^[\w-]{11}$/);
        assert.ok(title);
        // Some original records have no duration; retain that absence without inventing one.
        assert.match(duration, /^(?:\d+:\d{2}(?::\d{2})?)?$/);
        assert.ok(data.TAGS[tag]);
        ids.add(id);
        entries++;
      }
    }
  }
  assert.equal(units, baseline.counts.units);
  assert.equal(entries, baseline.counts.videoEntries);
  assert.equal(ids.size, baseline.counts.uniqueVideos);
});
