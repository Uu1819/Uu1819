// 夸克网盘每日签到（修复版，Surge/Loon 共用）
// 原版 Xiang-0925 把 App 的签到请求整包存下来隔天原样重放：请求 URL/头里带
// ut/ds/xs 等短时效签名参数，隔天必然过期被拒，所以「能抓到、签不上」；
// 改时间戳也不行，签名覆盖时间戳（实测 HTTP 400）。
// 修复版按青龙圈实测口径（BNDou Auto_Check_In）：从抓到的请求 URL 里提取
// 长效参数 kps/sign/vcode（有效期约两个月），每天用它们现拼
// drive-m.quark.cn 的 growth/info 查询 + growth/sign 提交，并复查 sign_daily
// 验证，结果如实报。抓不到 kps/sign/vcode 时才兜底原样重放整包。
const KEY = 'quark_sign_v2';
const INFO_URL = 'https://drive-m.quark.cn/1/clouddrive/capacity/growth/info';
const SIGN_URL = 'https://drive-m.quark.cn/1/clouddrive/capacity/growth/sign';
const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 Quark/7.0.0';

function notify(sub, body) { $notification.post('夸克网盘签到', sub || '', body || ''); }
function load() {
  try { return JSON.parse($persistentStore.read(KEY) || 'null'); } catch (e) { return null; }
}
function save(obj) { $persistentStore.write(JSON.stringify(obj), KEY); }

// 原样拆 query：kps/sign 里可能有字面量 +，不能按表单语义把 + 当空格
function parseQuery(url) {
  const q = {};
  const i = url.indexOf('?');
  if (i < 0) return q;
  url.slice(i + 1).split('&').forEach((part) => {
    if (!part) return;
    const j = part.indexOf('=');
    const k = j < 0 ? part : part.slice(0, j);
    let v = j < 0 ? '' : part.slice(j + 1);
    try { v = decodeURIComponent(v); } catch (e) { /* 保留原样 */ }
    if (!(k in q)) q[k] = v;
  });
  return q;
}

function fmtMB(bytes) {
  const n = Number(bytes);
  if (!isFinite(n) || n <= 0) return '';
  const mb = n / 1048576;
  return (mb >= 100 ? Math.round(mb) : Math.round(mb * 10) / 10) + 'MB';
}

function http(method, url, headers, body) {
  return new Promise((resolve) => {
    const opts = { url, headers: headers || {}, timeout: 15000 };
    if (body !== undefined) opts.body = body;
    $httpClient[method](opts, (err, resp, data) => {
      let json = null;
      try { json = JSON.parse(data); } catch (e) { /* 非 JSON */ }
      resolve({ err, status: resp && resp.status, data, json });
    });
  });
}

function paramUrl(base, s) {
  return base + '?pr=ucpro&fr=android'
    + '&kps=' + encodeURIComponent(s.kps)
    + '&sign=' + encodeURIComponent(s.sign)
    + '&vcode=' + encodeURIComponent(s.vcode);
}

async function growthInfo(s) {
  const r = await http('get', paramUrl(INFO_URL, s), { 'User-Agent': UA, Accept: 'application/json' });
  if (r.err || !r.json || !r.json.data || !r.json.data.cap_sign) {
    const msg = (r.json && (r.json.message || r.json.msg)) || r.err || ('HTTP ' + r.status);
    throw new Error('查询签到状态失败: ' + msg + (r.json && r.json.code !== undefined ? ' (code=' + r.json.code + ')' : ''));
  }
  return r.json.data;
}

function reportSigned(cap, prefix) {
  const reward = fmtMB(cap.sign_daily_reward);
  const prog = (cap.sign_progress !== undefined && cap.sign_target !== undefined)
    ? '，连签进度 ' + cap.sign_progress + '/' + cap.sign_target : '';
  notify(prefix, (reward ? '奖励 ' + reward : '') + prog);
}

