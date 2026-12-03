const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const baseURL = process.env.BASE_URL || 'http://localhost:3000/';
const examURL = new URL('exams.html', baseURL).href;
const output = path.resolve(process.env.REPORT_DIR || 'test-results');
const data = JSON.parse(JSON.stringify(vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../exam-bank-data.js'), 'utf8') + ';EXAM_BANK_DATA')));
const executablePath = process.env.BROWSER_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
fs.mkdirSync(output, { recursive: true });
const K = 'yt108-exams-v1';
(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  const results = [];
  async function check(name, run) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, reducedMotion: 'reduce' });
    // Test external-link interactions without relying on a school PDF download.
    await context.route(/^https:\/\/[^/]+\.edu\.tw\//, route => route.fulfill({ contentType: 'text/plain', body: 'External school source opened by test' }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    try {
      await page.goto(examURL);
      await page.waitForSelector('.exam-card');
      await run(page, context);
      assert.deepEqual(errors, []);
      results.push({ name, status: 'passed' }); console.log('PASS ' + name);
    } catch (error) {
      results.push({ name, status: 'failed', error: error.message });
      await page.screenshot({ path: path.join(output, 'exams-failure.png'), fullPage: true }).catch(() => {});
      throw error;
    } finally { await context.close(); }
  }
  const choose = (page, key, value) => page.locator(`#exam-${key} [data-value="${value}"]`).click();
  async function openFirst(page) {
    const popup = page.waitForEvent('popup');
    await page.locator('.exam-paper-link').first().click();
    const source = await popup; await source.close();
    await page.locator('[data-action="complete"]').first().waitFor({ state: 'visible' });
  }
  try {
    await check('all curated papers keep original years and exact school URLs, with answers initially hidden', async page => {
      assert.equal(await page.locator('.exam-card').count(), data.records.length);
      assert.deepEqual(await page.locator('.exam-paper-link').evaluateAll(a => a.map(x => x.href)), data.records.map(r => r.paperURL));
      assert.deepEqual(await page.locator('.exam-year').allTextContents(), data.records.map(r => `原卷 ${r.sourceAcademicYear} 學年度`));
      assert.equal(await page.locator('.exam-answer-link').count(), 0);
      for (const button of await page.locator('[data-action="complete"]').all()) assert.equal(await button.isDisabled(), true);
      assert.equal(await page.locator('[aria-current="page"]').textContent(), '考試題庫');
    });
    await check('opening then completing reveals the matching answer, persists on reload, and retry hides it', async page => {
      const legacy = { 'v:D79oV6kJLIs': true, 'u:g5a-math:0': true };
      await page.evaluate(({ legacy }) => {
        localStorage.setItem('yt108-progress-v1', JSON.stringify(legacy));
        localStorage.setItem('yt108-progress-v2:115:kangxuan', JSON.stringify({ 'v:preserved': true }));
      }, { legacy });
      await openFirst(page);
      assert.equal(await page.locator('.exam-answer-link').count(), 0);
      await page.locator('[data-action="complete"]').first().click();
      assert.equal(await page.locator('.exam-answer-link').count(), 1);
      assert.equal(await page.locator('.exam-answer-link').getAttribute('href'), data.records[0].answerURL);
      assert.equal(await page.locator('.exam-answer-link').evaluate(el => el === document.activeElement), true);
      await page.reload();
      assert.equal(await page.locator('.exam-answer-link').count(), 1);
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('yt108-progress-v1'))), legacy);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('yt108-progress-v2:115:kangxuan'))['v:preserved']), true);
      await page.locator('[data-action="retry"]').click();
      assert.equal(await page.locator('.exam-answer-link').count(), 0);
      assert.equal(await page.locator('[data-action="complete"]').first().isDisabled(), true);
      await page.reload();
      assert.equal(await page.locator('.exam-answer-link').count(), 0);
    });
    await check('filters isolate publishers, subjects, years and school levels; missing data stays explicit', async page => {
      for (const publisher of ['hanlin', 'nanyi']) {
        await choose(page, 'p', publisher);
        assert.equal(await page.locator('.exam-card').count(), data.records.filter(r => r.publisher === publisher).length);
        assert.equal(await page.locator('#exam-empty').isVisible(), false);
      }
      await page.locator('#exam-reset').click();
      await choose(page, 's', 'sci'); assert.equal(await page.locator('.exam-card').count(), data.records.filter(r => r.subject === 'science').length);
      await page.locator('#exam-reset').click();
      await choose(page, 'g', '7');
      assert.equal(await page.locator('.exam-card').count(), data.records.filter(r => r.grade === 7).length);
      assert.equal(await page.locator('#exam-empty').isVisible(), false);
      await page.selectOption('#exam-year', '113');
      assert.equal(await page.locator('.exam-card').count(), 0);
      assert.equal(await page.locator('#exam-empty').isVisible(), true);
      assert.doesNotMatch(await page.locator('#exam-count').textContent(), /已完成/);
      await page.locator('#exam-reset').click();
      await choose(page, 'g', '5');
      await page.selectOption('#exam-year', '115');
      assert.equal(await page.locator('.exam-card').count(), 1);
      assert.match(await page.locator('.exam-school').textContent(), /明義/);
      await page.reload(); assert.equal(await page.locator('.exam-card').count(), 1);
      await page.locator('#exam-reset').click();
      await choose(page, 'g', '6'); await choose(page, 'p', 'kangxuan'); await choose(page, 'm', 'b'); await choose(page, 's', 'soc');
      assert.equal(await page.locator('.exam-card').count(), 2);
      await choose(page, 't', 'final'); assert.equal(await page.locator('.exam-card').count(), 1);
    });
    await check('exam completion synchronizes across tabs and remains independent for each paper', async (page, context) => {
      const second = await context.newPage(); await second.goto(examURL);
      await openFirst(page);
      await page.locator('[data-action="complete"]').first().click();
      await second.waitForSelector('.exam-answer-link');
      assert.equal(await second.locator('.exam-answer-link').count(), 1);
      assert.equal(await second.locator('[data-action="complete"]').first().isDisabled(), true, 'next paper remains unopened');
      await second.locator('[data-action="retry"]').click();
      await page.waitForFunction(() => !document.querySelector('.exam-answer-link'));
      assert.equal(await page.evaluate(() => localStorage.getItem('yt108-progress-v1')), null);
      await second.close();
    });
    await check('junior-high rounds, merged subjects and full question supplements are labelled and filtered correctly', async page => {
      await choose(page, 'g', '8'); await choose(page, 'p', 'kangxuan'); await choose(page, 's', 'math');
      await choose(page, 'm', 'a'); await choose(page, 't', 'second');
      assert.equal(await page.locator('.exam-card').count(), 1);
      assert.match(await page.locator('.exam-card h3').textContent(), /^國二數學/);
      assert.match(await page.locator('.exam-card h3').textContent(), /第二次段考/);
      assert.equal(await page.locator('.exam-extra-paper-link').count(), 1, 'calculation questions in the blank answer sheet are available before completion');
      assert.equal(await page.locator('.exam-answer-link').count(), 0);
      await choose(page, 't', 'final');
      assert.ok((await page.locator('.exam-card h3').allTextContents()).every(title => title.includes('第三次')));
      const combined = data.records.find(r => r.grade === 8 && r.sourceRecordIds);
      for (const subject of ['his', 'geo', 'civ']) {
        await page.goto(examURL + `?g=8&p=${combined.publisher}&s=${subject}&m=${combined.semester}&y=${combined.sourceAcademicYear}`);
        assert.equal(await page.locator(`[data-exam-id="${combined.id}"]`).count(), 1);
      }
      const zip = data.records.find(r => r.paperFormat === 'ZIP');
      await page.goto(examURL + '?g=8&p=kangxuan&s=math&y=115');
      assert.match(await page.locator(`[data-exam-id="${zip.id}"] .exam-badges`).textContent(), /ZIP/);
      assert.match(await page.locator(`[data-exam-id="${zip.id}"]`).textContent(), /解壓/);
      assert.equal(await page.locator('.exam-answer-link').count(), 0);
      await openFirst(page); await page.locator('[data-action="complete"]').first().click();
      assert.match(await page.locator('.exam-answer').textContent(), /答案\/115181數a\.pdf/);
    });
    await check('appended publisher records preserve prior exam completion and unknown saved marks', async page => {
      const original = data.records[0];
      const saved = { [`${original.publisher}-${original.id}`]: { opened: true, completed: true }, 'future-safe-record': { opened: true, completed: true } };
      await page.evaluate(({ K, saved }) => localStorage.setItem(K, JSON.stringify(saved)), { K, saved });
      await page.reload();
      assert.equal(await page.locator(`[data-exam-id="${original.id}"] .exam-answer-link`).count(), 1);
      await choose(page, 'p', 'hanlin');
      assert.equal(await page.locator('.exam-answer-link').count(), 0);
      await openFirst(page); await page.locator('[data-action="complete"]').first().click();
      const after = await page.evaluate(K => JSON.parse(localStorage.getItem(K)), K);
      for (const [key, mark] of Object.entries(saved)) assert.deepEqual(after[key], mark);
      await choose(page, 'p', 'kangxuan');
      assert.equal(await page.locator(`[data-exam-id="${original.id}"] .exam-answer-link`).count(), 1);
    });
    await check('Chinese filters select the reviewed elementary papers and keep absent 115 material empty', async page => {
      await choose(page, 's', 'chi');
      assert.equal(await page.locator('.exam-card').count(), data.records.filter(r => r.subject === 'chinese').length);
      await choose(page, 'g', '5');
      assert.equal(await page.locator('.exam-card').count(), data.records.filter(r => r.subject === 'chinese' && r.grade === 5).length);
      assert.ok((await page.locator('.exam-card h3').allTextContents()).every(title => title.includes('國語')));
      await page.selectOption('#exam-year', '115');
      assert.equal(await page.locator('.exam-card').count(), 0);
      assert.equal(await page.locator('#exam-empty').isVisible(), true);
      await page.selectOption('#exam-year', '114'); await choose(page, 'g', '5'); await choose(page, 'm', 'b');
      assert.equal(await page.locator('.exam-card').count(), 2);
      await choose(page, 't', 'final');
      assert.equal(await page.locator('.exam-card').count(), 1);
      assert.equal(await page.locator('.exam-card').getAttribute('data-exam-id'), 'hses-114-g5b-chinese-assessment2');
      await page.locator('.exam-source summary').click();
      await openFirst(page); await page.locator('[data-action="complete"]').click();
      assert.match(await page.locator('.exam-answer').textContent(), /表頭誤印/);
      await page.screenshot({ path: path.join(output, 'exams-chinese-answer.png'), fullPage: true });
    });
    await check('junior-high Chinese, supplemental questions and Excel answers work with independent saved progress', async page => {
      const chinese = data.records.find(r => r.sourceRecordId === 'B6-V04');
      await page.goto(examURL + '?g=8&p=kangxuan&s=chi&m=a&y=114');
      const card = page.locator(`[data-exam-id="${chinese.id}"]`);
      assert.match(await page.locator('#exam-s [aria-pressed="true"]').textContent(), /國語.*國文/);
      assert.match(await card.locator('h3').textContent(), /國二國文/);
      assert.equal(await card.locator('.exam-extra-paper-link').count(), 1);
      assert.equal(await card.locator('.exam-answer-link').count(), 0);
      const questionPopup = page.waitForEvent('popup');
      await card.locator('.exam-extra-paper-link').click();
      await (await questionPopup).close();
      await card.locator('[data-action="complete"]:not([disabled])').waitFor();
      await card.locator('[data-action="complete"]').click();
      assert.equal(await card.locator('.exam-answer-link').getAttribute('href'), chinese.answerURL);
      const math = data.records.find(r => r.sourceRecordId === 'B7-V030');
      await page.goto(examURL + '?g=7&p=hanlin&s=math&y=115');
      const mathCard = page.locator(`[data-exam-id="${math.id}"]`);
      assert.equal(await mathCard.locator('.exam-answer-link').count(), 0);
      const paperPopup = page.waitForEvent('popup');
      await mathCard.locator('.exam-paper-link').click();
      await (await paperPopup).close();
      await mathCard.locator('[data-action="complete"]:not([disabled])').waitFor();
      await mathCard.locator('[data-action="complete"]').click();
      assert.match(await mathCard.locator('.exam-answer-link').textContent(), /XLSX/);
      assert.match(await mathCard.locator('.exam-answer').textContent(), /1～34/);
      const marks = await page.evaluate(K => JSON.parse(localStorage.getItem(K)), K);
      assert.equal(marks[chinese.publisher + '-' + chinese.id].completed, true);
      assert.equal(marks[math.publisher + '-' + math.id].completed, true);
      await page.reload();
      assert.equal(await mathCard.locator('.exam-answer-link').count(), 1);
      assert.equal(await page.evaluate(() => localStorage.getItem('yt108-progress-v1')), null);
      await page.screenshot({ path: path.join(output, 'exams-junior-high-answer.png'), fullPage: true });
    });
    await check('two-subject combined papers exclude civics and incomplete public points stay visible', async page => {
      const both = data.records.find(r => r.sourceRecordId === 'B8-V013');
      for (const subject of ['geo', 'his']) {
        await page.goto(examURL + '?g=9&p=kangxuan&s=' + subject + '&y=114');
        assert.equal(await page.locator(`[data-exam-id="${both.id}"]`).count(), 1);
      }
      await choose(page, 's', 'civ');
      assert.equal(await page.locator(`[data-exam-id="${both.id}"]`).count(), 0);
      await page.goto(examURL + '?g=8&p=kangxuan&s=chi&y=115');
      assert.equal(await page.locator('.exam-card').count(), 1);
      assert.match(await page.locator('.exam-card > .exam-file-note').textContent(), /94分.*6分.*未收錄/);
      assert.equal(await page.locator('.exam-answer-link').count(), 0);
    });
    await check('malformed records and denied storage keep exams usable with honest save status', async page => {
      for (const raw of ['null', '[]', '{broken', JSON.stringify({ ['kangxuan-' + data.records[0].id]: { completed: true } })]) {
        await page.evaluate(({ K, raw }) => localStorage.setItem(K, raw), { K, raw });
        await page.reload();
        assert.equal(await page.locator('.exam-card').count(), data.records.length);
        assert.equal(await page.locator('.exam-answer-link').count(), 0);
      }
      await page.addInitScript(() => {
        Object.defineProperty(Storage.prototype, 'getItem', { value() { throw new DOMException('Blocked', 'SecurityError'); } });
        Object.defineProperty(Storage.prototype, 'setItem', { value() { throw new DOMException('Blocked', 'SecurityError'); } });
      });
      await page.reload();
      await openFirst(page); await page.locator('[data-action="complete"]').first().click();
      assert.equal(await page.locator('.exam-answer-link').count(), 1);
      assert.equal(await page.locator('#exam-storage-warning').isVisible(), true);
    });
    await check('course entry transfers real filters and returning preserves existing course progress', async page => {
      await page.goto(baseURL);
      await page.locator('#g [data-value="5"]').click();
      await page.locator('#e [data-value="115"]').click();
      await page.locator('#s [data-value="math"]').click();
      await page.locator('.video input').first().check();
      const saved = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('yt108-progress'))));
      await page.locator('#exam-link').click();
      await page.waitForSelector('.exam-card');
      assert.equal(await page.locator('.exam-card').count(), 1);
      assert.match(page.url(), /y=115/);
      assert.equal(await page.locator('#exam-p [aria-pressed="true"]').getAttribute('data-value'), 'kangxuan');
      await page.getByRole('link', { name: '探索課程', exact: true }).click();
      await page.waitForSelector('.video');
      assert.equal(await page.locator('#watched-count').textContent(), '1');
      const returned = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('yt108-progress'))));
      assert.deepEqual(returned, saved);
    });
    await check('warm exam layouts fit phone, tablet and desktop widths with readable targets and screenshots', async page => {
      for (const width of [320, 375, 390, 430, 768, 820, 1024, 1440]) {
        await page.setViewportSize({ width, height: 1100 });
        const layout = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > innerWidth,
          short: [...document.querySelectorAll('.exam-choices button,.exam-action')].filter(el => el.getClientRects().length && el.getBoundingClientRect().height < 44).length
        }));
        assert.equal(layout.overflow, false, `${width}px overflow`);
        assert.equal(layout.short, 0, `${width}px small touch target`);
      }
      await page.screenshot({ path: path.join(output, 'exams-desktop-overview.png') });
      await choose(page, 'g', '8'); await page.selectOption('#exam-year', '115');
      for (const [name, width, height] of [['iphone', 390, 844], ['ipad', 820, 1180]]) {
        await page.setViewportSize({ width, height });
        await page.screenshot({ path: path.join(output, `exams-${name}.png`), fullPage: true });
      }
      await page.setViewportSize({ width: 1440, height: 1100 });
      await openFirst(page); await page.locator('[data-action="complete"]').first().click();
      await page.locator('.exam-card').first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(output, 'exams-answer.png') });
    });
  } finally {
    fs.writeFileSync(path.join(output, 'exams-browser-results.json'), JSON.stringify({ baseURL: examURL, browser: 'Chromium', results }, null, 2));
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
