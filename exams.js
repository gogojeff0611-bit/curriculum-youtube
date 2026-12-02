/* global EXAM_BANK_DATA, ExamBank */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const records = EXAM_BANK_DATA.records;
  const ids = new Set(records.map(record => record.id));
  const byId = new Map(records.map(record => [record.id, record]));
  let filters = ExamBank.normalizeFilters(Object.fromEntries(new URLSearchParams(location.search)));
  let storageAvailable = true;
  let marks = readMarks();
  const markFor = record => marks[ExamBank.progressKey(record)] || {};
  function readMarks() {
    try { return ExamBank.normalizeMarks(JSON.parse(localStorage.getItem(ExamBank.STORAGE_KEY) || '{}')); }
    catch { return Object.create(null); }
  }
  // Detect unavailable storage without creating or touching a course progress key.
  try { localStorage.getItem(ExamBank.STORAGE_KEY); } catch { storageAvailable = false; }
  function writeMark(id, value) {
    if (!ids.has(id)) return;
    if (storageAvailable) marks = { ...marks, ...readMarks() };
    marks[ExamBank.progressKey(byId.get(id))] = value;
    try { localStorage.setItem(ExamBank.STORAGE_KEY, JSON.stringify(marks)); storageAvailable = true; }
    catch { storageAvailable = false; }
  }
  function card(record) {
    const id = esc(record.id);
    const mark = markFor(record);
    const state = mark.completed ? '已完成練習' : mark.opened ? '練習中' : '尚未練習';
    const grade = ExamBank.options.g.find(([value]) => value === String(record.grade))[1];
    const title = `${grade}${record.subjectName}・${record.semesterName}・${record.examLabel}`;
    const paperFormat = esc(record.paperFormat);
    const answerFormat = esc(record.answerFormat);
    const answer = mark.completed ? `<section class="exam-answer" aria-label="${esc(title)}的參考解答">
      <h4>${icon('check')}練習完成，看看解答</h4>
      <p>${esc(record.explanationStatus)}。可對照校方解答，找出需要再練習的地方。</p>
      ${record.answerLocationNote ? `<p class="exam-file-note">${esc(record.answerLocationNote)}</p>` : ''}
      <a id="answer-${id}" class="exam-action primary exam-answer-link" href="${esc(record.answerURL)}" target="_blank" rel="noopener noreferrer" aria-label="查看校方解答：${esc(record.title)}（${answerFormat}，新分頁開啟）">查看校方解答 ${answerFormat} ${icon('external')}</a>
      ${(record.additionalAnswerFiles || []).map(file => `<a class="exam-action exam-extra-answer-link" href="${esc(file.url)}" target="_blank" rel="noopener noreferrer">${esc(file.label)} ${icon('external')}</a>`).join('')}
      <button type="button" class="exam-retry" data-action="retry" data-id="${id}">重新練習這份試卷</button></section>` : '';
    return `<article class="exam-card${mark.completed ? ' is-complete' : ''}" data-exam-id="${id}">
      <div class="exam-card-top"><span class="exam-year">原卷 ${record.sourceAcademicYear} 學年度</span><span class="exam-state">${state}</span></div>
      <h3>${esc(title)}</h3><p class="exam-school">${esc(record.schoolOrProvider)}</p>
      <div class="exam-badges"><span>${esc(record.publisherName)}版</span><span>附校方解答</span><span>試題 ${paperFormat}${record.paperPages ? `・${record.paperPages} 頁` : ''}</span></div>
      ${record.paperIncludesAnswers ? '<p class="exam-file-note">校方原檔含解答，練習時請先避開答案頁。</p>' : ''}
      ${record.paperLocationNote ? `<p class="exam-file-note">${esc(record.paperLocationNote)}</p>` : ''}
      <div class="exam-actions"><a class="exam-action primary exam-paper-link" id="paper-${id}" data-action="open" data-id="${id}" href="${esc(record.paperURL)}" target="_blank" rel="noopener noreferrer" aria-label="開啟試卷：${esc(record.title)}（${paperFormat}，新分頁開啟）">${icon('file')}開啟試卷練習</a>
      ${mark.completed ? '' : `<button class="exam-action" id="complete-${id}" type="button" data-action="complete" data-id="${id}" ${mark.opened ? '' : 'disabled'}>完成練習</button>`}</div>
      ${(record.additionalPaperFiles || []).map(file => `<a class="exam-action exam-extra-paper-link" href="${esc(file.url)}" data-action="open" data-id="${id}" target="_blank" rel="noopener noreferrer">${esc(file.label)} ${icon('external')}</a>`).join('')}
      ${mark.completed ? '' : `<p class="exam-hint">${mark.opened ? '練習完成後，點選「完成練習」查看解答。' : '先開啟試卷，練習完成後再查看解答。'}</p>`}${answer}
      <details class="exam-source"><summary>試卷主題與來源</summary><p>${esc(record.observedTopics)}</p>
      <p>請依老師公布的完整範圍選用；尚未完成115課程逐單元對照。</p>
      <ul><li><a href="${esc(record.sourcePageURL)}" target="_blank" rel="noopener noreferrer">學校試卷來源頁 ${icon('external')}</a></li>
      ${record.publisherEvidenceURLs.map((url, index) => `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${index ? '教科書版本附件' : '教科書版本證據'} ${icon('external')}</a></li>`).join('')}</ul>
      ${record.publisherEvidenceNote ? `<p>${esc(record.publisherEvidenceNote)}</p>` : ''}
      <p>${esc(record.usageNotes)}</p><p>來源與題答核對：${esc(record.verifiedAt)}。原卷年份及校方解答如實保留。</p></details></article>`;
  }
  function render() {
    const activeId = document.activeElement?.id;
    for (const key of ['g', 'p', 's', 'm', 't']) for (const button of $(`exam-${key}`).querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.value === filters[key]));
    $('exam-year').value = filters.y;
    const selected = records.filter(record => ExamBank.matches(record, filters));
    const complete = selected.filter(record => markFor(record).completed).length;
    const labels = Object.entries(filters).filter(([, value]) => value !== 'all').map(([key, value]) => ExamBank.options[key].find(([id]) => id === value)[1]);
    $('exam-results-title').textContent = labels.length ? labels.join('・') : '目前已上架的試卷';
    $('exam-count').textContent = `找到 ${selected.length} 份附解答試卷${selected.length ? `・此瀏覽器已完成 ${complete}／${selected.length} 份` : ''}`;
    $('exam-list').innerHTML = selected.map(card).join('');
    $('exam-empty').hidden = selected.length > 0;
    $('exam-storage-warning').hidden = storageAvailable;
    if (activeId) document.getElementById(activeId)?.focus({ preventScroll: true });
  }
  function setFilters(next) {
    filters = ExamBank.normalizeFilters(next);
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== 'all'));
    history.replaceState(null, '', location.pathname + (query.size ? '?' + query : '') + location.hash);
    render();
  }
  for (const key of ['g', 'p', 's', 'm', 't']) {
    $(`exam-${key}`).innerHTML = ExamBank.options[key].map(([value, label]) => `<button type="button" data-value="${esc(value)}" aria-pressed="false">${esc(label)}</button>`).join('');
    $(`exam-${key}`).addEventListener('click', event => {
      const button = event.target.closest('button[data-value]');
      if (button) setFilters({ ...filters, [key]: button.dataset.value });
    });
  }
  $('exam-year').innerHTML = ExamBank.options.y.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
  $('exam-year').addEventListener('change', () => setFilters({ ...filters, y: $('exam-year').value }));
  $('exam-reset').addEventListener('click', () => setFilters({}));
  $('exam-list').addEventListener('click', event => {
    const action = event.target.closest('[data-action]');
    if (!action || !ids.has(action.dataset.id)) return;
    const id = action.dataset.id;
    const current = markFor(byId.get(id));
    if (action.dataset.action === 'open') {
      writeMark(id, { opened: true, completed: current.completed === true });
      // Preserve the native link's new-tab navigation before replacing the cards.
      setTimeout(render, 0);
    } else if (action.dataset.action === 'complete' && current.opened) {
      writeMark(id, { opened: true, completed: true });
      render();
      document.getElementById('answer-' + id)?.focus({ preventScroll: true });
    } else if (action.dataset.action === 'retry') {
      writeMark(id, { opened: false, completed: false });
      render();
      document.getElementById('paper-' + id)?.focus({ preventScroll: true });
    }
  });
  window.addEventListener('storage', event => {
    if (event.key === ExamBank.STORAGE_KEY || event.key === null) { marks = readMarks(); render(); }
  });
  $('catalog-size').textContent = `${records.length} 份附解答試卷`;
  const sourceSummary = $('catalog-source-summary');
  const reviewedDate = $('catalog-reviewed-date');
  if (sourceSummary) sourceSummary.textContent = `目前${records.length}份試卷來自學校公開原始檔，附相符的校方解答；來源與版本表列於各試卷卡片。`;
  if (reviewedDate) reviewedDate.textContent = EXAM_BANK_DATA.reviewedAt.replaceAll('-', '/');
  render();
})();
