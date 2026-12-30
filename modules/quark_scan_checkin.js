// 夸克扫描王每日签到（修复版，Surge/Loon 共用）
// 原版 Xiang-0925 只存 product=welfare_create 的签到提交整包，隔天原样重放，
// 通知只报「完成 200」+回包前 120 字，看起来像成功其实没签上。重放失效的
// 常见原因：body 里带当天的福利/活动 ID（要先 product=filter 查询才有新鲜的）、
// 时间戳/nonce 过期、或签名覆盖这些字段改了就失效。
// 修复版：抓取时同时存 filter 查询和 welfare_create 提交两个模板；cron 先跑
// filter 查询（已签直接报），用查询回包里的新鲜字段更新提交 body、刷新
// 时间戳/日期/nonce 后提交，失败再依次试原样重放、只刷新时间戳两种方式，
// 每种都只认服务端 code/message，成功后再跑一次 filter 复查，不假报。
// 注：扫描王接口未见夸克网盘那种 kps/sign/vcode 长效参数口径；若抓到的
// 请求 URL 里带这类参数会原样保留在模板里，抓取通知会注明。
const KEY = 'quark_scan_sign_v2';
const OLD_KEY = 'quark_scan_sign_req'; // 原版 Loon 插件的存储键，可迁移

function notify(sub, body) { $notification.post('夸克扫描王签到', sub || '', body || ''); }
function load() {
  try {
    const v = JSON.parse($persistentStore.read(KEY) || 'null');
    if (v) return v;
  } catch (e) { /* 继续试旧键 */ }
  try {
    const old = JSON.parse($persistentStore.read(OLD_KEY) || 'null');
    if (old && old.url) return { create: old, filter: null, ts: 0 };
  } catch (e) { /* 无旧数据 */ }
  return null;
}
function save(obj) { $persistentStore.write(JSON.stringify(obj), KEY); }

function cleanHeaders(src) {
  const h = {};
  for (const k in (src || {})) {
    const lk = k.toLowerCase();
    if (lk[0] === ':' || lk === 'host' || lk === 'content-length'
      || lk === 'accept-encoding' || lk === 'connection') continue;
    h[k] = src[k];
  }
  return h;
}

function parseBody(body) {
  try { return JSON.parse(body || ''); } catch (e) { return null; }
}

function http(method, url, headers, body) {
  return new Promise((resolve) => {
    const opts = { url, headers: headers || {}, timeout: 15000 };
    if (body !== undefined) opts.body = body;
    $httpClient[method](opts, (err, resp, data) => {
      let json = null;
      try { json = JSON.parse(data); } catch (e) { /* 非 JSON */ }
      resolve({ err, status: resp && resp.status, headers: (resp && resp.headers) || {}, data, json });
    });
  });
}

// 服务端消息提取：code/message/msg/status 等常见字段
function serverMsg(r) {
  const j = r.json;
  if (j) {
    const msg = j.message || j.msg || j.error_msg || j.errmsg || '';
    const code = (j.code !== undefined ? j.code : (j.status !== undefined && typeof j.status !== 'object' ? j.status : undefined));
    if (msg || code !== undefined) return (msg || '无消息') + (code !== undefined ? ' (code=' + code + ')' : '');
  }
  if (r.err) return String(r.err);
  return 'HTTP ' + r.status + ' ' + String(r.data || '').slice(0, 80);
}

function isSuccess(r) {
  const j = r.json;
  if (!j) return false;
  if (j.success === true) return true;
  const code = j.code !== undefined ? j.code : j.status;
  if (code === 0 || code === '0' || code === 200 || code === '200' || code === 'SUCCESS' || code === 'success') return true;
  const msg = String(j.message || j.msg || '');
  return /成功|已签到|已领取|已完成/.test(msg) && !/失败|未|不/.test(msg);
}

