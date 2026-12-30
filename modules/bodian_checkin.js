// 波点音乐签到 (Surge/Loon)
// 2026-12-30 移植自 yang7758258/ohhh_QL-Script bodian_music_daily.py
// (2026-12-19 Cookie 直填版, 明文纯 HTTP)。
// 本版只做免广告票据的免费任务: 签到普通奖励 / 悬浮宝箱普通开箱 /
// 听歌上报+领奖 / 吃饭普通领取 / 抽奖免费次数。广告取票段
// (TME getPbCompressAd + marker 核销) 需要私有取票/核销模板
// (bodian_mint_templates.json / bodian_report_template.bin, 仓库不提供,
// 需 Frida 抓自己设备生成) 与 BD_CID_STATIC/BD_CID_SALT 设备盐,
// Surge 里无法携带模板文件, 故不移植; 视频拆红包/翻卡/各任务广告
// 升级链/吃饭补领因此跳过。摇钱树需独立 session_key 会话, 亦跳过。
// 凭证 uid/token/payload/kwflag 由本模块从 bd-api.kuwo.cn 请求抓取
// (自己设备的 payload, 不用上游公共测试指纹); 也可在模块参数 cookie
// 里直填完整 Cookie (含 uid/token), payload/kwflag 仍靠抓取补齐。
const BD_KEY = "bodian_v1";
const HOST = "https://bd-api.kuwo.cn";
let doneCalled = false;
function done(v) {
  if (doneCalled) return;
  doneCalled = true;
  if (typeof $done !== "function") return;
  if (v !== undefined) $done(v); else $done();
}
function load() {
  try { const o = JSON.parse($persistentStore.read(BD_KEY) || "{}"); return o && typeof o === "object" ? o : {}; }
  catch (e) { return {}; }
}
function save(st) { try { $persistentStore.write(JSON.stringify(st), BD_KEY); } catch (e) {} }
function notify(sub, body) { try { $notification.post("波点音乐签到", sub || "", body || ""); } catch (e) {} }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cooldown = () => sleep(15000 + Math.random() * 2000); // 上游风控纪律: 每笔成功后 15-17 秒

// ---- 纯 JS MD5 (RFC 1321) ----
function md5(input) {
  const S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
    5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
    4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
    6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  const K = [];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  const utf8 = unescape(encodeURIComponent(String(input)));
  const bytes = [];
  for (let i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i) & 0xff);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) bytes.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 0xff);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const rotl = (x, c) => (x << c) | (x >>> (32 - c));
  for (let off = 0; off < bytes.length; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i++) {
      M[i] = bytes[off + i * 4] | (bytes[off + i * 4 + 1] << 8) |
        (bytes[off + i * 4 + 2] << 16) | (bytes[off + i * 4 + 3] << 24);
    }
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) | 0;
      A = D; D = C; C = B;
      B = (B + rotl(F, S[i])) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  return [a0, b0, c0, d0].map((n) => {
    let s = "";
    for (let i = 0; i < 4; i++) s += ("0" + ((n >>> (8 * i)) & 0xff).toString(16)).slice(-2);
    return s;
  }).join("");
}

// ---- 抓取: query uid/token + header payload + body kwflag ----
function capture() {
  const url = String($request.url || "");
  const q = {};
  for (const pair of (url.split("?")[1] || "").split("&")) {
    const eq = pair.indexOf("=");
    if (eq > 0) { try { q[pair.slice(0, eq)] = decodeURIComponent(pair.slice(eq + 1)); } catch (e) {} }
  }
  const headers = $request.headers || {};
  let payload = "";
  for (const k of Object.keys(headers)) if (k.toLowerCase() === "payload") payload = headers[k];
  let kwflag = "";
  try { kwflag = (JSON.parse($request.body || "{}") || {}).kwflag || ""; } catch (e) {}
  if (!q.uid && !payload && !kwflag) return;
  const st = load();
  const next = Object.assign({}, st);
  if (q.uid) next.uid = q.uid;
  if (q.token) next.token = q.token;
  if (payload) next.payload = payload;
  if (kwflag) next.kwflag = kwflag;
  if (JSON.stringify(next) === JSON.stringify(st)) return;
  next.capturedAt = Date.now();
  save(next);
  const ready = next.uid && next.token && next.payload && next.kwflag;
  notify(ready ? "CK 已获取" : "CK 累积中",
    "uid " + String(next.uid || "?").slice(0, 4) + "***" +
    (ready ? "，签到/宝箱/听歌/吃饭/抽奖免费任务已就绪"
           : "，还缺 " + [!next.token && "token", !next.payload && "payload", !next.kwflag && "kwflag"].filter(Boolean).join("/") + "，在赚钱页多逛逛"));
}

