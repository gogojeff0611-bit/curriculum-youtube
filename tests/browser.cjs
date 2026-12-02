const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const baseURL = process.env.BASE_URL || 'http://localhost:3000/';
const output = path.resolve(process.env.REPORT_DIR || 'test-results');
const executablePath = process.env.BROWSER_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
const data = JSON.parse(JSON.stringify(vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../curriculum-data.js'), 'utf8') + ';({CH,D,G,S})')));
const editionData = JSON.parse(JSON.stringify(vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../edition-data.js'), 'utf8') + ';EDITION_DATA')));
const K = 'yt108-progress-v1';
fs.mkdirSync(output, { recursive: true });

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  const results = [];
  let page;
  async function check(name, run, options = {}) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, reducedMotion: 'reduce', ...options });
    page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
    try {
      await page.goto(baseURL);
      await page.waitForSelector('.unit');
      await run(page, context);
      assert.deepEqual(errors, [], 'browser errors');
      console.log('PASS ' + name);
      results.push({ name, status: 'passed' });
    } catch (error) {
      await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
      results.push({ name, status: 'failed', error: error.message });
      throw error;
    } finally { await context.close(); }
  }
  try {
    await check('all 44 selections render all 221 units and 1,199 original video entries', async page => {
      let entries = 0, units = 0;
      for (const [grade, gradeLabel, subjects] of data.G) {
        await page.locator(`#g [data-value="${grade}"]`).click();
        for (const subject of subjects) {
          await page.locator(`#s [data-value="${subject}"]`).click();
          for (const semester of ['a', 'b']) {
            await page.locator(`#m [data-value="${semester}"]`).click();
            const course = data.D[`g${grade}${semester}-${subject}`];
            assert.equal(await page.locator('#course-title').textContent(), gradeLabel + data.S[subject]);
            assert.deepEqual(await page.locator('.unit-copy h3').allTextContents(), course.u.map(unit => unit[0]));
            const expected = course.u.flatMap((unit, ui) => course.c.flatMap((channel, ci) => (course.v[`${ui}-${ci}`] || []).map(video => ({
              href: 'https://www.youtube.com/watch?v=' + video[0], title: video[1], channel: data.CH[channel][0], duration: video[2]
            }))));
            const actual = await page.locator('.video a').evaluateAll(links => links.map(link => ({
              href: link.href, title: link.querySelector('.video-title').textContent, channel: link.closest('.channel').querySelector('h4').textContent,
              duration: link.querySelector('.video-meta > span:last-child').textContent
            })));
            assert.deepEqual(actual, expected);
            assert.equal(await page.locator('#watched-count').textContent(), '0');
            assert.equal(await page.locator('#completed-count').textContent(), '0');
            assert.equal(await page.locator('#g [aria-pressed="true"]').getAttribute('data-value'), grade);
            assert.equal(await page.locator('#s [aria-pressed="true"]').getAttribute('data-value'), subject);
            assert.equal(await page.locator('#m [aria-pressed="true"]').getAttribute('data-value'), semester);
            entries += actual.length;
            units += course.u.length;
          }
        }
      }
      assert.equal(entries, 1199);
      assert.equal(units, 221);
    });

    await check('legacy marks and selected view survive reload and new interactions', async page => {
      const legacy = { 'v:D79oV6kJLIs': true, 'u:g5a-math:0': true, 'v:unlisted-record': true, 'u:old-course:9': false };
      await page.evaluate(({ K, legacy }) => {
        localStorage.setItem(K, JSON.stringify(legacy));
        localStorage.setItem(K + '-view', JSON.stringify({ g: '5', s: 'math', m: 'a' }));
      }, { K, legacy });
      await page.reload();
      assert.equal(await page.locator('#course-title').textContent(), '小五數學');
      assert.equal(await page.locator('[data-k="v:D79oV6kJLIs"]').isChecked(), true);
      assert.equal(await page.locator('[data-k="u:g5a-math:0"]').isChecked(), true);
      assert.equal(await page.locator('#watched-count').textContent(), '1');
      assert.equal(await page.locator('#completed-count').textContent(), '1');
      await page.locator('[data-k="v:keU5X2kIiL0"]').check();
      assert.equal(await page.locator('#watched-count').textContent(), '2');
      assert.equal(await page.locator('details[open]').count(), 1, 'checkbox should preserve expansion');
      assert.equal(await page.locator('[data-k="v:keU5X2kIiL0"]').evaluate(el => el === document.activeElement), true, 'checkbox should keep focus');
      await page.reload();
      assert.equal(await page.locator('#watched-count').textContent(), '2');
      assert.equal(await page.locator('#completed-count').textContent(), '1');
      const saved = await page.evaluate(K => JSON.parse(localStorage.getItem(K)), K);
      assert.equal(saved['v:unlisted-record'], true);
      assert.equal(saved['u:old-course:9'], false);
      assert.equal(saved['v:keU5X2kIiL0'], true);
      await page.locator('[data-k="u:g5a-math:0"]').uncheck();
      assert.equal(await page.locator('#completed-count').textContent(), '0');
      assert.equal(await page.locator('#watched-count').textContent(), '2', 'unit checkbox must not change video marks');
      await page.locator('#m [data-value="b"]').click();
      await page.reload();
      assert.equal(await page.locator('#m [aria-pressed="true"]').getAttribute('data-value'), 'b');
      await page.locator('#m [data-value="a"]').click();
      assert.equal(await page.locator('#watched-count').textContent(), '2');
    });

    await check('collapse, keyboard operation, focus and continue learning work', async page => {
      await page.getByRole('button', { name: '全部展開', exact: true }).click();
      assert.equal(await page.locator('.unit details[open]').count(), 6);
      await page.getByRole('button', { name: '全部收合', exact: true }).click();
      assert.equal(await page.locator('.unit details[open]').count(), 0);
      const summary = page.locator('.unit summary').first();
      await summary.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.unit details[open]').count(), 1);
      await page.locator('#collapse-all').click();
      await page.locator('#continue-learning').click();
      assert.equal(await page.locator('.unit details[open]').count(), 1);
      assert.equal(await page.evaluate(() => document.activeElement.matches('.video a')), true);
      await page.locator('#g [data-value="6"]').click();
      assert.equal(await page.evaluate(() => document.activeElement.dataset.value), '6');
    });

    await check('progress reaches 100% from real marks and counts repeated IDs once overall', async page => {
      await page.locator('#expand-all').click();
      await page.locator('.video input').evaluateAll(inputs => {
        for (const input of inputs) { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); }
      });
      assert.equal(await page.locator('#progress-percent').textContent(), '100');
      assert.equal(await page.locator('#watched-count').textContent(), '44');
      assert.equal(await page.locator('#completed-count').textContent(), '0');
      assert.equal(await page.locator('#continue-learning span').textContent(), '回顧課程');
      assert.equal(await page.locator('#course-progress').getAttribute('aria-valuenow'), '100');
      await page.reload();
      assert.equal(await page.locator('#progress-percent').textContent(), '100');
      assert.match(await page.locator('#all-progress').textContent(), /44／1,190/);
    });

    await check('a repeated original YouTube ID shares its mark across courses without inflating the overall count', async page => {
      const firstAppearance = new Map();
      let repeated;
      for (const [key, course] of Object.entries(data.D)) {
        for (const video of Object.values(course.v).flat()) {
          if (firstAppearance.has(video[0]) && firstAppearance.get(video[0]) !== key) {
            repeated = { id: video[0], keys: [firstAppearance.get(video[0]), key] };
            break;
          }
          firstAppearance.set(video[0], key);
        }
        if (repeated) break;
      }
      assert.ok(repeated, 'use an actual repeated ID from the original curriculum');
      for (const [index, key] of repeated.keys.entries()) {
        const [, grade, semester, subject] = key.match(/^g(\d)([ab])-(.+)$/);
        await page.locator(`#g [data-value="${grade}"]`).click();
        await page.locator(`#s [data-value="${subject}"]`).click();
        await page.locator(`#m [data-value="${semester}"]`).click();
        await page.locator('#expand-all').click();
        const inputs = page.locator(`[data-k="v:${repeated.id}"]`);
        if (index === 0) await inputs.first().check();
        for (const input of await inputs.all()) assert.equal(await input.isChecked(), true);
        assert.equal(Number(await page.locator('#watched-count').textContent()), Object.values(data.D[key].v).flat().filter(video => video[0] === repeated.id).length);
        assert.match(await page.locator('#all-progress').textContent(), /1／1,190/);
      }
    });

    await check('cross-tab changes update progress without losing expansion or marks', async (page, context) => {
      const second = await context.newPage();
      await second.goto(baseURL);
      const firstKey = await page.locator('.video input').first().getAttribute('data-k');
      await second.locator('.video input').first().check();
      await page.waitForFunction(() => document.getElementById('watched-count').textContent === '1');
      assert.equal(await page.locator(`[data-k="${firstKey}"]`).isChecked(), true);
      await page.locator('.video input').nth(1).check();
      await second.waitForFunction(() => document.getElementById('watched-count').textContent === '2');
      assert.equal(await second.locator('.video input').nth(1).isChecked(), true);
      await second.close();
    });

    for (const invalid of ['null', '[]', '"invalid"', '{broken']) {
      await check('malformed legacy storage recovers: ' + invalid, async page => {
        await page.evaluate(({ K, invalid }) => {
          localStorage.setItem(K, invalid);
          localStorage.setItem(K + '-view', invalid);
        }, { K, invalid });
        await page.reload();
        assert.equal(await page.locator('#course-title').textContent(), '國一生物');
        await page.locator('.video input').first().check();
        assert.equal(await page.locator('#watched-count').textContent(), '1');
      });
    }

    await check('invalid stored filters recover safely', async page => {
      await page.evaluate(K => localStorage.setItem(K + '-view', JSON.stringify({ g: 'unknown', s: '<invalid>', m: null })), K);
      await page.reload();
      assert.equal(await page.locator('#course-title').textContent(), '國一生物');
      await page.evaluate(K => localStorage.setItem(K + '-view', JSON.stringify({ g: '9', s: 'bio', m: 'invalid' })), K);
      await page.reload();
      assert.equal(await page.locator('#course-title').textContent(), '國三數學');
      assert.equal(await page.locator('#m [aria-pressed="true"]').getAttribute('data-value'), 'a');
    });

    await check('storage denial keeps the course usable and shows an honest save warning', async page => {
      await page.addInitScript(() => {
        Storage.prototype.getItem = () => { throw new DOMException('Blocked', 'SecurityError'); };
        Storage.prototype.setItem = () => { throw new DOMException('Blocked', 'SecurityError'); };
      });
      await page.reload();
      assert.equal(await page.locator('#storage-warning').isVisible(), true);
      await page.locator('.video input').first().check();
      assert.equal(await page.locator('#watched-count').textContent(), '1');
      await page.locator('#m [data-value="b"]').click();
      await page.locator('#m [data-value="a"]').click();
      assert.equal(await page.locator('#watched-count').textContent(), '1');
    });

    await check('iPhone, iPad and desktop widths have no overflow and keep touch targets usable', async page => {
      for (const width of [320, 375, 390, 430, 768, 820, 1024, 1440]) {
        await page.setViewportSize({ width, height: 1100 });
        await page.locator('#g [data-value="9"]').click();
        await page.locator('#s [data-value="civ"]').click();
        await page.locator('#expand-all').click();
        const dimensions = await page.evaluate(() => ({
          width: innerWidth, scroll: document.documentElement.scrollWidth,
          smallFilters: [...document.querySelectorAll('.choice-grid button')].filter(el => el.getClientRects().length && el.getBoundingClientRect().height < 44).length,
          outside: [...document.querySelectorAll('.video, .unit, .progress-card, .filter-card, .channel-heading, .header-nav')].filter(el => {
            const rect = el.getBoundingClientRect();
            return rect.width && (rect.left < -1 || rect.right > innerWidth + 1);
          }).map(el => el.className)
        }));
        assert.ok(dimensions.scroll <= width, `${width}px overflow: ${JSON.stringify(dimensions)}`);
        assert.equal(dimensions.smallFilters, 0, `${width}px touch targets`);
        assert.deepEqual(dimensions.outside, [], `${width}px clipped cards`);
      }
    });

    await check('all twelve 115 Kangxuan categories render only the verified new curriculum and watch URLs', async page => {
      let units = 0, videos = 0;
      assert.equal(await page.locator('#edition-filters').isVisible(), false);
      for (const grade of ['5', '6']) {
        await page.locator(`#g [data-value="${grade}"]`).click();
        await page.locator('#e [data-value="115"]').click();
        await page.locator('#p [data-value="kangxuan"]').click();
        for (const subject of ['math', 'sci', 'soc']) {
          await page.locator(`#s [data-value="${subject}"]`).click();
          for (const semester of ['a', 'b']) {
            await page.locator(`#m [data-value="${semester}"]`).click();
            const record = editionData.courses[`115:kangxuan:g${grade}${semester}-${subject}`];
            assert.deepEqual(await page.locator('.unit-copy h3').allTextContents(), record.units.map(unit => unit.title));
            const actual = await page.locator('.video a').evaluateAll(links => links.map(link => link.href).sort());
            assert.deepEqual(actual, record.units.flatMap(unit => unit.videos.map(video => video.url)).sort());
            assert.equal(await page.locator('#watched-count').textContent(), '0');
            assert.match(await page.locator('#progress-scope').textContent(), /115 康軒/);
            assert.match(await page.locator('#edition-notice').textContent(), /115 學年度/);
            units += record.units.length; videos += actual.length;
          }
        }
      }
      assert.equal(units, 64);
      assert.ok(videos > 0);
    });

    await check('new publisher ledgers, legacy marks and selected edition survive switching and reload independently', async page => {
      const legacy = { 'v:D79oV6kJLIs': true, 'u:g5a-math:0': true, 'v:nzvsbWZLddc': true, custom: 'preserve' };
      await page.evaluate(({ K, legacy }) => {
        localStorage.setItem(K, JSON.stringify(legacy));
        localStorage.setItem(K + '-view', JSON.stringify({ g: '5', s: 'math', m: 'a' }));
        localStorage.setItem('yt108-progress-v2:115:hanlin', JSON.stringify({ 'v:nzvsbWZLddc': false }));
      }, { K, legacy });
      await page.reload();
      assert.equal(await page.locator('[data-k="v:D79oV6kJLIs"]').isChecked(), true);
      await page.locator('#e [data-value="115"]').click();
      assert.equal(await page.locator('[data-k="v:nzvsbWZLddc"]').isChecked(), false);
      const firstUnit = page.locator('.unit-completion input').first();
      assert.equal(await firstUnit.isChecked(), false);
      await page.locator('[data-k="v:nzvsbWZLddc"]').check();
      await firstUnit.check();
      assert.equal(await page.locator('#watched-count').textContent(), '1');
      assert.equal(await page.locator('#completed-count').textContent(), '1');
      await page.locator('#p [data-value="hanlin"]').click();
      assert.equal(await page.locator('#watched-count').textContent(), '0');
      await page.locator('#p [data-value="nanyi"]').click();
      assert.equal(await page.locator('#completed-count').textContent(), '0');
      await page.locator('#p [data-value="kangxuan"]').click();
      assert.equal(await page.locator('#watched-count').textContent(), '1');
      assert.equal(await page.locator('#completed-count').textContent(), '1');
      await page.reload();
      assert.equal(await page.locator('#e [aria-pressed="true"]').getAttribute('data-value'), '115');
      assert.equal(await page.locator('#watched-count').textContent(), '1');
      const saved = await page.evaluate(K => ({ legacy: JSON.parse(localStorage.getItem(K)), hanlin: JSON.parse(localStorage.getItem('yt108-progress-v2:115:hanlin')) }), K);
      assert.deepEqual(saved.legacy, legacy);
      assert.equal(saved.hanlin['v:nzvsbWZLddc'], false);
      await page.locator('#e [data-value="legacy"]').click();
      assert.equal(await page.locator('[data-k="v:D79oV6kJLIs"]').isChecked(), true);
      assert.equal(await page.locator('[data-k="u:g5a-math:0"]').isChecked(), true);
    });

    await check('new edition progress synchronizes across tabs without touching the legacy ledger', async (page, context) => {
      await page.locator('#g [data-value="5"]').click();
      await page.locator('#e [data-value="115"]').click();
      const second = await context.newPage();
      await second.goto(baseURL);
      await page.locator('.video input').first().check();
      await second.waitForFunction(() => document.getElementById('watched-count').textContent === '1');
      assert.equal(await second.locator('.video input').first().isChecked(), true);
      assert.equal(await page.evaluate(K => localStorage.getItem(K), K), null);
      await second.close();
    });

    await check('unpublished versions and unverified video gaps stay explicit with no invented progress', async page => {
      await page.locator('#g [data-value="5"]').click();
      await page.locator('#e [data-value="115"]').click();
      for (const publisher of ['hanlin', 'nanyi']) {
        await page.locator(`#p [data-value="${publisher}"]`).click();
        assert.match(await page.locator('.catalog-empty').textContent(), /資料建置中/);
        assert.equal(await page.locator('.video a').count(), 0);
        assert.equal(await page.locator('#progress-percent').textContent(), '—');
        assert.equal(await page.locator('#continue-learning').isDisabled(), true);
      }
      await page.locator('#p [data-value="kangxuan"]').click();
      await page.locator('#s [data-value="soc"]').click();
      await page.locator('#m [data-value="b"]').click();
      assert.equal(await page.locator('.unit').count(), 4);
      assert.equal(await page.locator('.video a').count(), 0);
      assert.equal(await page.locator('#progress-percent').textContent(), '—');
      assert.equal(await page.locator('#course-progress').getAttribute('aria-valuenow'), null);
      assert.match(await page.locator('.unit-state').first().textContent(), /資料建置中/);
      const references = page.locator('.unit-references').first();
      await references.locator('summary').click();
      assert.ok(await references.locator('a').count() >= 2);
      assert.match(await references.textContent(), /生產活動如何影響人們的生活/);
    });

    await check('primary publisher selectors and new curriculum cards fit all phone, tablet and desktop widths', async page => {
      await page.locator('#g [data-value="5"]').click();
      await page.locator('#e [data-value="115"]').click();
      await page.locator('#s [data-value="sci"]').click();
      await page.locator('#expand-all').click();
      for (const width of [320, 375, 390, 430, 768, 820, 1024, 1440]) {
        await page.setViewportSize({ width, height: 1100 });
        const result = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth > innerWidth,
          small: [...document.querySelectorAll('.choice-grid button')].filter(element => element.getClientRects().length && element.getBoundingClientRect().height < 44).length
        }));
        assert.equal(result.overflow, false, `${width}px edition overflow`);
        assert.equal(result.small, 0, `${width}px edition touch targets`);
      }
    });

    await check('deliverable screenshots show the new Kangxuan catalog with real zero-progress state', async page => {
      await page.locator('#g [data-value="5"]').click();
      await page.locator('#e [data-value="115"]').click();
      await page.screenshot({ path: path.join(output, 'desktop.png'), fullPage: true });
      for (const [name, width, height] of [['iphone', 390, 844], ['ipad', 820, 1180]]) {
        await page.setViewportSize({ width, height });
        await page.screenshot({ path: path.join(output, name + '.png'), fullPage: true });
      }
      await page.setViewportSize({ width: 1440, height: 1100 });
      await page.screenshot({ path: path.join(output, 'desktop-overview.png') });
      await page.locator('#courses').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(output, 'course-detail.png') });
    });
  } finally {
    fs.writeFileSync(path.join(output, 'browser-results.json'), JSON.stringify({ baseURL, browser: 'Chromium', results }, null, 2) + '\n');
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
