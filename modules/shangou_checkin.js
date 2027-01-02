// 淘宝闪购/饿了么签到 (Surge/Loon)
// 2026-12-30 移植自 yang7758258/ohhh_QL-Script shangou_daily.js v1.7
// (2026-12-22 更新, 明文纯 HTTP) + shangou_qx_ck.js 抓取思路。
// 功能: 闪购抽免单 (签到领机会+抽免单卡+任务) + 幸运星 (签到+任务领奖+夺宝抽奖),
// H5 mtop 网关 waimai-guide.ele.me, sign=md5(token&t&appKey&data),
// token=_m_h5_tk 下划线前半段, 纯 JS MD5 现算; 默认微信小程序环境伪装
// (上游实测: 桌面/App UA 会被判 405 行为受限并弹 TMD 滑块)。
// 参数(argument): lottery=1 夺宝(默认开,0关) tasks=1 任务 drawMax=6 免单抽卡上限
//   lat/lng/cityId 位置 x5sec 手填滑块票据。
// 不移植: 作者助力 P2P(给作者助力非本人收益)、住宅代理/平板 Frida 桥接(服务端形态)。
// 凭证: 打开饿了么 App 或微信「饿了么/淘宝闪购」小程序的免单/幸运星活动页,
// 本模块累积抓取 Cookie (需 SID+cookie2+unb) 与 x-umt 等真机令牌存本机;
// _m_h5_tk 由脚本用业务接口握手自动申领/续期。
// 风控: 手机直连是住宅 IP, 比机房 IP 占优; 若幸运星任务撞 TMD 滑块
// (FAIL_SYS_USER_VALIDATE), 在 App/小程序里手动过一次滑块后重开活动页,
// 抓到的 x5sec 会自动并入 Cookie 再跑。通知如实报服务端 ret, 不假成功。
const SG_KEY = "shangou_v1";
const GATEWAY = "https://waimai-guide.ele.me";
const APP_KEY = "12574478";
const JSV = "2.7.5";
const MP_APPID = "wxece3a9a4c82f58c9";
const ARGS = (() => { const o = {}; try { for (const kv of String(typeof $argument !== "undefined" ? $argument : "").split("&")) { const i = kv.indexOf("="); if (i > 0) o[kv.slice(0, i).trim()] = decodeURIComponent(kv.slice(i + 1)); } } catch (e) {} return o; })();
const flagOn = (v, d) => v === undefined || v === "" ? d : !/^(0|off|false|no)$/i.test(String(v).trim());
const CFG = {
  lottery: flagOn(ARGS.lottery, true),
  tasks: flagOn(ARGS.tasks, true),
  drawMax: Math.max(1, Math.min(20, Number(ARGS.drawMax) || 6)),
  lat: Number(ARGS.lat) || 39.90923,
  lng: Number(ARGS.lng) || 116.397428,
  cityId: Number(ARGS.cityId) || 126,
  x5sec: String(ARGS.x5sec || "").trim().replace(/^x5sec=/, ""),
  // 设备指纹: 本机抓取自动保存(最安全); 参数手填自己的可覆盖, 无写死/合成指纹
  umt: String(ARGS.umt || "").trim(),
  utdid: String(ARGS.utdid || "").trim(),
  eleua: String(ARGS.eleua || "").trim(),
  ua: String(ARGS.ua || "").trim(),
};
const LAT = CFG.lat, LNG = CFG.lng, CITY_ID = CFG.cityId;
const ETMD = {
  bizScene: "ETMD", version: "1.10.29", collectionId: "2602",
  signQuery: ["mtop.koubei.interactioncenter.sign.component.querysigninfo", "1.0", "alscTE55RJS59KBpKaL4kk"],
  signDo: ["mtop.koubei.interactioncenter.sign.component.recordsignin", "1.1", "alscTE55RJS59KBpKaL4kk"],
  home: ["mtop.alsc.interact.et.md.homepage", "1.0", "alsc6AD8Rni21gsqJ5rceg"],
  draw: ["mtop.ele.growth.fission.client.etmd.et.icondraw", "1.0", "alsc6AD8Rni21gsqJ5rceg"],
};
const LUCKY = {
  bizScene: "interact_center", pageVersion: "1.4.34", fallbackCollectionId: "3112",
  home: "mtop.alsc.interact.et.interact.center.homepage",
  signInReceive: "mtop.alsc.interact.playapp.signin.component.signinandreceive",
  signInOnly: "mtop.alsc.interact.playapp.signin.component.recordsignin",
  signQuery: "mtop.alsc.interact.playapp.signin.component.querysignin",
  lotteryDraw: "mtop.alsc.interact.playapp.reward.lottery.draw",
};
const TASK = {
  query: "mtop.ele.biz.growth.task.core.querytask",
  pageview: "mtop.ele.biz.growth.task.event.pageview",
  trigger: "mtop.ele.biz.growth.task.event.trigger",
  prize: "mtop.ele.biz.growth.task.core.receiveprize",
};
const ASAC = {
  SIGNIN: "alsc3Lhy681SA5TT4iLHgL3", PRIZE: "alscadOjfleDPawx9zVoT0",
  PAGEVIEW: "alscFS8BNTO6jivYS7XOAM", TRIGGER: "2A21607NIIT1ND5C4YXJ6C",
  LOTTERY: "alscdZLQXT9DEAlXvQQOLO",
};
const CPN_CODES = ["PLAY_NOTICE_CPN", "INTERACT_RESOURCE_CPN", "MORE_MENU_CPN",
  "STAR_MSG_CONTENT_CPN", "PLAY_RESOURCE_CPN", "INTERACT_CENTER_SKIN_COMPONENT",
  "INTERACT_CENTER_BUBBLE", "INTERACT_CENTER_LOTTERY"];