function isAlreadySignedText(s) {
  return /已签到|今日已签|已领取|重复签到|already/i.test(String(s || ''));
}

// 在回包里深搜「已签」迹象：signed/isSign/claimed 等字段为真，或文案明说
function looksSigned(json) {
  if (!json || typeof json !== 'object') return false;
  let found = false;
  (function walk(o) {
    if (found || !o || typeof o !== 'object') return;
    for (const k in o) {
      const v = o[k];
      if (/^(signed|is_?sign|sign_?status|has_?sign|claimed|is_?claimed|received|is_?received|done|completed)$/i.test(k)) {
        if (v === true || v === 1 || v === '1' || /^(true|yes|signed|done|claimed|received)$/i.test(String(v))) { found = true; return; }
      }
      if (typeof v === 'string' && isAlreadySignedText(v) && /sign|签|welfare|福利|claim|领/i.test(k + v)) { found = true; return; }
      if (v && typeof v === 'object') walk(v);
      if (found) return;
    }
  })(json);
  return found;
}

// 深搜收集回包里的原始值字段，供更新提交 body 的同名字段（新鲜福利 ID 等）
function collectFields(json) {
  const map = {};
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    for (const k in o) {
      const v = o[k];
      if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        if (!(k in map)) map[k] = v;
      } else walk(v);
    }
  })(json);
  return map;
}

// 一次性防重放 token：真机实测原样重放 code=1005「参数token重复」，
// 而刷新时间戳+替换同名字段 code=1002「参数校验不通过」（大概率签名覆盖
// 时间戳/字段被改坏）。所以新版第一优先：从 filter 查询回包提取新鲜
// token，只替换提交 body/URL/头里的 token 类字段，其余原样不动。
const TOKEN_KEY = /token|nonce|ticket/i;

function collectTokens(json) {
  const out = [];
  (function walk(o, path) {
    if (!o || typeof o !== 'object') return;
    for (const k in o) {
      const v = o[k];
      const p = path ? path + '.' + k : k;
      if ((typeof v === 'string' || typeof v === 'number') && TOKEN_KEY.test(k) && String(v).length >= 4) {
        out.push({ key: k, path: p, value: v, parent: o });
      }
      if (v && typeof v === 'object') walk(v, p);
    }
  })(json, '');
  return out;
}

// filter 回包里若有与提交 body 同 id 的对象（如福利条目），优先用它的 token
function matchedObjectToken(json, createBody) {
  if (!json || !createBody) return null;
  const ids = {};
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    for (const k in o) {
      const v = o[k];
      if (/id$/i.test(k) && (typeof v === 'string' || typeof v === 'number')) ids[String(v)] = 1;
      if (v && typeof v === 'object') walk(v);
    }
  })(createBody);
  let found = null;
  (function walk(o) {
    if (found || !o || typeof o !== 'object') return;
    let idHit = false; let tok = null;
    for (const k in o) {
      const v = o[k];
      if (/id$/i.test(k) && ids[String(v)]) idHit = true;
      if (TOKEN_KEY.test(k) && (typeof v === 'string' || typeof v === 'number') && String(v).length >= 4) tok = { key: k, value: v };
    }
    if (idHit && tok) { found = tok; return; }
    for (const k in o) if (o[k] && typeof o[k] === 'object') walk(o[k]);
  })(json);
  return found;
}

function pickToken(candidates, wantKey, matched) {
  if (matched) return matched.value;
  const same = candidates.filter((c) => c.key.toLowerCase() === String(wantKey).toLowerCase());
  const pool = same.length ? same : candidates;
  if (!pool.length) return null;
  // 优先 data 下、值较长的（更像一次性 token 而非状态码）
  pool.sort((a, b) => ((/data/i.test(b.path) ? 1 : 0) - (/data/i.test(a.path) ? 1 : 0))
    || (String(b.value).length - String(a.value).length));
  return pool[0].value;
}