// 兜底：原样重放抓到的整包（签名参数大概率已过期，只认服务端 code 如实报）
async function replay(s, reason) {
  if (!s.url) { notify('未签上', reason + '；也没有可重放的请求，请打开夸克签到页重新抓取'); return; }
  const r = await http('post', s.url, s.headers || {}, s.body || '{"sign_cyclic":true}');
  const j = r.json;
  if (j && j.code === 0) {
    const reward = fmtMB(j.data && j.data.sign_daily_reward);
    notify('签到成功（重放）', reward ? '奖励 ' + reward : '');
  } else {
    const msg = (j && (j.message || j.msg)) || r.err || ('HTTP ' + r.status);
    notify('未签上', reason + '；重放也被拒: ' + msg
      + (j && j.code !== undefined ? ' (code=' + j.code + ')' : '')
      + '。打开夸克签到页重新抓取一次');
  }
}

async function cron() {
  const s = load();
  if (!s) { notify('还没存 CK', '打开夸克网盘签到/领空间页一次抓取'); return; }
  if (!(s.kps && s.sign && s.vcode)) {
    await replay(s, '没抓到长效参数 kps/sign/vcode，整包重放的签名参数隔天会过期');
    return;
  }
  let info;
  try {
    info = await growthInfo(s);
  } catch (e) {
    await replay(s, e.message + '，长效参数可能已过期');
    return;
  }
  if (info.cap_sign.sign_daily) { reportSigned(info.cap_sign, '今日已签到'); return; }
  const r = await http('post', paramUrl(SIGN_URL, s),
    { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/json' },
    '{"sign_cyclic":true}');
  const j = r.json;
  if (j && j.data && j.data.sign_daily_reward !== undefined) {
    // 复查验证，不只信提交回包
    try {
      const after = await growthInfo(s);
      if (after.cap_sign.sign_daily) { reportSigned(after.cap_sign, '签到成功'); return; }
    } catch (e) { /* 复查失败则按提交回包报 */ }
    const reward = fmtMB(j.data.sign_daily_reward);
    notify('签到成功', reward ? '奖励 ' + reward : '');
    return;
  }
  const msg = (j && (j.message || j.msg)) || r.err || ('HTTP ' + r.status);
  await replay(s, '提交被拒: ' + msg + (j && j.code !== undefined ? ' (code=' + j.code + ')' : ''));
}

function capture() {
  const q = parseQuery($request.url);
  const old = load() || {};
  const headers = {};
  for (const k in $request.headers) {
    const lk = k.toLowerCase();
    if (lk[0] === ':' || lk === 'host' || lk === 'content-length'
      || lk === 'accept-encoding' || lk === 'connection') continue;
    headers[k] = $request.headers[k];
  }
  const isSign = $request.url.includes('capacity/growth/sign');
  const next = {
    kps: q.kps || old.kps || '',
    sign: q.sign || old.sign || '',
    vcode: q.vcode || old.vcode || '',
    // 整包只存签到提交那条，作兜底重放
    url: isSign ? $request.url : (old.url || ''),
    headers: isSign ? headers : (old.headers || {}),
    body: isSign ? ($request.body || '{"sign_cyclic":true}') : (old.body || ''),
    ts: Date.now(),
  };
  const changed = next.kps !== (old.kps || '') || next.sign !== (old.sign || '')
    || next.vcode !== (old.vcode || '');
  save(next);
  if (changed && next.kps && next.sign && next.vcode) {
    notify('CK 已获取', '长效参数已保存，每天 09:10 自动签到');
  } else if (!old.ts && !(next.kps && next.sign && next.vcode)) {
    notify('已看到夸克请求', '但没带 kps/sign/vcode，进签到/领空间页再试一次');
  }
  $done({});
}

if (typeof $request !== 'undefined' && $request.url
  && /quark\.cn\/1\/clouddrive\/(capacity\/growth\/(info|sign)|act\/growth\/reward)/.test($request.url)) {
  capture();
} else {
  cron().then(() => $done(), (e) => { notify('签到异常', String(e && e.message || e)); $done(); });
}