const RISK_RE = /FAIL_BIZ_USER_RISK|RISK_USER|USER_RISK|risk_check_error|用户存在风险/;
const ALREADY_RE = /HAS_SIGN_IN|ALREADY|REPEAT|已经签到|已签到/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pace = (a, b) => sleep(a + Math.random() * (b - a));
const pickNumber = (...vals) => {
  for (const v of vals) { const n = Number(v); if (Number.isFinite(n) && n !== 0) return n; }
  return 0;
};

let doneCalled = false;
function done(v) {
  if (doneCalled) return;
  doneCalled = true;
  if (typeof $done !== "function") return;
  if (v !== undefined) $done(v); else $done();
}
function load() {
  try { const o = JSON.parse($persistentStore.read(SG_KEY) || "{}"); return o && typeof o === "object" ? o : {}; }
  catch (e) { return {}; }
}
function save(st) { try { $persistentStore.write(JSON.stringify(st), SG_KEY); } catch (e) {} }
function notify(sub, body) { try { $notification.post("淘宝闪购签到", sub || "", body || ""); } catch (e) {} }
function hdr(headers, name) {
  const t = name.toLowerCase();
  for (const k of Object.keys(headers || {})) if (k.toLowerCase() === t) return headers[k];
  return "";
}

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

// ---- Cookie 工具 ----
function parseCookie(str) {
  const list = [];
  for (const part of String(str || "").split(";")) {
    const p = part.trim();
    const eq = p.indexOf("=");
    if (eq <= 0) continue;
    list.push({ name: p.slice(0, eq).trim(), value: p.slice(eq + 1) });
  }
  return list;
}
function cookieSet(list, name, value) {
  const hit = list.find((x) => x.name === name);
  if (hit) hit.value = value; else list.push({ name, value });
}
function cookieGet(list, name) {
  const hit = list.find((x) => x.name === name);
  return hit ? hit.value : "";
}
const serialize = (list) => list.filter((x) => x.name).map((x) => x.name + "=" + x.value).join("; ");