// 只替换 body 里 token 类字段，返回替换个数
function injectToken(bodyObj, candidates, matched) {
  let n = 0;
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    for (const k in o) {
      const v = o[k];
      if (v && typeof v === 'object') { walk(v); continue; }
      if (TOKEN_KEY.test(k)) {
        const fresh = pickToken(candidates, k, matched);
        if (fresh !== null && String(fresh) !== String(v)) {
          o[k] = typeof v === 'number' && /^\d+$/.test(String(fresh)) ? Number(fresh) : String(fresh);
          n++;
        }
      }
    }
  })(bodyObj);
  return n;
}

function injectTokenUrl(url, candidates, matched) {
  let changed = false;
  const out = String(url).replace(/([?&])([^=&]+)=([^&]*)/g, (m, sep, k, v) => {
    if (!TOKEN_KEY.test(k)) return m;
    const fresh = pickToken(candidates, k, matched);
    if (fresh === null || String(fresh) === decodeURIComponent(v)) return m;
    changed = true;
    return sep + k + '=' + encodeURIComponent(String(fresh));
  });
  return changed ? out : url;
}

function fieldNames(obj) {
  if (!obj || typeof obj !== 'object') return '无';
  const names = [];
  (function walk(o, prefix) {
    for (const k in o) {
      const v = o[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, prefix + k + '.');
      else names.push(prefix + k);
    }
  })(obj, '');
  return names.slice(0, 30).join(',');
}

function todayStr(sep) {
  const d = new Date();
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + sep + p(d.getMonth() + 1) + sep + p(d.getDate());
}

// 刷新 body 里的时间戳/日期/nonce 字段（签名覆盖时这一步会失效，所以只是
// 多种尝试之一，原样重放排在后面兜底）
function refreshBody(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const now = Date.now();
  for (const k in obj) {
    const v = obj[k];
    if (v && typeof v === 'object') { refreshBody(v); continue; }
    const lk = k.toLowerCase();
    if (/nonce|request_?id|trace_?id|uuid|random/.test(lk) && typeof v === 'string') {
      obj[k] = Math.random().toString(36).slice(2) + now.toString(36);
    } else if (/timestamp|req_?time|request_?time|sign_?time|(^|_)ts($|_)|(^|_)t($|_)/.test(lk)) {
      if (typeof v === 'number') obj[k] = v > 1e11 ? now : Math.floor(now / 1000);
      else if (typeof v === 'string' && /^\d{10,13}$/.test(v)) obj[k] = String(v.length > 10 ? now : Math.floor(now / 1000));
    } else if (/date|day|today/.test(lk) && typeof v === 'string') {
      if (/^\d{4}-\d{2}-\d{2}/.test(v)) obj[k] = todayStr('-') + v.slice(10);
      else if (/^\d{4}\/\d{2}\/\d{2}/.test(v)) obj[k] = todayStr('/') + v.slice(10);
      else if (/^\d{8}$/.test(v)) obj[k] = todayStr('');
    }
  }
  return obj;
}

// 用 filter 回包的新鲜同名字段更新提交 body
function applyFreshFields(bodyObj, fields) {
  if (!bodyObj || typeof bodyObj !== 'object') return bodyObj;
  const skip = { product: 1, code: 1, message: 1, msg: 1, status: 1, success: 1 };
  for (const k in bodyObj) {
    const v = bodyObj[k];
    if (v && typeof v === 'object') { applyFreshFields(v, fields); continue; }
    if (skip[k] || !(k in fields)) continue;
    const fv = fields[k];
    if (fv === null || fv === '' || fv === v) continue;
    if (typeof fv === typeof v || (typeof fv === 'number' && typeof v === 'string' && /^\d+$/.test(v))) {
      bodyObj[k] = typeof v === 'string' && typeof fv === 'number' ? String(fv) : fv;
    }
  }
  return bodyObj;
}

