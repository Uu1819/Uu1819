// 哈啰出行福利中心签到 (Surge/Loon)
// 2026-12-30 移植自 yang7758258/ohhh_QL-Script hellobike_welfare.js (2026-11-15 首发,
// 2026-12-09 更新, 明文纯 HTTP, 服务端无签名校验)。替代 Paperclip 版 (只有签到,
// 且抓取从未触发): 本版签到 + 拆红包看视频阶梯 (默认当日刷满) + 看视频抵扣
// (支付宝轻视频, 默认 10 档) + 积分/奖励金结算, 合并一条通知如实报服务端结果。
// 2026-12-30 合并旧 Paperclip 版宝箱 + 限时礼物 (common.welfare.query/open.treasure.box,
// common.welfare.banner.gift): 全功能 cron 09:17/20:17 跑签到+视频+宝箱/礼物并汇总通知;
// 轻量 cron 每 5 分钟只在到点时领宝箱/礼物 (凌晨顺带首签), 无收获静默不通知。
// 凭证: 微信小程序「哈啰出行」福利中心请求头 token (32 位十六进制) + cityCode/adCode,
// 由本模块 http-request 抓取存本机。token 失效时通知明说, 重开福利中心自动重抓。
const HB_KEY = "hellobike_welfare_v1";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI MiniProgramEnv/Windows WindowsWechat/WMPF WindowsWechat(0x63090a13) UnifiedPCWindowsWechat(0xf2541f38) XWEB/25819 miniProgram/wxb937e3d0b3ca117e";
const CLIENT = { from: "h5", systemCode: 64, platform: 2, version: "7.0.30", appVer: "7.0.75", adAppId: "taro-ad-component", lon: 116.397428, lat: 39.90923 };
const ACT = { checkToken: "user.login.checkToken", sign: "common.welfare.sign", signInfo: "common.welfare.new.signInfo", point: "user.taurus.pointInfo", alipay: "common.welfare.queryAlipayLightVideo", boxQuery: "common.welfare.query.treasure.box", boxOpen: "common.welfare.open.treasure.box", gift: "common.welfare.banner.gift", adShow: "adx.ssp.show", adCallback: "adx.ssp.callback" };

