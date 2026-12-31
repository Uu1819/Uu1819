// 喜马拉雅签到 (Surge/Loon)
// 2026-12-30 移植自 lzwme/ql-scripts ql_xmlySign.ts (明文, 上游
// ClydeTime/Quantumult xmlySign.js, 2025-05-16 修订)。yang7758258
// 仓库无喜马拉雅脚本。功能: 每日签到 + 看广告任务 (6 档) + 特殊
// 任务 (分享/收藏/动态点赞/声音点赞/关注/评论, 做完撤销) 交还领奖。
// 评论内容用固定文案, 不请求上游的第三方文案接口 (keai.icu)。
// 凭证: 打开喜马拉雅 App 首页/签到页, 本模块抓 Cookie (含 1&_token)。
const KEY = "ximalaya_v1";
let doneCalled = false;
function done(v) {
  if (doneCalled) return;
  doneCalled = true;
  if (typeof $done !== "function") return;
  if (v !== undefined) $done(v); else $done();
}
function load() {
  try { const o = JSON.parse($persistentStore.read(KEY) || "{}"); return o && typeof o === "object" ? o : {}; }
  catch (e) { return {}; }
}
function save(st) { try { $persistentStore.write(JSON.stringify(st), KEY); } catch (e) {} }
function notify(sub, body) { try { $notification.post("喜马拉雅签到", sub || "", body || ""); } catch (e) {} }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cookieFields(c) {
  return String(c || "").split(";").map((x) => x.trim().split("=")[0]).filter(Boolean);
}
function mergeCookie(oldC, newC) {
  const map = {};
  for (const part of String(oldC || "").split(";")) {
    const i = part.indexOf("="); if (i > 0) map[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  for (const part of String(newC || "").split(";")) {
    const i = part.indexOf("="); if (i > 0) map[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return Object.keys(map).map((k) => k + "=" + map[k]).join("; ");
}
const HEADER_WHITELIST = {
  "user-agent": "User-Agent",
  "referer": "Referer",
  "origin": "Origin",
  "x-xuid-fp": "X-Xuid-Fp",
};
function bodyFormat(body) {
  const s = String(body || "").trim();
  if (!s) return "empty";
  try {
    const o = JSON.parse(s);
    if (typeof o === "string") return "json-string";
    if (o && typeof o === "object") return Array.isArray(o) ? "json-array" : "json";
  } catch (e) {}
  if (/^[A-Za-z0-9_.-]+=[^&]*(&[A-Za-z0-9_.-]+=[^&]*)*$/.test(s)) return "form";
  return "other(len" + s.length + ")";
}
function bodyFieldNames(body) {
  const s = String(body || "").trim();
  if (!s) return [];
  try {
    const o = JSON.parse(s);
    if (o && typeof o === "object" && !Array.isArray(o)) return Object.keys(o);
    if (typeof o === "string") return bodyFieldNames(o);
  } catch (e) {}
  return s.split("&").map((x) => x.split("=")[0]).filter((x) => /^[A-Za-z0-9_.-]+$/.test(x));
}
function activityDiag() {
  const url = String($request.url || "");
  if (!/ximalaya\.com\//.test(url)) return null;
  const host = url.split("/")[2] || "";
  const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
  return {
    method: String($request.method || "GET").toUpperCase(),
    host,
    path,
    bodyFields: bodyFieldNames($request.body),
    bodyFormat: bodyFormat($request.body),
    at: Date.now(),
  };
}
function aidFromValue(v, depth) {
  if (v === null || v === undefined || depth > 4) return null;
  if (typeof v === "number" && v > 0) return v;
  if (typeof v === "string") {
    const s = v.trim();
    if (/^\d+$/.test(s)) return Number(s);
    // nested JSON string / form string / url-encoded payload
    let dec = s;
    try { dec = decodeURIComponent(s); } catch (e) {}
    if (dec !== s) { const r = aidFromValue(dec, depth + 1); if (r) return r; }
    try { const o = JSON.parse(s); const r = aidFromObject(o, depth + 1); if (r) return r; } catch (e) {}
    const m = s.match(/(?:^|[&?{,]\s*"?)(?:aid|activityId|actId)"?\s*[:=]\s*"?(\d+)/);
    return m ? Number(m[1]) : null;
  }
  if (typeof v === "object") return aidFromObject(v, depth + 1);
  return null;
}
function aidFromObject(o, depth) {
  if (!o || typeof o !== "object" || depth > 4) return null;
  for (const k of ["aid", "activityId", "actId"]) {
    if (o[k] !== undefined) { const r = aidFromValue(o[k], depth + 1); if (r) return r; }
  }
  for (const k of Object.keys(o)) {
    const r = aidFromValue(o[k], depth + 1);
    if (r) return r;
  }
  return null;
}
function extractAid() {
  const url = String($request.url || "");
  let m = url.match(/[?&](?:aid|activityId|actId)=(\d+)/);
  if (m) return Number(m[1]);
  const body = String($request.body || "");
  if (!body) return null;
  // JSON / nested JSON string / form (values may be encoded JSON)
  try { const r = aidFromValue(JSON.parse(body), 0); if (r) return r; } catch (e) {}
  for (const pair of body.split("&")) {
    const i = pair.indexOf("=");
    if (i < 0) continue;
    const k = pair.slice(0, i), v = pair.slice(i + 1);
    if (k === "aid" || k === "activityId" || k === "actId") { const r = aidFromValue(v, 0); if (r) return r; }
  }
  for (const pair of body.split("&")) {
    const i = pair.indexOf("=");
    if (i < 0) continue;
    const r = aidFromValue(pair.slice(i + 1), 0);
    if (r) return r;
  }
  m = body.match(/(?:aid|activityId|actId)"?\s*[:=]\s*"?(\d+)/);
  return m ? Number(m[1]) : null;
}
function diagText(st) {
  const list = Array.isArray(st.activityDiag) ? st.activityDiag : [];
  if (!list.length) return "最近活动接口: 无（进福利中心手动签到/做任务后重抓）";
  return "最近活动接口: " + list.map((x) =>
    x.method + " " + (x.host || "") + x.path + " " + (x.bodyFormat || "?") + " body字段[" + (x.bodyFields || []).join(",") + "]" +
    (x.aid ? " aid=" + x.aid : "")
  ).join("；");
}
function capture() {
  const headers = $request.headers || {};
  let cookie = "";
  const picked = {};
  for (const k of Object.keys(headers)) {
    const lk = k.toLowerCase();
    if (lk === "cookie") cookie = String(headers[k] || "");
    else if (HEADER_WHITELIST[lk] && String(headers[k] || "").trim()) {
      picked[HEADER_WHITELIST[lk]] = String(headers[k]).trim();
    }
  }
  const st = load();
  const now = Date.now();
  let changed = false;
  st.headers = st.headers && typeof st.headers === "object" ? st.headers : {};
  for (const k of Object.keys(picked)) {
    if (st.headers[k] !== picked[k]) { st.headers[k] = picked[k]; changed = true; }
  }
  const aidVal = extractAid();
  if (aidVal) {
    const u = String($request.url || "");
    const slot = /sign|check-?in/i.test(u) ? "signAid" : (/task/i.test(u) ? "taskAid" : "activityAid");
    if (st[slot] !== aidVal) { st[slot] = aidVal; changed = true; }
  }
  const diag = activityDiag();
  if (diag) {
    if (aidVal) diag.aid = aidVal;
    const list = Array.isArray(st.activityDiag) ? st.activityDiag : [];
    const key = diag.method + " " + (diag.host || "") + diag.path + " " + diag.bodyFields.join(",");
    const next = list.filter((x) => (x.method + " " + (x.host || "") + x.path + " " + (x.bodyFields || []).join(",")) !== key);
    next.unshift(diag);
    st.activityDiag = next.slice(0, 5);
    changed = true;
  }
  // 手动签到真实请求模板: 只存本机, 通知只报 host/path/body字段名。
  // 若 body 含签名/时间戳字段则不回放 (签名可能覆盖时间戳), 仅作诊断。
  const reqUrl = String($request.url || "");
  if (/sign|check-?in/i.test(reqUrl) && String($request.method || "").toUpperCase() === "POST") {
    const fields = bodyFieldNames($request.body);
    const risky = fields.some((f) => /sign|token|timestamp|nonce|date|time/i.test(f) && f !== "aid");
    const tpl = { url: reqUrl.split("?")[0], query: (reqUrl.split("?")[1] || ""),
      body: String($request.body || ""), fields, risky, at: now };
    if (JSON.stringify(st.signReq || {}) !== JSON.stringify(tpl)) { st.signReq = tpl; changed = true; }
  }
  cookie = cookie.replace(/%26/g, "&");
  const merged = cookie ? mergeCookie(st.cookie, cookie) : (st.cookie || "");
  if (!/1&_token=/.test(merged)) {
    if (now - (st.diagAt || 0) > 600000) {
      st.diagAt = now; save(st);
      notify("已看到喜马拉雅请求但没抓到 token",
        "host " + String($request.url || "").split("/")[2] + "，Cookie 字段: " + cookieFields(cookie).join(",") +
        "\n请求头: " + Object.keys(st.headers).join(",") + "\n" + diagText(st) + "\n请进签到/任务页刷新");
    } else if (changed) save(st);
    return;
  }
  if (merged !== st.cookie) { st.cookie = merged; st.capturedAt = now; changed = true; }
  if (changed || now - (st.notifyAt || 0) > 600000) {
    st.notifyAt = now; save(st);
    notify("CK 已获取", "Cookie 字段(" + cookieFields(merged).length + "): " + cookieFields(merged).join(",") +
      "\n请求头: " + Object.keys(st.headers).join(",") +
      "\naid: 签到 " + (st.signAid || "默认87") + " 任务 " + (st.taskAid || "默认112") + " 通用 " + (st.activityAid || "-") +
      "\n" + diagText(st));
  }
}

let COOKIE = "";
let SAVED_HEADERS = {};
function httpReq(method, url, body, ctype) {
  return new Promise((resolve) => {
    // 复用抓到的真实请求头白名单, 不再自造 UA (与 Cookie 设备信息不一致
    // 可能被奖励接口校验拦下); 没抓到就不带, 与上游 Cookie+Content-Type 一致。
    const headers = { Cookie: COOKIE };
    for (const k of Object.keys(SAVED_HEADERS)) headers[k] = SAVED_HEADERS[k];
    if (ctype) headers["Content-Type"] = ctype;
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
const postJson = (url, obj) => httpReq("POST", url, JSON.stringify(obj), "application/json");
const postForm = (url, body) => httpReq("POST", url, body, "application/x-www-form-urlencoded");
const retOf = (r) => (r.json ? r.json.ret : undefined);
const msgOf = (r) => (r.json && (r.json.msg || (r.json.data && r.json.data.msg))) || r.err || ("HTTP " + r.http);

async function run() {
  const st = load();
  COOKIE = st.cookie || "";
  SAVED_HEADERS = st.headers && typeof st.headers === "object" ? st.headers : {};
  if (!COOKIE) { notify("还没存 CK", "打开喜马拉雅 App 首页/签到页抓取 Cookie 后再跑"); return done(); }
  const lines = ["CK字段(" + cookieFields(COOKIE).length + "): " + cookieFields(COOKIE).join(","),
    "请求头: " + (Object.keys(SAVED_HEADERS).join(",") || "无（进福利中心重抓）"),
    diagText(st)];
  const signAid = st.signAid || st.activityAid || 87;
  const taskAid = st.taskAid || st.activityAid || 112;
  lines.push("aid: 签到 " + signAid + (st.signAid || st.activityAid ? "（抓取）" : "（默认）") +
    " 任务 " + taskAid + (st.taskAid || st.activityAid ? "（抓取）" : "（默认）"));

  // 签到: 有抓到的真实签到模板且无签名/时间字段时原样回放, 否则构造请求
  let sign;
  if (st.signReq && !st.signReq.risky && st.signReq.url) {
    lines.push("签到接口: 抓取模板 " + st.signReq.url.replace(/^https?:\/\//, "") +
      " body字段[" + (st.signReq.fields || []).join(",") + "]");
    const ct = bodyFormat(st.signReq.body) === "form"
      ? "application/x-www-form-urlencoded" : "application/json";
    sign = await httpReq("POST",
      st.signReq.url + (st.signReq.query ? "?" + st.signReq.query : ""),
      st.signReq.body || undefined, st.signReq.body ? ct : undefined);
  } else {
    if (st.signReq && st.signReq.risky) lines.push("签到接口: 已抓到但含签名/时间字段[" +
      (st.signReq.fields || []).join(",") + "]，不回放，用构造请求");
    sign = await postJson("https://hybrid.ximalaya.com/web-activity/signIn/v2/signIn?v=new", { aid: signAid });
  }
  const signMsg = sign.json && (sign.json.msg || (sign.json.data && sign.json.data.msg));
  if (retOf(sign) === 0) lines.push("签到成功" + (signMsg ? "：" + signMsg : ""));
  else if (/已签|already/i.test(String(msgOf(sign)))) lines.push("今日已签到");
  else lines.push("签到未成功 [" + retOf(sign) + "] " + msgOf(sign) + "（Cookie 可能失效，进 App 签到页重抓）");

  // 积分
  const pt = await httpReq("GET", "https://m.ximalaya.com/web-hybrid-server/api/point/info?aid=" + signAid);
  if (retOf(pt) === 0 && pt.json.data) lines.push("当前积分 " + pt.json.data.point);
  else lines.push("积分查询失败 [" + retOf(pt) + "] " + msgOf(pt));

  // 看广告任务 6 档
  let watch = 0, watchDone = false;
  for (let i = 0; i < 6; i++) {
    const tk = await postJson("https://m.ximalaya.com/web-activity/task/v2/genTaskToken", { aid: taskAid, taskId: 252 });
    const token = tk.json && tk.json.data && tk.json.data.token;
    if (retOf(tk) !== 0 || token === undefined || token === null || token === "") {
      lines.push("看广告取 token 失败 [" + retOf(tk) + "] " + msgOf(tk)); break;
    }
    await sleep(1000);
    const fin = await postJson("https://m.ximalaya.com/web-activity/task/v2/incrTaskProgress",
      { aid: taskAid, taskId: 252, token: String(token), progress: 1 });
    const status = fin.json && fin.json.data && fin.json.data.status;
    if (retOf(fin) === 0 && status === 0) watch++;
    else if (retOf(fin) === 0 && status === -1) { watchDone = true; break; }
    else { lines.push("看广告交还失败 [" + retOf(fin) + "] " + msgOf(fin)); break; }
    await sleep(1000);
  }
  lines.push("看广告 本次完成 " + watch + " 档" + (watchDone ? "，今日已满" : ""));

  // 特殊任务: 做动作后撤销, 再统一交还
  const acts = [];
  const act = async (name, p) => { try { const r = await p; acts.push(name + (retOf(r) === 0 ? "✓" : "✗" + retOf(r))); } catch (e) { acts.push(name + "✗"); } };
  await act("分享", httpReq("GET", "https://mobile.ximalaya.com/thirdparty-share/share/content?srcId=422711158&srcType=7&subType=1098&tpName=weixin"));
  await act("收藏", postJson("https://mobile.ximalaya.com/general-relation-service/track/collect/add/1667873518984", { relatedId: 423641159, businessType: 100 }));
  await act("取消收藏", postJson("https://mobile.ximalaya.com/general-relation-service/track/collect/delete/1667873518984", { relatedId: 423641159, businessType: 100 }));
  await act("动态点赞", postJson("https://mobile.ximalaya.com/chaos/v2/feed/praise/create", { feedId: 217014623 }));
  await act("取消动态点赞", postJson("https://mobile.ximalaya.com/chaos/v2/feed/praise/delete", { feedId: 217014623 }));
  await act("声音点赞", postForm("https://mobile.ximalaya.com/favourite-business/favorite/track", "favorite=1&trackId=423641159"));
  await act("取消声音点赞", postForm("https://mobile.ximalaya.com/favourite-business/favorite/track", "favorite=0&trackId=423641159"));
  await act("关注", postForm("https://mobile.ximalaya.com/mobile/follow", "bizType=11&isFollow=1&toUid=2342717"));
  await act("取关", postForm("https://mobile.ximalaya.com/mobile/follow", "bizType=13&isFollow=0&toUid=2342717"));
  // 评论后删除
  let commentId = 0;
  const uidR = await httpReq("GET", "https://passport.ximalaya.com/user-http-app/v1/nickname/info");
  const uid = uidR.json && uidR.json.data && uidR.json.data.uid;
  if (uid) {
    const cm = await postForm("https://mobile.ximalaya.com/comment-mobile/v1/create",
      "content=" + encodeURIComponent("真不错呀") + "&source=0&synchaos=1&timeStampType=1&trackId=424771991&uid=" + uid);
    if (retOf(cm) === 0) commentId = cm.json.id;
    acts.push("评论" + (commentId ? "✓" : "✗" + retOf(cm)));
    if (commentId) await act("删评论", postForm("https://mobile.ximalaya.com/comment-mobile/delete", "commentId=" + commentId + "&trackId=424771991"));
  } else acts.push("评论✗(uid)");

  await postJson("https://m.ximalaya.com/web-activity/task/v2/taskRecords?tag=pc", { aid: taskAid });
  let handed = 0;
  const taskIds = [96, 168, 169, 170, 171, 336];
  for (const id of taskIds) {
    const r = await postJson("https://m.ximalaya.com/web-activity/task/v2/drawTaskAward", { aid: taskAid, taskId: id });
    const status = r.json && r.json.data && r.json.data.status;
    if (retOf(r) === 0 && (status === 0 || status === 1)) handed++;
    await sleep(500);
  }
  lines.push("特殊任务 交还 " + handed + "/" + taskIds.length + "（" + acts.join(" ") + "）");
  if (handed < taskIds.length) lines.push("未交还的以 App 内任务页完成度为准");

  notify("运行完成", lines.join("\n"));
  done();
}

if (typeof $request !== "undefined" && $request && $request.url) {
  try { capture(); } catch (e) {}
  done({});
} else {
  run().catch((e) => { notify("运行异常", String(e)); done(); });
}