// 把回包 Set-Cookie 合并进请求 Cookie（登录态续期）
function mergeSetCookie(headers, respHeaders) {
  let sc = respHeaders['Set-Cookie'] || respHeaders['set-cookie'];
  if (!sc) return headers;
  if (Array.isArray(sc)) sc = sc.join('; ');
  const pairs = {};
  const ck = headers.Cookie || headers.cookie || '';
  ck.split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) pairs[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  });
  String(sc).split(/,(?=[^;]+?=)/).forEach((p) => {
    const first = p.split(';')[0];
    const i = first.indexOf('=');
    if (i > 0) pairs[first.slice(0, i).trim()] = first.slice(i + 1).trim();
  });
  const merged = Object.keys(pairs).map((k) => k + '=' + pairs[k]).join('; ');
  if (merged) { delete headers.cookie; headers.Cookie = merged; }
  return headers;
}

async function runFilter(s, headers) {
  if (!s.filter || !s.filter.url) return null;
  const bodyObj = parseBody(s.filter.body);
  const body = bodyObj ? JSON.stringify(refreshBody(JSON.parse(JSON.stringify(bodyObj)))) : s.filter.body;
  let r = await http('post', s.filter.url, headers, body);
  // 刷新时间戳被拒（签名覆盖）时原样再查一次
  if (!isSuccess(r) && body !== s.filter.body) {
    const r2 = await http('post', s.filter.url, headers, s.filter.body);
    if (isSuccess(r2)) r = r2;
  }
  return r;
}

async function cron() {
  const s = load();
  if (!s || !s.create || !s.create.url) {
    notify('还没存 CK', '打开夸克扫描王签到页手动签一次抓取');
    return;
  }
  const headers = cleanHeaders(s.create.headers);
  if (!headers.Cookie && !headers.cookie && s.filter) {
    const fh = cleanHeaders(s.filter.headers);
    if (fh.Cookie || fh.cookie) headers.Cookie = fh.Cookie || fh.cookie;
  }

  // 1) 先查 filter：已签直接报，顺带拿新鲜字段/token 和续期 Cookie
  let fields = {};
  let filterOk = false;
  let tokenCandidates = [];
  const fr = await runFilter(s, headers);
  if (fr) {
    mergeSetCookie(headers, fr.headers);
    if (isSuccess(fr) || fr.json) {
      filterOk = isSuccess(fr);
      fields = collectFields(fr.json);
      tokenCandidates = collectTokens(fr.json);
      // 回包头里也可能下发 token
      for (const hk in (fr.headers || {})) {
        if (TOKEN_KEY.test(hk) && String(fr.headers[hk]).length >= 4) {
          tokenCandidates.push({ key: hk, path: 'header.' + hk, value: fr.headers[hk] });
        }
      }
      if (looksSigned(fr.json)) { notify('今日已签到', '查询确认已签'); return; }
    }
  }

  const createBody = parseBody(s.create.body);
  const matched = matchedObjectToken(fr && fr.json, createBody);
  const attempts = [];
  const seen = {};
  const addAttempt = (name, body, url) => {
    const key = (url || s.create.url) + '|' + body;
    if (seen[key]) return;
    seen[key] = 1;
    attempts.push({ name, body, url: url || s.create.url });
  };
  if (createBody && tokenCandidates.length) {
    // 尝试一（新）：只换新鲜 token，其余原样（不动时间戳/签名相关字段）
    const bTok = JSON.parse(JSON.stringify(createBody));
    const n = injectToken(bTok, tokenCandidates, matched);
    const urlTok = injectTokenUrl(s.create.url, tokenCandidates, matched);
    if (n > 0 || urlTok !== s.create.url) addAttempt('新鲜token提交', JSON.stringify(bTok), urlTok);
    // 尝试二：新鲜 token + 同名新鲜字段，不刷新时间戳
    const bTok2 = applyFreshFields(JSON.parse(JSON.stringify(createBody)), fields);
    injectToken(bTok2, tokenCandidates, matched);
    addAttempt('新鲜token+字段提交', JSON.stringify(bTok2), urlTok);
  }
  if (createBody) {
    // 尝试三：新鲜字段 + 刷新时间戳（上一版，实测 1002，保留靠后）
    const b1 = refreshBody(applyFreshFields(JSON.parse(JSON.stringify(createBody)), fields));
    if (tokenCandidates.length) injectToken(b1, tokenCandidates, matched);
    addAttempt('新鲜参数提交', JSON.stringify(b1));
  }
  // 尝试四：原样重放（实测 1005 token 重复，兜底）
  addAttempt('原样重放', s.create.body);
  if (createBody) {
    const b3 = refreshBody(JSON.parse(JSON.stringify(createBody)));
    addAttempt('刷新时间戳提交', JSON.stringify(b3));
  }

  const fails = [];
  for (const a of attempts) {
    const r = await http('post', a.url, headers, a.body);
    mergeSetCookie(headers, r.headers);
    const msg = serverMsg(r);
    if (isAlreadySignedText(msg) && !/失败/.test(msg)) { notify('今日已签到', msg); return; }
    if (isSuccess(r)) {
      // 复查验证，不只信提交回包
      const vr = await runFilter(s, headers);
      if (vr && looksSigned(vr.json)) { notify('签到成功', a.name + '，复查确认已签'); return; }
      if (vr && filterOk) {
        notify('提交返回成功但复查未确认', a.name + '：' + msg + '；进 App 确认一下');
        return;
      }
      notify('签到成功', a.name + '：' + msg + (vr ? '' : '（无查询模板复查）'));
      return;
    }
    fails.push(a.name + '被拒: ' + msg);
  }
  // 失败时带字段名诊断（只有字段名，没有任何值），便于定位 token 在哪
  const diag = '提交字段:' + fieldNames(createBody)
    + '；查询回包token字段:' + (tokenCandidates.length
      ? tokenCandidates.map((c) => c.path).slice(0, 10).join(',') : '无');
  notify('未签上', fails.join('；') + '。' + diag + '。把这条通知发我定位');
}