function capture() {
  const st = load();
  const list = parseCookie(st.cookie || "");
  let changed = false;
  for (const c of parseCookie(String(hdr($request.headers, "cookie") || ""))) {
    if (cookieGet(list, c.name) !== c.value) changed = true;
    cookieSet(list, c.name, c.value);
  }
  // 响应头 Set-Cookie: _m_h5_tk / x5sec 等续期字段
  if (typeof $response !== "undefined" && $response && $response.headers) {
    let sc = hdr($response.headers, "set-cookie");
    if (sc) {
      if (!Array.isArray(sc)) sc = String(sc).split(/\n|,(?=\s*[A-Za-z0-9_\-]+=)/);
      for (const line of sc) {
        const first = String(line).split(";")[0];
        const eq = first.indexOf("=");
        if (eq <= 0) continue;
        const name = first.slice(0, eq).trim();
        const value = first.slice(eq + 1).trim();
        if (name && value && cookieGet(list, name) !== value) { cookieSet(list, name, value); changed = true; }
      }
    }
  }
  const device = Object.assign({}, st.device || {});
  for (const h of ["x-umt", "x-utdid", "x-ele-ua", "user-agent", "alipayminimark", "mini-janus", "x-mini-wua", "bx-umidtoken", "x-bx-umidtoken"]) {
    const v = hdr($request.headers, h);
    if (v && device[h] !== String(v)) { device[h] = String(v); changed = true; }
  }
  if (!changed && st.cookie) return;
  const cookie = serialize(list);
  const ready = !!(cookieGet(list, "SID") && cookieGet(list, "cookie2") && cookieGet(list, "unb"));
  const wasReady = !!st.ready;
  save(Object.assign({}, st, { cookie, device, ready, capturedAt: Date.now() }));
  if (ready && !wasReady) {
    const fp = [];
    if (CFG.umt || device["x-umt"]) fp.push("umt");
    if (CFG.utdid || device["x-utdid"]) fp.push("utdid");
    if (CFG.eleua || device["x-ele-ua"]) fp.push("ele-ua");
    if (CFG.ua || device["user-agent"]) fp.push("ua");
    notify("CK 已获取", "含 SID/cookie2/unb，本机指纹 " +
      (fp.length ? fp.join("/") : "未抓到(逛活动页补，缺指纹领奖可能被风控)") +
      (cookieGet(list, "x5sec") ? " + x5sec" : ""));
  } else if (!ready && Date.now() - (st.diagAt || 0) > 600000) {
    const missing = ["SID", "cookie2", "unb"].filter((n) => !cookieGet(list, n));
    save(Object.assign({}, load(), { diagAt: Date.now() }));
    notify("CK 累积中", "还缺 " + missing.join("、") + "；在饿了么 App/小程序里逛免单、幸运星活动页补齐");
  }
}