function parseArgs() {
  const out = {};
  const raw = typeof $argument === "string" ? $argument : "";
  for (const pair of raw.split("&")) {
    const eq = pair.indexOf("=");
    if (eq > 0) { try { out[pair.slice(0, eq)] = decodeURIComponent(pair.slice(eq + 1)); } catch (e) {} }
  }
  return out;
}

function httpReq(method, url, headers, body) {
  return new Promise((resolve) => {
    const opt = { url, headers, timeout: 20 };
    if (body !== undefined) opt.body = body;
    const cb = (err, resp, data) => {
      if (err) return resolve({ http: 0, json: null, err: String(err) });
      let json = null;
      try { json = JSON.parse(data); } catch (e) {}
      resolve({ http: resp ? resp.status : 0, json, err: "" });
    };
    if (method === "POST") $httpClient.post(opt, cb); else $httpClient.get(opt, cb);
  });
}

let ACC = null;
function h5(method, path, extra, body) {
  const now = String(Date.now());
  const q = { uid: ACC.uid, token: ACC.token, platform: "ip", _t: now, timestamp: now };
  if (extra) for (const k of Object.keys(extra)) q[k] = extra[k];
  const keys = method === "GET" ? Object.keys(q) : ["uid", "token", "timestamp"];
  const url = HOST + path + "?" + keys.map((k) => k + "=" + encodeURIComponent(q[k])).join("&");
  const headers = { payload: ACC.payload };
  if (method !== "GET") headers["Content-Type"] = "application/json";
  return httpReq(method, url, headers, body ? JSON.stringify(body) : undefined);
}
const info = async (taskType) => {
  const r = await h5("GET", "/api/advert/earning/h5/task/info", { taskType });
  return (r.json && r.json.data) || {};
};
const doTask = (body) => h5("POST", "/api/advert/earning/h5/doTask", null, body);
const baseBody = (extra) => Object.assign({
  token: "", rewardType: 0, isTest: false, isExt: false,
  kwflag: ACC.kwflag, uid: /^\d+$/.test(ACC.uid) ? Number(ACC.uid) : ACC.uid,
  platform: "ip", _t: Date.now(),
}, extra);
const okOf = (r) => !!(r.json && r.json.code === 200);
const goldOf = (r) => Number(((r.json || {}).data || {}).gold || 0);
const msgOf = (r) => (r.json && r.json.msg) || r.err || ("http=" + r.http);

