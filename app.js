/* global CH, D, TAGS, G, S */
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
  const expandedCourses = new Map();
  const allVideoIds = [...new Set(Object.values(D).flatMap(course => Object.values(course.v).flatMap(videos => videos.map(video => video[0]))))];
  const $ = id => document.getElementById(id);
  const esc = text => String(text).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const courseKey = () => `g${st.g}${st.m}-${st.s}`;
  const currentCourse = () => D[courseKey()] || { u: [], c: [], v: {} };
  const watched = id => Boolean(done['v:' + id]);
  const unitDone = index => Boolean(done[`u:${courseKey()}:${index}`]);
  function unitVideos(course, index) {
    return course.c.flatMap((channel, channelIndex) => course.v[`${index}-${channelIndex}`] || []);
  }
  function openUnits() {
    const key = courseKey();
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
  function renderVideo(video, channelName) {
    const [id, title, duration, tag] = video;
    return `<div class="video${watched(id) ? ' seen' : ''}">
      <a href="https://www.youtube.com/watch?v=${esc(id)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(title)}，${esc(channelName)}（在 YouTube 新分頁開啟）">
        <span class="video-link-line"><span class="video-play">${icon('play')}</span><span class="video-title">${esc(title)}</span><svg class="icon external-icon" aria-hidden="true"><use href="#i-external"/></svg></span>
        <span class="video-meta"><span class="tag tag-${tag}">${esc(TAGS[tag])}</span><span>${duration ? icon('clock') + esc(duration) : ''}</span></span>
      </a>
      <label class="watched-control"><input type="checkbox" data-k="v:${esc(id)}" ${watched(id) ? 'checked' : ''} aria-label="已看：${esc(title)}"><span>已看</span></label>
    </div>`;
  }
  function renderUnit(course, unit, index) {
    const complete = unitDone(index);
    const unitKey = `u:${courseKey()}:${index}`;
    const channels = course.c.map((channel, channelIndex) => {
      const videos = course.v[`${index}-${channelIndex}`] || [];
      // Preserve the original empty-channel behavior and all original links.
      if (!videos.length && course.c.length > 4) return '';
      const [name, description] = CH[channel];
      return `<section class="channel" aria-label="${esc(name)}">
        <div class="channel-heading"><span class="channel-avatar" aria-hidden="true">${esc([...name][0])}</span><div><h4>${esc(name)}</h4><p>${esc(description)}</p></div></div>
        ${videos.length ? videos.map(video => renderVideo(video, name)).join('') : '<div class="empty-channel">尚無獨立片</div>'}
      </section>`;
    }).join('');
    return `<article class="unit${complete ? ' is-complete' : ''}" data-unit-index="${index}">
      <label class="unit-completion" title="標記單元完成"><input type="checkbox" data-k="${unitKey}" ${complete ? 'checked' : ''} aria-label="完成第 ${index + 1} 單元：${esc(unit[0])}">${icon('check')}</label>
      <details data-unit-index="${index}" ${openUnits().has(index) ? 'open' : ''}>
        <summary><div class="unit-copy"><span class="unit-number">第 ${index + 1} 單元</span><h3>${esc(unit[0])}</h3><p>${esc(unit[1])}</p></div><div class="unit-summary-meta"><span class="unit-seen"></span><span class="unit-state">${complete ? '已完成' : '待學習'}</span></div><span class="unit-chevron">${icon('chevron')}</span></summary>
        <div class="channels">${channels}</div>
      </details>
    </article>`;
  }
  function updateProgress() {
    const course = currentCourse();
    const videos = Object.values(course.v).flat();
    const seen = videos.filter(video => watched(video[0])).length;
    const completed = course.u.filter((unit, index) => unitDone(index)).length;
    const percent = videos.length ? Math.round(seen / videos.length * 100) : 0;
    $('watched-count').textContent = seen;
    $('video-total').textContent = `／${videos.length} 支`;
    $('completed-count').textContent = completed;
    $('unit-total').textContent = `／${course.u.length} 個`;
    $('progress-percent').textContent = percent;
    $('course-progress').setAttribute('aria-valuenow', percent);
    $('course-progress').setAttribute('aria-valuetext', `已看 ${seen}／${videos.length} 支影片，${percent}%`);
    $('course-progress-fill').style.width = `${videos.length ? seen / videos.length * 100 : 0}%`;
    const grade = G.find(item => item[0] === st.g);
    $('progress-scope').textContent = `${grade[1]}・${S[st.s]}・${st.m === 'a' ? '上' : '下'}學期`;
    $('all-progress').textContent = `全部課程累計已看 ${allVideoIds.filter(watched).length}／${allVideoIds.length.toLocaleString('zh-TW')} 支`;
    $('continue-learning').querySelector('span').textContent = seen === videos.length && videos.length ? '回顧課程' : seen ? '繼續學習' : '開始學習';
    $('continue-learning').disabled = !videos.length;
    for (const article of $('list').querySelectorAll('.unit')) {
      const index = Number(article.dataset.unitIndex);
      const unitV = unitVideos(course, index);
      const complete = unitDone(index);
      article.classList.toggle('is-complete', complete);
      article.querySelector('.unit-state').textContent = complete ? '已完成' : '待學習';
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
    writeRecord(K + '-view', st);
    renderChoices('g', G.map(item => [item[0], item[1]]), st.g);
    renderChoices('s', grade[2].map(subject => [subject, S[subject]]), st.s);
    renderChoices('m', [['a', '上學期'], ['b', '下學期']], st.m);
    const course = currentCourse();
    $('course-title').textContent = `${grade[1]}${S[st.s]}`;
    $('sum').textContent = `${st.m === 'a' ? '上' : '下'}學期・${course.u.length} 個單元・${course.c.length} 個頻道・${Object.values(course.v).flat().length} 支影片`;
    $('list').innerHTML = course.u.map((unit, index) => renderUnit(course, unit, index)).join('');
    // Details toggle events may be queued after a filter changes: bind to this course.
    const expanded = openUnits();
    for (const details of $('list').querySelectorAll('details')) {
      details.addEventListener('toggle', () => {
        const index = Number(details.dataset.unitIndex);
        if (details.open) expanded.add(index); else expanded.delete(index);
      });
    }
    updateProgress();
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
    if (storageAvailable) done = { ...done, ...readRecord(K) };
    done[input.dataset.k] = input.checked;
    writeRecord(K, done);
    updateProgress();
  });
  for (const [id, open] of [['expand-all', true], ['collapse-all', false]]) {
    $(id).addEventListener('click', () => {
      const expanded = openUnits();
      for (const details of $('list').querySelectorAll('details')) {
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
    if (event.key === K || event.key === null) { done = readRecord(K); updateProgress(); }
  });
  renderCourse();
})();