let doneCalled = false;
function done(v) { if (doneCalled) return; doneCalled = true; if (typeof $done !== "function") return; if (v !== undefined) $done(v); else $done(); }
function load() { try { const o = JSON.parse($persistentStore.read(HB_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
function save(st) { try { $persistentStore.write(JSON.stringify(st), HB_KEY); } catch (e) {} }
function notify(sub, body) { try { $notification.post("哈啰签到", sub || "", body || ""); } catch (e) {} }
function hdr(headers, name) { const t = name.toLowerCase(); for (const k of Object.keys(headers || {})) if (k.toLowerCase() === t) return String(headers[k] || ""); return ""; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const between = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
function makeRequestId() { let s = "5T1"; for (let i = 0; i < 13; i++) s += B62[Math.floor(Math.random() * 62)]; return s; }
function makeSid() { const hex = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join(""); return hex(8) + "-" + hex(4) + "-4" + hex(3) + "-" + ((8 + Math.floor(Math.random() * 4)).toString(16)) + hex(3) + "-" + hex(12); }

// ---- 抓取 ----
if (typeof $request !== "undefined" && $request && $request.headers) {
  const st = load();
  let token = hdr($request.headers, "token");
  let cityCode = st.cityCode || "", adCode = st.adCode || "";
  try {
    const q = new URL($request.url || "").searchParams;
    if (!token && q.get("token")) token = q.get("token");
    if (q.get("cityCode")) cityCode = q.get("cityCode");
    if (q.get("adCode")) adCode = q.get("adCode");
  } catch (e) {}
  try {
    const body = JSON.parse($request.body || "{}");
    if (!token && body.token) token = String(body.token);
    const geo = (body.device && body.device.geo) || {};
    if (geo.city) cityCode = String(geo.city);
    if (geo.ad) adCode = String(geo.ad);
    if (body.cityCode) cityCode = String(body.cityCode);
    if (body.adCode) adCode = String(body.adCode);
  } catch (e) {}
  const score = (t) => /^[0-9a-fA-F]{32}$/.test(t || "") ? 3 : (t || "").length >= 32 ? 2 : (t || "").length >= 16 ? 1 : 0;
  if (score(token) && score(token) >= score(st.token)) {
    const changed = st.token !== token || st.cityCode !== cityCode || st.adCode !== adCode;
    const now = Date.now();
    if (changed || now - (st.notifyAt || 0) > 600000) {
      save(Object.assign({}, st, { token, cityCode, adCode, capturedAt: changed ? now : (st.capturedAt || now), notifyAt: now, warned: changed ? false : st.warned }));
      notify("CK 已获取", "token 已存" + (cityCode ? "，cityCode " + cityCode : "（未抓到 cityCode，用默认）"));
    }
  } else if (/hellobike\.com/.test($request.url || "")) {
    const now = Date.now();
    if (now - (st.diagAt || 0) > 600000) {
      save(Object.assign({}, st, { diagAt: now }));
      let hostPath = "";
      try { const u = new URL($request.url); hostPath = u.host + u.pathname; } catch (e) {}
      notify("已看到哈啰请求但没抓到 token", hostPath + "；token 头" + (token ? "长度 " + token.length + "（格式不合用）" : "缺失") + "。请在哈啰 App「福利中心」页停留/刷新，把这条发我");
    }
  }
  done({});
} else {
  const argStr = typeof $argument === "string" ? $argument : JSON.stringify(typeof $argument === "object" && $argument ? $argument : {});
  const light = /mode=light/.test(argStr);
  (light ? lightMain() : main()).then(() => done()).catch((e) => { if (!light) notify("运行失败", String((e && e.message) || e)); else console.log("哈啰轻量运行失败: " + String((e && e.message) || e)); done(); });
}

function post(st, action, body, extra) {
  return new Promise((resolve, reject) => {
    const headers = Object.assign({
      accept: "application/json, text/plain, */*", "content-type": "application/json",
      origin: "https://m.hellobike.com", referer: "https://m.hellobike.com/",
      "accept-language": "zh-CN,zh;q=0.9", "user-agent": UA, requestid: makeRequestId(),
      token: st.token, xweb_xhr: "1",
    }, extra || {});
    $httpClient.post({ url: "https://api.hellobike.com/api?" + action, headers, body: JSON.stringify(body), timeout: 20 }, (err, resp, data) => {
      if (err) return reject(new Error(String(err)));
      try { resolve(JSON.parse(data)); } catch (e) { reject(new Error("响应非 JSON (" + (resp && resp.status) + ")")); }
    });
  });
}
function base(st, action, extra) {
  return Object.assign({ from: CLIENT.from, systemCode: CLIENT.systemCode, platform: CLIENT.platform, version: CLIENT.version, action, token: st.token }, extra || {});
}
function device(st, full) {
  const b = { ua: UA, carrier: 0, connectionType: 2, make: "microsoft", os: "windows", geo: { lon: CLIENT.lon, lat: CLIENT.lat, ad: st.adCode || "430211", city: st.cityCode || "0733" } };
  if (full) Object.assign(b, { osv: "", screen: { width: 400, height: 747 }, deviceModel: "microsoft", language: "zh_CN" });
  return b;
}
function adExtra(st, mod) {
  const bizExtra = JSON.stringify({ userTaskId: mod.taskCode, business_line: mod.businessLine, userGuid: st.userGuid || "", systemCode: CLIENT.systemCode, version: CLIENT.version, cityCode: st.cityCode || "0733", eventCode: "benefit_center_rewarded_ad_event" });
  return JSON.stringify({ userTaskId: mod.taskCode, business_line: mod.businessLine, bizExtra });
}
async function adCallback(st, mod, pack, type, timing) {
  const tracker = pack.tracker;
  const eventExt = { adTaskType: "rewarded_video" };
  if (timing && timing.loadDuration) eventExt.loadDuration = timing.loadDuration;
  if (timing && timing.showDuration) eventExt.showDuration = timing.showDuration;
  eventExt.extra = adExtra(st, mod);
  const creative = { task_name: tracker.task_name, child_task_id: tracker.child_task_id, task_id: tracker.task_id, child_task_name: tracker.child_task_name, params: tracker.params, creativeId: pack.creativeId, traceId: pack.traceId, serverTimeStamp: pack.serverTimeStamp, pageId: pack.pageId, callBackType: type, eventTime: Date.now(), thirdPartnerAdUnitId: pack.thirdUnit, eventExt };
  if (!tracker.traceId && !tracker.params) return { code: -1, msg: "缺少 tracker" };
  return post(st, ACT.adCallback, { action: ACT.adCallback, token: st.token, device: device(st, true), app: { appId: CLIENT.adAppId, systemCode: String(CLIENT.systemCode), ver: CLIENT.appVer }, impCallBackInfos: [{ impId: mod.unitId, creativeCallBackInfos: [creative] }], systemCode: String(CLIENT.systemCode) }, { sid: makeSid() });
}
async function videoRound(st, mod) {
  const show = await post(st, ACT.adShow, { impIds: [mod.unitId], device: device(st, false), app: { appId: CLIENT.adAppId, systemCode: String(CLIENT.systemCode), ver: CLIENT.appVer }, action: ACT.adShow, systemCode: String(CLIENT.systemCode), token: st.token }, { sid: makeSid() });
  if (show.code !== 0) throw new Error("广告下发失败：" + (show.msg || show.code));
  const data = show.data || {};
  const adm = (data.adm || [])[0];
  const creative = adm && (adm.creative || [])[0];
  if (!creative) return { state: "skip", reward: 0, text: "无广告填充（稍后再试）" };
  const tracker = creative.tracker || {};
  let params = {};
  try { params = JSON.parse(tracker.params || "{}"); } catch (e) {}
  if (params.user_guid && st.userGuid !== params.user_guid) { st.userGuid = params.user_guid; save(st); }
  const pack = { creativeId: creative.id || "", tracker, traceId: data.traceId || params.auction_id || "", serverTimeStamp: String(data.timestamp || Date.now()), pageId: (adm.ext && adm.ext.pageId) || "Welfare", thirdUnit: ((data.resourceMappings || {})[creative.id] || {}).thirdPartnerAdUnitId || "" };
  const startedAt = Date.now();
  await adCallback(st, mod, pack, "INSPIRE_LOAD", {});
  await sleep(between(800, 1600));
  await adCallback(st, mod, pack, "INSPIRE_SHOWED", { loadDuration: Date.now() - startedAt });
  const showDuration = between(14000, 19000);
  await sleep(showDuration);
  const doneRes = await adCallback(st, mod, pack, "INSPIRE_COMPLETE", { showDuration });
  if (!doneRes || doneRes.code !== 0) return { state: "fail", reward: 0, text: "回调失败：" + ((doneRes && doneRes.msg) || "未知") };
  const stage = (mod.stages || [])[mod.progress];
  return { state: "ok", reward: stage ? Number(stage.totalAmount || 0) : 0, text: "" };
}
async function signInfo(st) {
  const res = await post(st, ACT.signInfo, base(st, ACT.signInfo, { newWelfare: true, manufacturer: "" }));
  if (res.code !== 0) throw new Error("签到信息失败：" + (res.msg || res.code));
  return res.data || {};
}
function videoModules(info) {
  const list = [];
  for (const mod of (info && info.moduleInfo) || []) {
    const it = mod.information || {};
    if (!mod.advertisementUnitId || !it.taskCode) continue;
    const stages = it.stageOffers || [];
    list.push({ source: "welfare", label: String(mod.moduleName || it.mainTitle || "看视频").replace(/领奖$/, ""), unitId: mod.advertisementUnitId, taskCode: it.taskCode, businessLine: "mars", progress: Number(it.currentProgress || 0), total: Number(it.totalProgress || stages.length || 0), stages });
  }
  return list;
}
async function runVideo(st, mod, cap) {
  const remaining = Math.max(0, mod.total - mod.progress);
  if (!remaining) return { reward: 0, text: "本周期已满档（" + mod.progress + "/" + mod.total + "）" };
  const rounds = Math.min(remaining, cap);
  let gained = 0, doneCount = 0;
  for (let i = 0; i < rounds; i++) {
    const res = await videoRound(st, mod);
    if (res.state === "skip") { if (!doneCount) return { reward: 0, text: res.text }; break; }
    if (res.state !== "ok") return { reward: gained, text: "完成 " + doneCount + " 档后" + res.text };
    gained += res.reward; doneCount++;
    try {
      const fresh = await signInfo(st);
      const hit = videoModules(fresh).find((m) => m.taskCode === mod.taskCode);
      if (hit) { mod.progress = hit.progress; mod.stages = hit.stages; } else mod.progress++;
    } catch (e) { mod.progress++; }
    if (mod.total && mod.progress >= mod.total) break;
    if (i < rounds - 1) await sleep(between(3000, 6000));
  }
  return { reward: gained, text: "完成 " + doneCount + " 档（" + mod.progress + "/" + mod.total + "）" + (gained ? " +" + gained : "") };
}


// ---- 宝箱 / 限时礼物 (旧 Paperclip 版接口, 参数口径照旧版) ----
function bjDay(t) { return new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10); }
function bjClock(t) { return new Date(t + 8 * 3600 * 1000).toISOString().slice(11, 16); }
function ensureDay(st) {
  const today = bjDay(Date.now());
  if (st.hbDay !== today) { st.hbDay = today; st.boxN = 0; st.box = 0; st.boxDone = false; st.giftN = 0; st.warned = false; st.signWarned = false; }
  st.boxN = st.boxN || 0; st.box = st.box || 0; st.boxNext = st.boxNext || 0; st.giftN = st.giftN || 0; st.giftNext = st.giftNext || 0;
  return today;
}
function oldBase(st, action, extra) { return Object.assign({ from: "h5", systemCode: 61, platform: 4, version: "7.0.95", action, token: st.token }, extra || {}); }
function auth103(res) { return res && String(res.code) === "103"; }
// 到点才请求; 返回 {claimed, authFail, earned}
async function claimBoxGift(st, lines) {
  const now = Date.now();
  let claimed = false, earned = 0;
  if (now >= st.boxNext && !st.boxDone) {
    const q = await post(st, ACT.boxQuery, oldBase(st, ACT.boxQuery));
    if (auth103(q)) return { claimed, authFail: true, earned };
    const b = (q && q.code === 0 && q.data) || null;
    if (!b) { lines.push("宝箱：查询失败 " + ((q && (q.msg || q.code)) || "无响应")); st.boxNext = now + 5 * 60 * 1000; }
    else if (!b.show || b.todayOpenCount >= b.maxDailyCount) { st.boxDone = true; lines.push("宝箱：今天已开满 " + b.todayOpenCount + " 次"); }
    else if (b.status === "AVAILABLE") {
      const o = await post(st, ACT.boxOpen, oldBase(st, ACT.boxOpen, { boxType: 1 }));
      if (auth103(o)) return { claimed, authFail: true, earned };
      const od = (o && o.data) || {};
      if (o && o.code === 0 && od.success) {
        st.boxN += 1; st.box += Number(od.rewardAmount) || 0; earned += Number(od.rewardAmount) || 0;
        st.boxNext = Number(od.nextAvailableTime) || now + 5 * 60 * 1000; claimed = true;
        lines.push("宝箱：+" + od.rewardAmount + " 奖励金（今天第 " + od.todayOpenCount + " 次）");
      } else { st.boxNext = now + 5 * 60 * 1000; lines.push("宝箱：没开成 " + ((o && (o.msg || o.code)) || "") + "，稍后再试"); }
    } else { st.boxNext = Number(b.nextAvailableTime) || now + 5 * 60 * 1000; lines.push("宝箱：冷却中，" + bjClock(st.boxNext) + " 可开"); }
  }
  if (Date.now() >= st.giftNext) {
    const g = await post(st, ACT.gift, oldBase(st, ACT.gift));
    if (auth103(g)) return { claimed, authFail: true, earned };
    if (g && g.code === 0 && g.data && g.data.nextCycleStartTime) {
      st.giftN += 1; st.giftNext = Number(g.data.nextCycleStartTime); claimed = true;
      lines.push("限时礼物：已领取，下一轮 " + bjClock(st.giftNext));
    } else if (g && g.code === 0) { st.giftNext = Date.now() + 5 * 60 * 1000; lines.push("限时礼物：还没到下一轮"); }
    else { st.giftNext = Date.now() + 5 * 60 * 1000; lines.push("限时礼物：领取失败 " + ((g && (g.msg || g.code)) || "无响应")); }
  }
  return { claimed, authFail: false, earned };
}
function authFailNotify(st) {
  if (!st.warned) { st.warned = true; save(st); notify("登录态已失效", "打开哈啰 App「福利中心」页自动重抓"); }
}
// 轻量 cron (每 5 分钟): 凌晨首签 + 到点领宝箱/礼物; 无收获静默
async function lightMain() {
  console.log("[哈啰] 轻量心跳 " + new Date().toLocaleString("zh-CN", { hour12: false }));
  const st = load();
  if (!st.token) { console.log("[哈啰] 轻量跳过: 无 token"); return; }
  const today = ensureDay(st);
  if (st.lockAt && Date.now() - st.lockAt < 15 * 60 * 1000) return; // 全功能运行中, 不并发
  const lines = [];
  let signedNow = false;
  if (st.signDay !== today) {
    const r = await post(st, ACT.sign, oldBase(st, ACT.sign, { newWelfare: true }));
    if (auth103(r)) { authFailNotify(st); return; }
    const d = (r && r.code === 0 && r.data) || null;
    if (d) {
      st.signDay = today;
      if (d.doSignThisTime) { signedNow = true; lines.push("每日签到：+" + (Number(d.bountyCountToday) || 0) + " 奖励金" + (d.title ? "（" + d.title + "）" : "")); }
    } else if (!st.signWarned) { st.signWarned = true; save(st); notify("签到失败", (r && (r.msg || ("code=" + r.code))) || "无响应"); return; }
  }
  const due = (Date.now() >= st.boxNext && !st.boxDone) || Date.now() >= st.giftNext;
  let claimed = false;
  if (due) {
    const r = await claimBoxGift(st, lines);
    claimed = r.claimed;
    if (r.authFail) { save(st); authFailNotify(st); return; }
  }
  save(st);
  if (!signedNow && !claimed) { if (lines.length) console.log(lines.join("\n")); return; }
  if (st.boxN || st.giftN) lines.push("今天累计：" + [st.boxN ? "宝箱 " + st.boxN + " 次 +" + st.box : "", st.giftN ? "限时礼物 " + st.giftN + " 次" : ""].filter(Boolean).join(" · "));
  try { const me = await post(st, ACT.point, base(st, ACT.point, { pointType: 1 })); if (me.code === 0 && me.data) lines.push("奖励金 " + me.data.points + "（¥" + me.data.amount + "）"); } catch (e) {}
  notify(signedNow ? "签到成功" : "宝箱/礼物已领", lines.join("\n"));
}

async function main() {
  const st = load();
  if (!st.token) { notify("还没存 CK", "打开哈啰 App「福利中心」页一次完成抓取"); return; }
  const today = ensureDay(st);
  st.lockAt = Date.now(); save(st);
  const lines = [];
  let earned = 0, pointsBefore = null;
  try { const me = await post(st, ACT.point, base(st, ACT.point, { pointType: 1 })); if (me.code === 0 && me.data) pointsBefore = Number(me.data.points); } catch (e) {}
  try {
    const chk = await post(st, ACT.checkToken, { from: "weChat", action: ACT.checkToken, oldToken: st.token, systemCode: String(CLIENT.systemCode) });
    if (!(chk.code === 0 && chk.data === true)) { st.lockAt = 0; save(st); notify("登录态已失效", "重开哈啰 App「福利中心」页自动重抓"); return; }
  } catch (e) { lines.push("登录态探活失败（继续跑）：" + e.message); }
  const info = await signInfo(st);
  // 签到
  if (info.didSignToday) { st.signDay = today; lines.push("签到：今日已签 · " + (info.signBtnText || "明天再来")); }
  else {
    const res = await post(st, ACT.sign, base(st, ACT.sign, { newWelfare: true }));
    if (res.code === 0) { st.signDay = today; const c = Number((res.data && res.data.bountyCountToday) || info.bountyCountToday || 0); earned += c; lines.push("签到：成功" + ((res.data && res.data.title) ? " · " + res.data.title : "") + (c ? " +" + c : "")); }
    else if (/已签|重复/.test(res.msg || "")) { st.signDay = today; lines.push("签到：今日已签"); }
    else lines.push("签到：失败 " + (res.msg || res.code));
  }
  // 宝箱 + 限时礼物
  try { const r = await claimBoxGift(st, lines); earned += r.earned; if (r.authFail) lines.push("宝箱/礼物：登录态已失效"); } catch (e) { lines.push("宝箱/礼物：异常 " + e.message); }
  save(st);
  // 拆红包看视频阶梯（刷满）
  const mods = videoModules(info);
  if (!mods.length) lines.push("看视频：当前账号无激励视频任务");
  for (const mod of mods) {
    try { const r = await runVideo(st, mod, Infinity); earned += r.reward; lines.push(mod.label + "：" + r.text); }
    catch (e) { lines.push(mod.label + "：异常 " + e.message); }
  }
  // 看视频抵扣（支付宝轻视频，10 档）
  try {
    const res = await post(st, ACT.alipay, base(st, ACT.alipay));
    const data = res.code === 0 ? res.data : null;
    if (data && data.userGuid && st.userGuid !== data.userGuid) { st.userGuid = data.userGuid; save(st); }
    if (!data || !data.adResourceId || !data.taskCode) lines.push("看视频抵扣：当前账号未开放");
    else {
      const mod = { source: "alipay", label: "看视频抵扣", unitId: data.adResourceId, taskCode: data.taskCode, businessLine: "welfareCenter", progress: Number(data.watchedCount || 0), total: Number(data.maxPeriodCount || 0), stages: [] };
      const r = await runVideo(st, mod, 10); earned += r.reward; lines.push("看视频抵扣：" + r.text);
    }
  } catch (e) { lines.push("看视频抵扣：异常 " + e.message); }
  // 结算
  try {
    const me = await post(st, ACT.point, base(st, ACT.point, { pointType: 1 }));
    if (me.code === 0 && me.data) {
      const delta = pointsBefore === null || me.data.points === undefined ? earned : Number(me.data.points) - pointsBefore;
      if (st.boxN || st.giftN) lines.push("今天累计：" + [st.boxN ? "宝箱 " + st.boxN + " 次 +" + st.box : "", st.giftN ? "限时礼物 " + st.giftN + " 次" : ""].filter(Boolean).join(" · "));
      lines.push("余额：" + me.data.points + " 积分 / " + me.data.amount + " 元（本次 +" + delta + "）");
      st.lockAt = 0; save(st);
      notify(delta ? "本次 +" + delta + " 积分" : "运行完成", lines.join("\n"));
      return;
    }
    lines.push("余额：读取失败 " + (me.msg || me.code));
  } catch (e) { lines.push("余额：读取失败 " + e.message); }
  st.lockAt = 0; save(st);
  notify(earned ? "本次 +" + earned + " 积分" : "运行完成", lines.join("\n"));
}