function appPayload() {
  try {
    const raw = atob(ACC.payload);
    const key = "bd2025@";
    let s = "";
    for (let i = 0; i < raw.length; i++) s += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    const j = JSON.parse(s);
    const app = {
      devId: j.devid || j.devId, ver: j.ver || "6.0.8", plat: j.platform || "ip",
      net: j.net || "wifi", channel: j.channel || "appstore", qimei36: j.qimei36,
      ultraHD: 1, h265supported: 1, svrVer: j.svrVer || 25, currentOsVersion: 16,
    };
    const b = JSON.stringify(app);
    let out = "";
    for (let i = 0; i < b.length; i++) out += String.fromCharCode(b.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    return btoa(out);
  } catch (e) { return ""; }
}

async function listenReport(iid) {
  const ap = appPayload();
  if (!ap) return { json: { code: -1, msg: "payload 无法派生原生设备信息" } };
  const path = "/api/advert/earning/app/listen/report";
  const params = [["uid", ACC.uid], ["token", ACC.token], ["timestamp", String(Date.now())], ["id", String(iid)]];
  const canon = params.map(([k, v]) => k + v).join("");
  const sign = md5("kuwotest" + canon.split("").sort().join("") + path);
  params.push(["sign", sign]);
  const url = HOST + path + "?" + params.map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
  return httpReq("GET", url, {
    payload: ap, "user-agent": "Dart/3.11 (dart:io)", "accept-encoding": "gzip",
    "api-ver": "application/json", "content-type": "application/json",
  }, "null");
}

async function run() {
  const args = parseArgs();
  ACC = load();
  if (args.cookie) {
    for (const p of args.cookie.split(";")) {
      const eq = p.indexOf("=");
      if (eq > 0) {
        const k = p.slice(0, eq).trim(), v = p.slice(eq + 1).trim();
        if (k === "uid") ACC.uid = v;
        if (k === "token" || k === "h5_token") ACC.token = v;
      }
    }
  }
  if (!ACC.uid || !ACC.token || !ACC.payload || !ACC.kwflag) {
    notify("还没存请求", "打开波点音乐赚钱页逛一圈抓 CK（需 uid/token/payload/kwflag）");
    return done();
  }
  const lines = [];
  let gained = 0;
  const home = await h5("GET", "/api/advert/earning/h5/home", { refresh: "1" });
  const bal0 = (((home.json || {}).data || {}).userInfo || {}).balance;
  if (bal0 === undefined) {
    notify("登录态失效", msgOf(home) + "\n重开波点音乐赚钱页重抓 CK");
    return done();
  }
  // 签到普通奖励 (广告升级链需票据, 跳过)
  try {
    const inf = await info("sign");
    const today = Number(inf.todayOfCycle || 1);
    const target = (inf.list || []).find((x) => Number(x.stage) === today);
    if (!target) lines.push("签到: 未找到今日档位");
    else if (Number(target.status) === 4) lines.push("签到 今日已签 (连签第 " + today + " 天)");
    else {
      const r = await doTask(baseBody({ taskType: "sign", id: target.id, mergedAward: false }));
      if (okOf(r)) { gained += goldOf(r); lines.push("签到 +" + goldOf(r) + " 金币"); await cooldown(); }
      else lines.push("签到未成功: " + msgOf(r));
    }
  } catch (e) { lines.push("签到异常: " + e); }
  // 悬浮宝箱普通开箱
  try {
    const r = await doTask(baseBody({ taskType: "floatBox", id: 0 }));
    if (okOf(r)) {
      gained += goldOf(r);
      const cd = ((r.json || {}).data || {}).countDown;
      lines.push("宝箱 +" + goldOf(r) + " 金币" + (cd ? " (冷却 " + cd + " 秒)" : ""));
      await cooldown();
    } else lines.push("宝箱: " + msgOf(r));
  } catch (e) { lines.push("宝箱异常: " + e); }
  // 听歌上报 + 领奖
  try {
    const inf = await info("listen");
    let claimed = 0, coins = 0;
    for (const it of inf.list || []) {
      if (String(it.status) === "4") continue;
      if (String(it.status) === "2") {
        const rr = await listenReport(it.id);
        if (!rr.json || rr.json.code !== 200) { lines.push("听歌上报失败: " + msgOf(rr)); break; }
        await sleep(2500);
      }
      const r = await doTask(baseBody({ taskType: "listen", id: it.id, type: "listen" }));
      if (okOf(r)) { claimed++; coins += goldOf(r); gained += goldOf(r); await cooldown(); }
    }
    lines.push("听歌 新领 " + claimed + " 档 +" + coins + " 金币");
  } catch (e) { lines.push("听歌异常: " + e); }
  // 吃饭普通领取 (status=3; 补领 status=5 需广告票据跳过)
  try {
    const inf = await info("dineEarnMoney");
    let claimed = 0, coins = 0, makeup = 0;
    const groups = [["dineCheckIn", inf.list || []], ["conDine", inf.conRewardTaskItems || []]];
    for (const [sub, arr] of groups) {
      for (const it of arr) {
        const st = String(it.status);
        if (st === "5") { makeup++; continue; }
        if (st !== "3") continue;
        const r = await doTask(baseBody({ taskType: "dineEarnMoney", subTaskType: sub, id: it.id }));
        if (okOf(r)) { claimed++; coins += goldOf(r); gained += goldOf(r); await cooldown(); }
      }
    }
    lines.push("吃饭 新领 " + claimed + " 次 +" + coins + " 金币" + (makeup ? "，补领 " + makeup + " 项需广告跳过" : ""));
  } catch (e) { lines.push("吃饭异常: " + e); }
  // 抽奖免费次数 (其余需广告票据)
  try {
    let inf = await info("dailyLottery");
    let draws = 0, coins = 0;
    while (inf.code === "free" && Number(inf.ulotterynums || 0) > 0 && draws < 20) {
      const r = await doTask(baseBody({ taskType: "dailyLottery", id: 0, type: "free" }));
      if (!okOf(r)) { lines.push("抽奖未成功: " + msgOf(r)); break; }
      draws++; coins += goldOf(r); gained += goldOf(r);
      await cooldown();
      inf = await info("dailyLottery");
    }
    lines.push("抽奖 免费 " + draws + " 次 +" + coins + " 金币" +
      (Number(inf.ulotterynums || 0) > 0 ? "，剩余 " + inf.ulotterynums + " 次需广告" : ""));
  } catch (e) { lines.push("抽奖异常: " + e); }
  const home1 = await h5("GET", "/api/advert/earning/h5/home", { refresh: "1" });
  const bal1 = (((home1.json || {}).data || {}).userInfo || {}).balance;
  lines.push("余额 " + bal0 + " → " + bal1 + " (净增 " +
    (typeof bal0 === "number" && typeof bal1 === "number" ? bal1 - bal0 : gained) + ")");
  notify("运行完成", lines.join("\n"));
  done();
}

if (typeof $request !== "undefined" && $request && $request.url) {
  try { capture(); } catch (e) {}
  done({}); // 必须显式空对象放行: 无参 $done() 在部分客户端 (Reka legacy) 会被当成空响应, 导致福利页活动不显示
} else {
  run().catch((e) => { notify("运行异常", String(e)); done(); });
}