// ---- mtop 客户端 (小程序伪装) ----
class Mtop {
  constructor(st) {
    this.list = parseCookie(st.cookie || "");
    if (CFG.x5sec) cookieSet(this.list, "x5sec", CFG.x5sec);
    this.device = st.device || {};
    this.uid = cookieGet(this.list, "unb") || cookieGet(this.list, "UTUSER") || "";
    // 指纹只用本机抓取或参数手填自己的, 不合成机型/utdid; 无抓取时 UA 用通用 iOS 微信形态(无设备标识)
    this.ua = CFG.ua || this.device["user-agent"] ||
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) " +
      "Mobile/15E148 MicroMessenger/8.0.58 NetType/WIFI Language/zh_CN MiniProgramEnv/ios";
    this.umt = CFG.umt || this.device["x-umt"] || "";
    this.utdid = CFG.utdid || this.device["x-utdid"] || "";
    this.eleUa = CFG.eleua || this.device["x-ele-ua"] ||
      (this.utdid ? "RenderWay/miniProgram MiniAppId/" + MP_APPID +
        " DeviceId/" + this.utdid + " AppName/Wechat channel/wechat_app Longitude/" +
        LNG.toFixed(4) + " Latitude/" + LAT.toFixed(4) : "");
    this.dead = false;
    this.riskSign = false;
    this.limit405 = false;
  }
  get token() {
    const tk = cookieGet(this.list, "_m_h5_tk");
    return tk ? tk.split("_")[0] : "";
  }
  get aladdin() {
    return {
      prodVersion: "12.8.8",
      ttid: "android@eleme_android_12.8.8",
      locationInfos: JSON.stringify([JSON.stringify({ lng: LNG, lat: LAT })]),
    };
  }
  get locInfo() { return this.aladdin.locationInfos; }
  headers(extra) {
    const hd = {
      Cookie: serialize(this.list),
      Accept: "application/json,text/plain,*/*",
      "Accept-Language": "zh-CN,zh;q=0.9",
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": this.ua,
      Referer: "https://servicewechat.com/" + MP_APPID + "/831/page-frame.html",
      Origin: "https://servicewechat.com",
      "x-tap": "wx",
    };
    if (this.umt) hd["x-umt"] = this.umt;
    if (this.utdid) hd["x-utdid"] = this.utdid;
    if (this.eleUa) hd["x-ele-ua"] = this.eleUa;
    for (const h of ["alipayminimark", "mini-janus", "x-mini-wua", "bx-umidtoken", "x-bx-umidtoken"]) {
      if (this.device[h]) hd[h] = this.device[h];
    }
    if (this.uid) hd["x-uid"] = this.uid;
    return Object.assign(hd, extra || {});
  }
  absorb(headers) {
    let sc = hdr(headers || {}, "set-cookie");
    if (!sc) return;
    if (!Array.isArray(sc)) sc = String(sc).split(/\n|,(?=\s*[A-Za-z0-9_\-]+=)/);
    for (const line of sc) {
      const first = String(line).split(";")[0];
      const eq = first.indexOf("=");
      if (eq <= 0) continue;
      const name = first.slice(0, eq).trim();
      if (name === "_m_h5_tk" || name === "_m_h5_tk_enc" || name === "x5sec") {
        cookieSet(this.list, name, first.slice(eq + 1).trim());
      }
    }
  }
  persist() {
    const st = load();
    save(Object.assign({}, st, { cookie: serialize(this.list) }));
  }
  rawPost(url, headers) {
    return new Promise((resolve) => {
      $httpClient.post({ url, headers, body: "" }, (err, resp, data) => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) {}
        resolve({ err, status: resp && resp.status, headers: (resp && resp.headers) || {}, json });
      });
    });
  }
  async prime() {
    if (this.token) return true;
    // 必须用业务接口握手拿用户级 _m_h5_tk, 公共接口只给游客令牌会被叠风控
    for (const api of ["mtop.alsc.user.session.ele.check", "mtop.common.gettimestamp"]) {
      for (let i = 0; i < 2 && !this.token; i++) {
        const url = GATEWAY + "/h5/" + api + "/1.0/5.0/?jsv=" + JSV + "&appKey=" + APP_KEY +
          "&t=" + Date.now() + "&sign=0&api=" + api + "&v=1.0&type=originaljson&dataType=json&data=%7B%7D";
        const res = await this.rawPost(url, this.headers());
        this.absorb(res.headers);
        if (!this.token) await sleep(500);
      }
      if (this.token) { this.persist(); return true; }
    }
    return false;
  }
  async call(api, ver, data, opt) {
    const o = opt || {};
    let payloadObj = typeof data === "string" ? JSON.parse(data) : data;
    if (o.aladdin) {
      payloadObj = Object.assign({}, payloadObj, {
        platform: "android", product: "eleme",
        prodVersion: o.aladdin.prodVersion, ttid: o.aladdin.ttid,
        locationInfos: o.aladdin.locationInfos,
      });
    }
    const payload = JSON.stringify(payloadObj);
    let last = { ok: false, ret: "无响应", data: {} };
    for (let attempt = 0; attempt < 3; attempt++) {
      const t = String(Date.now());
      const sign = md5(this.token + "&" + t + "&" + APP_KEY + "&" + payload);
      const qs = ["jsv=" + JSV, "appKey=" + APP_KEY, "t=" + t, "sign=" + sign,
        "api=" + api, "v=" + ver, "type=originaljson", "dataType=json",
        "data=" + encodeURIComponent(payload)];
      if (o.aladdin) {
        qs.push("platform=android", "product=eleme",
          "prodVersion=" + o.aladdin.prodVersion,
          "ttid=" + encodeURIComponent(o.aladdin.ttid),
          "locationInfos=" + encodeURIComponent(o.aladdin.locationInfos));
      }
      const headers = this.headers();
      if (o.asac) headers.asac = o.asac;
      headers["x-eleme-requestid"] = md5(t + Math.random()).toUpperCase() + "|" + t;
      const res = await this.rawPost(GATEWAY + "/h5/" + api + "/" + ver + "/5.0/?" + qs.join("&"), headers);
      this.absorb(res.headers);
      if (res.err || !res.json) {
        last = { ok: false, ret: res.err ? "网络错误" : "HTTP " + res.status + " 非 JSON", data: {} };
        await sleep(800);
        continue;
      }
      const body = res.json;
      const ret = Array.isArray(body.ret) ? body.ret[0] || "" : String(body.ret || "");
      last = { ok: ret.startsWith("SUCCESS"), ret, data: (body.data && body.data.data) || body.data || {} };
      if (/SESSION_EXPIRED|NOT_LOGIN|USER_STATUS_ERROR/i.test(ret)) { this.dead = true; return last; }
      if (/TOKEN_EMPTY|TOKEN_EXOIRED|TOKEN_EXPIRED/i.test(ret)) {
        cookieSet(this.list, "_m_h5_tk", "");
        await this.prime();
        await sleep(400);
        continue;
      }
      if (RISK_RE.test(ret) && /signin|sign\.component|signinfo/i.test(api)) this.riskSign = true;
      return last;
    }
    return last;
  }
}

