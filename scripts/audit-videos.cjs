// Research only. Never load candidates in the public application.
const fs = require('node:fs');
const candidates = JSON.parse(fs.readFileSync('research/video-candidates.json', 'utf8')).candidates;
const queue = [...new Map(candidates.map(video => [video.id, video])).values()];
const results = [];
async function worker() {
  while (queue.length) {
    const video = queue.shift();
    const metadataURL = `https://www.youtube.com/oembed?url=${encodeURIComponent(video.url)}&format=json`;
    const result = { id: video.id, url: video.url, metadataURL, checkedAt: new Date().toISOString(), status: 'pending' };
    try {
      if (!/^[\w-]{11}$/.test(video.id) || video.url !== `https://www.youtube.com/watch?v=${video.id}`) throw new Error('Not a direct YouTube watch URL');
      const response = await fetch(metadataURL, { signal: AbortSignal.timeout(20000) });
      result.httpStatus = response.status;
      if (!response.ok) throw new Error(`YouTube metadata returned ${response.status}`);
      const metadata = await response.json();
      if (metadata.type !== 'video' || !metadata.title || !metadata.author_name || !metadata.author_url?.startsWith('https://www.youtube.com/')) throw new Error('Incomplete official metadata');
      result.status = 'verified';
      result.metadata = { title: metadata.title, channel: metadata.author_name, channelURL: metadata.author_url, thumbnailURL: metadata.thumbnail_url };
    } catch (error) { result.status = 'unverified'; result.reason = error.message; }
    results.push(result);
  }
}
(async () => {
  await Promise.all(Array.from({ length: 4 }, worker));
  results.sort((a, b) => a.id.localeCompare(b.id));
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync('test-results/oembed-audit.json', JSON.stringify({ method: 'YouTube official oEmbed', results }, null, 2) + '\n');
  console.log(JSON.stringify({ candidates: results.length, verified: results.filter(result => result.status === 'verified').length, unverified: results.filter(result => result.status !== 'verified').length }));
})().catch(error => { console.error(error); process.exitCode = 1; });
