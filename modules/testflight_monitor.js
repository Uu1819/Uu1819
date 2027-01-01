// TestFlight 名额监控 (Surge/Loon) 自写适配
const arg = typeof $argument !== 'undefined' ? String($argument) : '';
let idsRaw = arg;
const m = arg.match(/tfIds=([^&]*)/);
if (m) idsRaw = decodeURIComponent(m[1]);
const ids = idsRaw.split(/[,\s]+/).map(s => s.trim()).filter(Boolean);
const FULL = ['This beta is full.', "This beta isn't accepting any new testers right now.", 'isn’t accepting any new testers'];
function notify(t, s, b, url) {
  try { $notification.post(t, s, b, url ? { url } : undefined); } catch (e) {}
}
function get(url) {
  return new Promise(res => {
    $httpClient.get({ url, headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15' } }, (err, resp, data) => res({ err, resp, data: data || '' }));
  });
}
(async () => {
  if (!ids.length) { console.log('[TestFlight] 未填 ID'); return $done({}); }
  for (const id of ids) {
    const url = 'https://testflight.apple.com/join/' + id;
    const { err, data } = await get(url);
    if (err) { console.log('[TestFlight] ' + id + ' 请求失败'); continue; }
    const titleM = data.match(/Join the (.+?) beta - TestFlight/);
    const name = titleM ? titleM[1] : id;
    const statusM = data.match(/class="beta-status"[^>]*>[\s\S]*?<span[^>]*>([^<]+)<\/span>/);
    const status = statusM ? statusM[1].trim() : '';
    const full = FULL.some(t => data.includes(t));
    const key = 'tf_state_' + id;
    const prev = $persistentStore.read(key);
    const state = full ? 'full' : 'open';
    console.log('[TestFlight] ' + name + ' ' + state + ' ' + status);
    if (!full && prev !== 'open') notify('TestFlight 有名额', name, '点击加入 ' + id, url);
    $persistentStore.write(state, key);
  }
  $done({});
})();
