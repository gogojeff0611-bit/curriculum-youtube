/* global EDITION_DATA */
// Edition normalization and storage identifiers are shared by the UI and data checks.
const CurriculumCatalog = (() => {
  'use strict';
  const LEGACY_KEY = 'yt108-progress-v1';
  const VIEW_KEY = LEGACY_KEY + '-edition-view';
  const publishers = [['kangxuan', '康軒'], ['hanlin', '翰林'], ['nanyi', '南一']];
  const isPrimary = grade => ['5', '6'].includes(grade);
  const isEdition = (view, choice) => isPrimary(view.g) && choice.year === '115';
  function normalizeChoice(value) {
    return {
      year: value?.year === '115' ? '115' : 'legacy',
      publisher: publishers.some(([id]) => id === value?.publisher) ? value.publisher : 'kangxuan'
    };
  }
  function storageKey(view, choice) {
    return isEdition(view, choice) ? `yt108-progress-v2:115:${choice.publisher}` : LEGACY_KEY;
  }
  function scope(view, choice) {
    const course = `g${view.g}${view.m}-${view.s}`;
    return isEdition(view, choice) ? `115:${choice.publisher}:${course}` : course;
  }
  function unitKey(view, choice, unit, index) {
    const course = `g${view.g}${view.m}-${view.s}`;
    return isEdition(view, choice) ? `u:${course}:${unit.id}` : `u:${course}:${index}`;
  }
  function normalizeCourse(record) {
    const course = { u: [], c: [], v: {}, channels: [], units: record?.units || [], videoMetadata: {}, edition: true };
    const channelIds = new Map();
    for (const [index, unit] of course.units.entries()) {
      course.u.push([unit.title, unit.sections.map(section => section.title).join('・')]);
      for (const video of unit.videos) {
        let channelIndex = channelIds.get(video.channelURL);
        if (channelIndex === undefined) {
          channelIndex = course.channels.length;
          channelIds.set(video.channelURL, channelIndex);
          course.channels.push([video.channel, '已核對影片資訊與課程小節']);
          course.c.push(channelIndex);
        }
        (course.v[`${index}-${channelIndex}`] ||= []).push([video.id, video.title, video.duration || '', 0]);
        course.videoMetadata[video.id] = video;
      }
    }
    return course;
  }
  function course(view, choice) {
    return normalizeCourse(EDITION_DATA.courses[`115:${choice.publisher}:g${view.g}${view.m}-${view.s}`]);
  }
  function videoIds(choice) {
    const ids = Object.entries(EDITION_DATA.courses)
      .filter(([key]) => key.startsWith(`115:${choice.publisher}:`))
      .flatMap(([, record]) => record.units.flatMap(unit => unit.videos.map(video => video.id)));
    return [...new Set(ids)];
  }
  return { LEGACY_KEY, VIEW_KEY, publishers, isPrimary, isEdition, normalizeChoice, storageKey, scope, unitKey, normalizeCourse, course, videoIds };
})();
if (typeof module !== 'undefined') module.exports = CurriculumCatalog;