// ---- 任务引擎 ----
function stageState(task) {
  const stages = task.missionStageDTOS || [];
  for (let i = 0; i < stages.length; i++) {
    const st = stages[i] || {};
    const sa = st.sourceAction || {};
    if (st.status === "FINISH" && st.rewardStatus !== "SUCCESS" &&
      sa.actionSubtype !== "NO_REWARD" && sa.actionSubSubType !== "REWARD_SEND_AUTO" &&
      sa.actionSubSubType !== "NOTIFY_REACH_STAGE") return { index: i, stage: st };
  }
  return null;
}

async function runTaskScene(c, biz, collectionId) {
  const aladdin = c.aladdin;
  const body = {
    bizScene: biz, accountPlan: "HAVANA_COMMON",
    longitude: LNG, latitude: LAT, locationInfos: c.locInfo,
    missionCollectionId: collectionId, launchChannels: "[]",
  };
  const first = await c.call(TASK.query, "1.0", body, { aladdin });
  if (!first.ok) {
    if (/USER_VALIDATE/.test(first.ret)) {
      return { tasks: 0, done: 0, claimed: 0, reward: 0, needCaptcha: true,
        note: "任务接口要求滑块验证(x5sec): 在 App/小程序手动过一次后重开活动页抓取" };
    }
    return { tasks: 0, done: 0, claimed: 0, reward: 0, note: String(first.ret).slice(0, 60) };
  }
  const list = first.data.mlist || [];
  let acted = 0, skipped405 = 0;
  const acts = [];
  for (const task of list) {
    if (acted >= 30) break;
    const type = ((task.actionConfig || {}).actionType || "").toUpperCase();
    const kv = (task.actionConfig || {}).actionValue || {};
    const nm = (task.name || task.showTitle || String(task.missionDefId)).slice(0, 16);
    if (type === "PAGEVIEW") {
      const stageTime = parseInt(kv.pageStageTime, 10);
      const payload = {
        sync: true, bizScene: biz, accountPlan: "HAVANA_COMMON",
        longitude: LNG, latitude: LAT, locationInfos: c.locInfo,
        collectionId: task.missionCollectionId, missionId: task.missionDefId,
        pageFrom: kv.pageSpm || "", actionCode: "PAGEVIEW",
        viewTime: String(Number.isFinite(stageTime) && stageTime > 0 ? stageTime : 15),
        asac: ASAC.PAGEVIEW,
      };
      if (task.instanceId) payload.instanceId = task.instanceId;
      const r = await c.call(TASK.pageview, "1.1", payload, { aladdin, asac: ASAC.PAGEVIEW });
      if (r.ok) { acted++; acts.push(nm); }
      else if (/405|行为受限/.test(r.ret)) { c.limit405 = true; if (++skipped405 >= 20) break; }
      await pace(5000, 10000);
    } else if (type === "THIRD") {
      const scenceCode = kv.scenceCode || "";
      const finalStage = Number(kv.finalStageCount) || 1;
      let bizScene = String(task.missionDefId);
      let doneTask = false;
      for (let k = 0; k < finalStage; k++) {
        const now = Date.now();
        const r = await c.call(TASK.trigger, "1.1", {
          bizScene, latitude: LAT, longitude: LNG, riskScene: "duobao_external",
          eventType: "THIRD", eventSubType: "EVENT_FINISH",
          eventId: now, eventIdemPotent: now, eventTime: now, triggerType: "SYNC",
          collectionId: String(task.missionCollectionId),
          missionId: String(task.missionDefId), missionXId: task.missionXId || "",
          accountPlan: "HAVANA_COMMON", locationInfos: c.locInfo,
        }, { aladdin, asac: ASAC.TRIGGER });
        if (/417/.test(r.ret) && scenceCode && bizScene !== scenceCode) {
          bizScene = scenceCode; k--; await sleep(2000); continue;
        }
        if (r.ok) doneTask = true;
        else if (/405|行为受限|RISK/.test(r.ret)) break;
        await pace(3000, 5000);
      }
      if (doneTask) { acted++; acts.push(nm); }
    }
  }
  await sleep(2500);
  let claimed = 0, reward = 0, blocked = 0;
  const details = [];
  const second = await c.call(TASK.query, "1.0", body, { aladdin });
  for (const task of (second.data && second.data.mlist) || []) {
    const hit = stageState(task);
    if (!hit) continue;
    const st = hit.stage;
    const payload = {
      missionCollectionId: task.missionCollectionId, missionId: task.missionDefId,
      missionXId: task.missionXId,
      extInfo: JSON.stringify({ triggerScene: "MISSION_LIST" }),
      asac: ASAC.PRIZE, bizScene: biz, accountPlan: "HAVANA_COMMON",
      latitude: LAT, longitude: LNG, locationInfos: c.locInfo,
    };
    if (task.instanceId) payload.instanceId = task.instanceId;
    if (st.stageCount) payload.count = st.stageCount;
    if (st.stageSum) payload.sum = st.stageSum;
    const r = await c.call(TASK.prize, "1.0", payload, { aladdin, asac: ASAC.PRIZE });
    if (r.ok) {
      claimed++;
      const stars = (st.rewards || []).reduce((n, it) => n + pickNumber(it.value), 0);
      reward += stars;
      details.push({ name: (task.name || task.showTitle || "").slice(0, 18), stars });
    } else if (RISK_RE.test(JSON.stringify(r.data) + r.ret)) blocked++;
    await pace(2200, 3100);
  }
  return { tasks: list.length, done: acted, claimed, reward, details, acts, blocked,
    note: blocked ? "领奖被拦 " + blocked + " 项" : "" };
}

