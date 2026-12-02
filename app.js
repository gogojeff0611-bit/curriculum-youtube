/* global CH, D, TAGS, G, S, CurriculumCatalog, EDITION_DATA */
(() => {
  'use strict';

  // Keep the original storage schema: v:<YouTube ID>, u:<course key>:<unit index>.
  const K = 'yt108-progress-v1';
  const DEFAULT_VIEW = { g: '7', m: 'a', s: 'bio' };
  let storageAvailable = true;
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  function readRecord(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return {};
      const value = JSON.parse(raw);
      return isRecord(value) ? value : {};
    } catch { return {}; }
  }
  let done = readRecord(K);
  let st = { ...DEFAULT_VIEW, ...readRecord(K + '-view') };
  let editionChoice = CurriculumCatalog.normalizeChoice(readRecord(CurriculumCatalog.VIEW_KEY));
  let activeStorageKey = K;
  const progressCache = new Map([[K, done]]);
  const expandedCourses = new Map();
  const allVideoIds = [...new Set(Object.values(D).flatMap(course => Object.values(course.v).flatMap(videos => videos.map(video => video[0]))))];
  const $ = id => document.getElementById(id);
  const esc = text => String(text).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const courseKey = () => `g${st.g}${st.m}-${st.s}`;
  const isEdition = () => CurriculumCatalog.isEdition(st, editionChoice);
  const currentCourse = () => isEdition() ? CurriculumCatalog.course(st, editionChoice) : D[courseKey()] || { u: [], c: [], v: {} };
  const watched = id => Boolean(done['v:' + id]);
  const unitStorageKey = index => CurriculumCatalog.unitKey(st, editionChoice, currentCourse().units?.[index], index);
  const unitDone = index => Boolean(done[unitStorageKey(index)]);
  const publisherName = () => CurriculumCatalog.publishers.find(([id]) => id === editionChoice.publisher)[1];
  function activateProgress() {
    const key = CurriculumCatalog.storageKey(st, editionChoice);
    if (key === activeStorageKey) return;
    progressCache.set(activeStorageKey, done);
    done = progressCache.has(key) ? progressCache.get(key) : readRecord(key);
    activeStorageKey = key;
  }
  function unitVideos(course, index) {
    return course.c.flatMap((channel, channelIndex) => course.v[`${index}-${channelIndex}`] || []);
  }
  function openUnits() {
    const key = CurriculumCatalog.scope(st, editionChoice);
    if (!expandedCourses.has(key)) expandedCourses.set(key, new Set([0]));
    return expandedCourses.get(key);
  }
  function writeRecord(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      storageAvailable = true;
    } catch { storageAvailable = false; }
    $('storage-warning').hidden = storageAvailable;
  }
  function normalizeView() {
    let grade = G.find(item => item[0] === st.g);
    if (!grade) { st = { ...DEFAULT_VIEW }; grade = G.find(item => item[0] === st.g); }
    if (!['a', 'b'].includes(st.m)) st.m = 'a';
    if (!grade[2].includes(st.s)) st.s = grade[2][0];
    return grade;
  }
  function renderChoices(id, options, selected) {
    const group = $(id);
    const signature = JSON.stringify(options);
    // Reuse buttons so choosing a filter keeps keyboard focus on that button.
    if (group.dataset.options !== signature) {
      group.innerHTML = options.map(([value, label]) => `<button type="button" data-value="${esc(value)}" aria-pressed="false">${esc(label)}</button>`).join('');
      group.dataset.options = signature;
    }
    for (const button of group.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.value === selected));
  }
  function renderVideo(video, channelName, unitRecord) {
    const [id, title, duration, tag] = video;
    const record = unitRecord?.videos.find(item => item.id === id);
    const mappedSections = record ? unitRecord.sections.filter(section => record.sectionIds.includes(section.id)).map(section => section.title).join('、') : '';
    const mapping = record ? `<span class="video-mapping">對應小節：${esc(mappedSections)}${record.uploadDate ? `<br>原影片上傳：${esc(record.uploadDate.slice(0, 10))}` : ''}</span>` : '';
    return `<div class="video${watched(id) ? ' seen' : ''}">
      <a href="https://www.youtube.com/watch?v=${esc(id)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(title)}，${esc(channelName)}（在 YouTube 新分頁開啟）">
        <span class="video-link-line"><span class="video-play">${icon('play')}</span><span class="video-title">${esc(title)}</span><svg class="icon external-icon" aria-hidden="true"><use href="#i-external"/></svg></span>
        <span class="video-meta"><span class="tag tag-${tag}">${esc(TAGS[tag])}</span><span>${duration ? icon('clock') + esc(duration) : ''}</span></span>
        ${mapping}
      </a>
      <label class="watched-control"><input type="checkbox" data-k="v:${esc(id)}" ${watched(id) ? 'checked' : ''} aria-label="已看：${esc(title)}"><span>已看</span></label>
    </div>`;
  }
  function renderUnit(course, unit, index) {
    const complete = unitDone(index);
    const unitKey = unitStorageKey(index);
    const record = course.units?.[index];
    const available = record?.videos.length || 0;
    const channels = course.c.map((channel, channelIndex) => {
      const videos = course.v[`${index}-${channelIndex}`] || [];
      // Preserve the original empty-channel behavior and all original links.
      if (!videos.length && (course.edition || course.c.length > 4)) return '';
      const [name, description] = (course.channels || CH)[channel];
      return `<section class="channel" aria-label="${esc(name)}">
        <div class="channel-heading"><span class="channel-avatar" aria-hidden="true">${esc([...name][0])}</span><div><h4>${esc(name)}</h4><p>${esc(description)}</p></div></div>
        ${videos.length ? videos.map(video => renderVideo(video, name, record)).join('') : '<div class="empty-channel">尚無獨立片</div>'}
      </section>`;
    }).join('');
    const status = record ? `<span class="unit-edition-status">115 ${esc(publisherName())}・單元已核對${available ? `・${available} 支已核對影片` : '・影片資料建置中'}</span>` : '';
    const references = record ? `<details class="unit-references"><summary>對應小節與查證來源</summary><ol>${record.sections.map(section => `<li>${esc(section.title)}<span class="section-status">${record.videos.some(video => video.sectionIds.includes(section.id)) ? '已有對應影片' : '影片資料建置中'}</span></li>`).join('')}</ol><ul>${record.sourceIds.map(id => EDITION_DATA.sources[id]).map(source => `<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.title)}</a></li>`).join('')}</ul></details>` : '';
    const pending = record && !available ? '<p class="empty-channel">此單元的影片資料建置中，完成查證後會陸續上架。</p>' : '';
    return `<article class="unit${complete ? ' is-complete' : ''}" data-unit-index="${index}">
      <label class="unit-completion" title="標記單元完成"><input type="checkbox" data-k="${unitKey}" ${complete ? 'checked' : ''} aria-label="完成第 ${index + 1} 單元：${esc(unit[0])}">${icon('check')}</label>
      <details data-unit-index="${index}" ${openUnits().has(index) ? 'open' : ''}>
        <summary><div class="unit-copy"><span class="unit-number">第 ${index + 1} 單元</span><h3>${esc(unit[0])}</h3><p>${esc(unit[1])}</p>${status}</div><div class="unit-summary-meta"><span class="unit-seen"></span><span class="unit-state">${complete ? '已完成' : '待學習'}</span></div><span class="unit-chevron">${icon('chevron')}</span></summary>
        <div class="channels">${channels}${pending}</div>
        ${references}
      </details>
    </article>`;
  }
  function updateProgress() {
    const course = currentCourse();
    const videos = Object.values(course.v).flat();
    const seen = videos.filter(video => watched(video[0])).length;
    const completed = course.u.filter((unit, index) => unitDone(index)).length;
    const percent = videos.length ? Math.round(seen / videos.length * 100) : null;
    $('watched-count').textContent = seen;
    $('video-total').textContent = `／${videos.length} 支`;
    $('completed-count').textContent = completed;
    $('unit-total').textContent = `／${course.u.length} 個`;
    $('progress-percent').textContent = percent ?? '—';
    if (percent === null) $('course-progress').removeAttribute('aria-valuenow');
    else $('course-progress').setAttribute('aria-valuenow', percent);
    $('course-progress').setAttribute('aria-valuetext', percent === null ? '尚無已上架影片，資料建置中' : `已看 ${seen}／${videos.length} 支影片，${percent}%`);
    $('course-progress-fill').style.width = `${videos.length ? seen / videos.length * 100 : 0}%`;
    const grade = G.find(item => item[0] === st.g);
    $('progress-scope').textContent = `${grade[1]}・${S[st.s]}・${st.m === 'a' ? '上' : '下'}學期${isEdition() ? `・115 ${publisherName()}` : ''}`;
    const ids = isEdition() ? CurriculumCatalog.videoIds(editionChoice) : allVideoIds;
    $('all-progress').textContent = `${isEdition() ? `115 ${publisherName()}累計` : '全部課程累計'}已看 ${ids.filter(watched).length}／${ids.length.toLocaleString('zh-TW')} 支`;
    $('continue-learning').querySelector('span').textContent = seen === videos.length && videos.length ? '回顧課程' : seen ? '繼續學習' : '開始學習';
    $('continue-learning').disabled = !videos.length;
    for (const article of $('list').querySelectorAll('.unit')) {
      const index = Number(article.dataset.unitIndex);
      const unitV = unitVideos(course, index);
      const complete = unitDone(index);
      article.classList.toggle('is-complete', complete);
      article.querySelector('.unit-state').textContent = complete ? '已完成' : course.edition && !unitV.length ? '資料建置中' : '待學習';
      article.querySelector('.unit-seen').textContent = `已看 ${unitV.filter(video => watched(video[0])).length}／${unitV.length} 支`;
    }
    // A YouTube ID can occur in more than one unit; keep every occurrence in sync.
    for (const input of $('list').querySelectorAll('input[data-k]')) {
      input.checked = Boolean(done[input.dataset.k]);
      input.closest('.video')?.classList.toggle('seen', input.checked);
    }
  }
  function renderCourse() {
    const grade = normalizeView();
    activateProgress();
    writeRecord(K + '-view', st);
    renderChoices('g', G.map(item => [item[0], item[1]]), st.g);
    renderChoices('s', grade[2].map(subject => [subject, S[subject]]), st.s);
    renderChoices('m', [['a', '上學期'], ['b', '下學期']], st.m);
    $('edition-filters').hidden = !CurriculumCatalog.isPrimary(st.g);
    $('publisher-field').hidden = !isEdition();
    renderChoices('e', [['legacy', '原有資料'], ['115', '115 學年度']], editionChoice.year);
    renderChoices('p', CurriculumCatalog.publishers, editionChoice.publisher);
    $('edition-filter-note').textContent = isEdition() ? '115 學年度（2026–2027）・不同出版社分開記錄進度。' : '原有課程與已看紀錄完整保留；可切換至 115 學年度。';
    const course = currentCourse();
    $('course-title').textContent = `${grade[1]}${S[st.s]}`;
    $('sum').textContent = `${st.m === 'a' ? '上' : '下'}學期・${course.u.length} 個單元・${course.c.length} 個頻道・${Object.values(course.v).flat().length} 支影片`;
    const examSubject = ({ bio: 'sci', chem: 'sci', geo: 'sci', geog: 'geo' })[st.s] || st.s;
    $('exam-link').href = 'exams.html?' + new URLSearchParams({ g: st.g, s: examSubject, m: st.m, p: isEdition() ? editionChoice.publisher : 'all', y: isEdition() ? editionChoice.year : 'all' });
    $('edition-notice').hidden = !isEdition();
    if (isEdition()) {
      const ready = course.units.filter(unit => unit.videos.length).length;
      $('edition-notice').innerHTML = `<strong>115 學年度・${esc(publisherName())}版</strong><p>${course.u.length ? `${course.u.length} 個單元已依公開課程計畫核對，${ready} 個單元已有經核對影片。影片以內容對應課程小節，保留原始標題與上傳日期；其餘影片資料建置中。` : '資料建置中：尚未取得可上架的版本資料。'}</p>`;
    }
    $('list').innerHTML = course.u.length ? course.u.map((unit, index) => renderUnit(course, unit, index)).join('') : '<div class="catalog-empty"><h3>資料建置中</h3><p>課程與直接觀看影片完成查證後，會分批上架。你可以先切換至「原有資料」繼續學習，既有勾選紀錄會保留。</p></div>';
    $('expand-all').disabled = $('collapse-all').disabled = !course.u.length;
    // Details toggle events may be queued after a filter changes: bind to this course.
    const expanded = openUnits();
    for (const details of $('list').querySelectorAll('.unit > details')) {
      details.addEventListener('toggle', () => {
        const index = Number(details.dataset.unitIndex);
        if (details.open) expanded.add(index); else expanded.delete(index);
      });
    }
    updateProgress();
  }

  for (const [group, property] of [['e', 'year'], ['p', 'publisher']]) {
    $(group).addEventListener('click', event => {
      const button = event.target.closest('button[data-value]');
      if (!button) return;
      editionChoice[property] = button.dataset.value;
      writeRecord(CurriculumCatalog.VIEW_KEY, editionChoice);
      renderCourse();
    });
  }

  for (const [group, property] of [['g', 'g'], ['s', 's'], ['m', 'm']]) {
    $(group).addEventListener('click', event => {
      const button = event.target.closest('button[data-value]');
      if (!button) return;
      st[property] = button.dataset.value;
      renderCourse();
    });
  }
  $('list').addEventListener('change', event => {
    const input = event.target;
    if (!input.matches('input[data-k]')) return;
    // Merge saved records first to preserve marks made in another open tab.
    if (storageAvailable) done = { ...done, ...readRecord(activeStorageKey) };
    done[input.dataset.k] = input.checked;
    writeRecord(activeStorageKey, done);
    progressCache.set(activeStorageKey, done);
    updateProgress();
  });
  for (const [id, open] of [['expand-all', true], ['collapse-all', false]]) {
    $(id).addEventListener('click', () => {
      const expanded = openUnits();
      for (const details of $('list').querySelectorAll('.unit > details')) {
        details.open = open;
        const index = Number(details.dataset.unitIndex);
        if (open) expanded.add(index); else expanded.delete(index);
      }
    });
  }
  $('continue-learning').addEventListener('click', () => {
    const course = currentCourse();
    let index = course.u.findIndex((unit, unitIndex) => unitVideos(course, unitIndex).some(video => !watched(video[0])));
    if (index < 0) index = 0;
    const article = $('list').querySelector(`.unit[data-unit-index="${index}"]`);
    if (!article) return;
    article.querySelector('details').open = true;
    openUnits().add(index);
    const video = [...article.querySelectorAll('.video')].find(item => !item.querySelector('input').checked) || article.querySelector('.video');
    const target = video?.querySelector('a') || article.querySelector('summary');
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  });
  window.addEventListener('storage', event => {
    if (event.key === null) progressCache.clear();
    else progressCache.delete(event.key);
    if (event.key === activeStorageKey || event.key === null) { done = readRecord(activeStorageKey); updateProgress(); }
  });
  renderCourse();
})();