function capture() {
  const bodyObj = parseBody($request.body);
  const product = bodyObj && bodyObj.product;
  const tpl = {
    url: $request.url,
    method: 'POST',
    headers: cleanHeaders($request.headers),
    body: $request.body || '',
  };
  const old = load() || {};
  const next = { create: old.create || null, filter: old.filter || null, ts: Date.now() };
  let changed = false;
  if (product === 'welfare_create') {
    changed = !old.create || old.create.body !== tpl.body || old.create.url !== tpl.url;
    next.create = tpl;
  } else if (product === 'filter') {
    changed = !old.filter || old.filter.body !== tpl.body || old.filter.url !== tpl.url;
    next.filter = tpl;
  } else {
    $done({});
    return;
  }
  save(next);
  if (changed && product === 'welfare_create') {
    const hasLong = /[?&](kps|sign|vcode)=/.test(tpl.url);
    notify('CK 已获取', '每天 08:50 自动签到'
      + (next.filter ? '（查询+提交模板齐全）' : '（还没抓到查询模板，进签到页停留一下再抓）')
      + (hasLong ? '；带长效参数' : ''));
  } else if (changed && product === 'filter' && !next.create) {
    notify('已看到扫描王请求', '查询模板已存，再手动点一次签到抓提交请求');
  }
  $done({});
}

if (typeof $request !== 'undefined' && $request.url
  && /scan-order\.quark\.cn\/api\/sd6hJds8SIgn\/pOcKNmTupWelFare/i.test($request.url)
  && ($request.method || 'POST').toUpperCase() === 'POST') {
  capture();
} else {
  cron().then(() => $done(), (e) => { notify('签到异常', String(e && e.message || e)); $done(); });
}