async function main() {
  const st = load();
  if (!st.cookie || !st.ready) {
    notify("还没存 CK", "打开饿了么 App 或微信小程序的免单/幸运星活动页逛一圈完成抓取");
    return;
  }
  const c = new Mtop(st);
  const lines = [];
  await c.prime();

  // 免单签到
  const mdSign = await c.call(ETMD.signQuery[0], ETMD.signQuery[1],
    { bizScene: ETMD.bizScene, latitude: LAT, longitude: LNG }, { asac: ETMD.signQuery[2] });
  if (c.dead) {
    notify("会话失效", "Cookie 已失效（" + String(mdSign.ret).slice(0, 40) + "），重开活动页重抓");
    return;
  }
  const signData = mdSign.data || {};
  let signText;
  if (!mdSign.ok) signText = "免单签到查询失败 " + String(mdSign.ret).slice(0, 40);
  else if (signData.signIn) {
    signText = "免单今日已签到（连签第 " + pickNumber(signData.index, 1) + "/" +
      pickNumber((signData.extInfo || {}).signInCycleDays, 5) + " 天）";
  } else {
    const rs = await c.call(ETMD.signDo[0], ETMD.signDo[1],
      { bizScene: ETMD.bizScene, latitude: LAT, longitude: LNG }, { asac: ETMD.signDo[2] });
    const rsData = rs.data || {};
    if (rs.ok) signText = "免单签到成功，今日 +" + pickNumber((signData.extInfo || {}).remainToBounty, 1) + " 次机会";
    else if (ALREADY_RE.test(JSON.stringify(rsData) + rs.ret)) signText = "免单今日已签到";
    else signText = "免单签到未成 " + String(rsData.errorMsg || rs.ret).slice(0, 40);
  }
  lines.push(signText);

  // 免单主页 + 抽奖
  const home = await c.call(ETMD.home[0], ETMD.home[1],
    { bizScene: ETMD.bizScene, version: ETMD.version, latitude: LAT, longitude: LNG },
    { asac: ETMD.home[2] });
  const mainPage = ((home.data || {}).mainPage && home.data.mainPage.data) || {};
  const collectionId = mainPage.missionCollectionId || ETMD.collectionId;
  const homeText = JSON.stringify(mainPage || {});
  const chanceHit = /可抽(\d+)次/.exec(homeText) || /当前还有(\d+)次/.exec(homeText) ||
    /还有(\d+)次/.exec(homeText) || /(\d+)次抽奖机会/.exec(homeText);
  const chances = chanceHit ? Number(chanceHit[1]) : 0;
  let draws = 0;
  const won = [];
  let drawNote = mainPage.mainCardTips || "";
  for (let i = 0; i < Math.max(chances, 1) && i < CFG.drawMax; i++) {
    const r = await c.call(ETMD.draw[0], ETMD.draw[1], {
      bizScene: ETMD.bizScene, version: ETMD.version, latitude: LAT, longitude: LNG,
      cityId: CITY_ID, districtId: 0, provinceId: 0, token: "",
    }, { asac: ETMD.draw[2] });
    const d = r.data || {};
    if (r.ok && !d.errorCode) {
      draws++;
      const win = d.popupShareWinV2 || {};
      const first = Array.isArray(d.mainCard || d.cardList) ? (d.mainCard || d.cardList)[0] || {} : {};
      const name = win.prizeName || first.couponName || first.cardName || d.prizeName || "";
      won.push(name ? String(name) : "已抽（未回奖品名）");
      if (draws >= chances) break;
      await pace(900, 1500);
      continue;
    }
    const code = String(d.errorCode || "");
    drawNote = code === "25" ? "机会不足" : code === "23" ? "今日免单券已抽完"
      : String(d.errorMsg || code || r.ret);
    break;
  }
  lines.push(draws > 0
    ? "抽免单 " + draws + " 次：" + won.join("、")
    : "抽免单未成（机会 " + chances + "，" + String(drawNote).slice(0, 30) + "）");

  // 幸运星主页 + 签到
  const luckyHome = await c.call(LUCKY.home, "1.0", {
    bizScene: LUCKY.bizScene, version: LUCKY.pageVersion,
    latitude: LAT, longitude: LNG, cpnCodes: JSON.stringify(CPN_CODES),
  });
  const lh = luckyHome.data || {};
  const star0 = Number((((lh.property || {}).data || {}).STAR || {}).amount || 0);
  const sq = await c.call(LUCKY.signQuery, "1.0",
    { bizScene: LUCKY.bizScene, latitude: LAT, longitude: LNG }, { asac: ASAC.PAGEVIEW });
  const sd = sq.data || {};
  const signPayload = (sd.signInQueryPrizeDTOS || []).find((x) => x && x.today) || {};
  const copyId = (sd.extInfo || {}).copyId || ((signPayload.extInfo || {}).copyId) || st.copyId || "";
  if (copyId && copyId !== st.copyId) save(Object.assign({}, load(), { copyId }));
  let luckySign;
  if (signPayload.signIn) {
    luckySign = "幸运星今日已签到（连签第 " + pickNumber(signPayload.dayNo, 1) + " 天）";
  } else if (copyId && !c.riskSign) {
    const payload = { bizScene: LUCKY.bizScene, latitude: LAT, longitude: LNG, copyId };
    const award = ((signPayload.extInfo || {}).stageAward || [])[0] || {};
    for (const k of ["actCode", "sceneCode", "prizeMark", "signInDay"]) {
      if (award[k] !== undefined && award[k] !== "") payload[k] = award[k];
    }
    const order = sd.signInRewardStrategy === "SIGNIN_AND_RECEIVE"
      ? [LUCKY.signInReceive, LUCKY.signInOnly] : [LUCKY.signInOnly, LUCKY.signInReceive];
    luckySign = "幸运星签到未成";
    for (const api of order) {
      const r = await c.call(api, "1.0", payload, { asac: ASAC.SIGNIN });
      const d = r.data || {};
      if (r.ok) {
        const sum = (d.rewards || []).reduce((n, it) => n + pickNumber(it.equityValue, it.prizeValue, it.value), 0);
        luckySign = "幸运星签到成功，今日 +" + sum + " 星";
        break;
      }
      const msg = [d.errorMsg, d.errorCode, r.ret].filter(Boolean).join(" | ");
      if (ALREADY_RE.test(msg)) { luckySign = "幸运星今日已签到"; break; }
      if (/REWARD_MODE|不支持独立领奖|ILLEGAL_ARGUMENT/i.test(msg)) continue;
      luckySign = "幸运星签到未成 " + msg.slice(0, 40);
      break;
    }
  } else {
    luckySign = "幸运星签到未成（无 copyId，活动侧查询失败）";
  }
  lines.push(luckySign);

  // 任务: 幸运星 + 免单
  if (CFG.tasks) {
  const cid = (((lh.resource || {}).data || {}).INTERACT_RESOURCE_CPN || [])[0];
  const luckyCollection = (cid && cid.missionCollectionId) || LUCKY.fallbackCollectionId;
  const r1 = await runTaskScene(c, LUCKY.bizScene, luckyCollection);
  if (r1.needCaptcha) lines.push("幸运星任务：" + r1.note);
  else if (!r1.tasks && r1.note) lines.push("幸运星任务诊断：" + r1.note);
  else lines.push("幸运星任务完成 " + r1.done + " 项，领奖 " + r1.claimed + " 项" +
    (r1.reward ? " +" + r1.reward + " 星" : "") + (r1.note ? "（" + r1.note + "）" : ""));
  await sleep(900);
  const r2 = await runTaskScene(c, ETMD.bizScene, collectionId);
  if (r2.needCaptcha) lines.push("免单任务：" + r2.note);
  else if (!r2.tasks && r2.note) lines.push("免单任务诊断：" + r2.note);
  else lines.push("免单任务完成 " + r2.done + " 项，领奖 " + r2.claimed + " 项" +
    (r2.reward ? " 获免单卡 ×" + r2.reward : "") + (r2.note ? "（" + r2.note + "）" : ""));
  if (c.limit405) lines.push("部分打点被 405 限流，下轮继续");
  } else lines.push("任务已关（tasks=0）");

  // 幸运星夺宝抽奖 (默认开, lottery=0 关; 可能消耗幸运星)
  if (CFG.lottery) {
    const lot = (((lh.resource || {}).data || {}).INTERACT_CENTER_LOTTERY || [])[0] || {};
    if (lot.actId) {
      const r = await c.call(LUCKY.lotteryDraw, "1.0", {
        bizScene: LUCKY.bizScene, actId: lot.actId, latitude: LAT, longitude: LNG,
      }, { asac: ASAC.LOTTERY });
      const d = r.data || {};
      const prize = d.prizeName || d.rewardName || (d.prize && d.prize.name) || "";
      lines.push(r.ok ? "夺宝抽奖已抽" + (prize ? "：" + prize : "")
        : "夺宝抽奖未成 " + String(d.errorMsg || r.ret).slice(0, 40));
    } else lines.push("夺宝抽奖：今日无活动入口");
  }

  const starAfter = await c.call(LUCKY.home, "1.0", {
    bizScene: LUCKY.bizScene, version: LUCKY.pageVersion,
    latitude: LAT, longitude: LNG, cpnCodes: JSON.stringify(CPN_CODES),
  });
  const lh2 = starAfter.data || {};
  const starEnd = Number((((lh2.property || {}).data || {}).STAR || {}).amount || star0) || star0;
  lines.push("幸运星余额 " + starEnd + (starEnd !== star0 ? "（" + (starEnd > star0 ? "+" : "") + (starEnd - star0) + "）" : ""));
  c.persist();
  notify("运行完成", lines.join("\n"));
}

// ---- 入口 (须在类定义之后) ----
if (typeof $request !== "undefined" && $request && $request.headers) {
  capture();
  done({});
} else {
  main().then(() => done()).catch((e) => { notify("运行失败", String(e && e.message || e)); done(); });
}
