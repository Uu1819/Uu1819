/* LuckyStar v8.4 (QX) -> Surge/Loon adapter, merged into shangou module.
   Author fixed-help targets removed; own multi-account help kept. */
var LS_ARGS={};try{String(typeof $argument!=="undefined"?$argument:"").split("&").forEach(function(kv){var i=kv.indexOf("=");if(i>0)LS_ARGS[kv.slice(0,i).trim()]=decodeURIComponent(kv.slice(i+1));});}catch(e){}
if(typeof $prefs==="undefined"){var $prefs={valueForKey:function(k){try{return $persistentStore.read(k);}catch(e){return null;}},setValueForKey:function(v,k){try{$persistentStore.write(v,k);}catch(e){}}};}
if(typeof $notify==="undefined"){var $notify=function(t,s,b){try{$notification.post(t,s||"",b||"");}catch(e){}};}
if(typeof $task==="undefined"){var $task={fetch:function(o){return new Promise(function(res,rej){var m=String(o.method||"GET").toLowerCase();var fn=$httpClient[m]||$httpClient.get;fn({url:o.url,headers:o.headers||{},body:o.body},function(err,resp,body){if(err)return rej(err);res({statusCode:(resp&&(resp.status||resp.statusCode))||0,headers:(resp&&resp.headers)||{},body:String(body||"")});});});}};}
/*
 * LuckyStar for Quantumult X  v8.4
 * 幸运星 / 免单卡 / 果园 自动签到 + 喂食收星 + 任务 + 领奖 + 助力
 *
 * 两种用法：
 *   1) [rewrite_local]  —— 自动抓 Cookie（登录态）存进 QX 的持久存储，不用手工复制
 *   2) [task_local]     —— 定时跑签到 / 喂食 / 任务 / 领奖 / 助力
 * 配置片段见同包的「使用说明.txt」
 */

var CONF = {
  APP_KEY: "12574478",
  JSV: "2.7.5",
  LAT: (LS_ARGS.lat?Number(LS_ARGS.lat):27.836336),
  LNG: (LS_ARGS.lng?Number(LS_ARGS.lng):113.119202),
  CITY: (LS_ARGS.cityId?Number(LS_ARGS.cityId):126),
  UA: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  /* 设备指纹: 本机抓取自动保存(最安全); 参数 umt/utdid/eleua/ua 手填自己的可覆盖, 无写死指纹 */
  PARAM_UMT: String(LS_ARGS.umt || "").trim(),
  PARAM_UTDID: String(LS_ARGS.utdid || "").trim(),
  PARAM_ELEUA: String(LS_ARGS.eleua || "").trim(),
  PARAM_UA: String(LS_ARGS.ua || "").trim(),
  MINI_TTID: "2021005151656223@alipay_iphone_10.13.0",
  MINI_MPHOST: "waimai-guide.ele.me",
  MINI_SUB: "2.0/",
  MINI_HEADERS: {
    "x-tap": "ap",
    "x-secext-city": "102",
    "x-decode-ua": "false",
    "referer": "https://2021005151656223.hybrid.alipay-eco.com/2021005151656223/0.2.2612151533.33/index.html"
  },
  TB_TTID: "201200@taobao_iphone_10.69.0",
  TB_MPHOST: "waimai-guide.ele.me",
  TB_SUB: "5.0/",
  TB_ASAC: "alscIEHa9RGen8cRSFu1rN",
  TB_HEADERS: {
    "is-ele-prefetch": "true",
    "ele-home-url": "https://tb.ele.me/app/conch-page/eat-coupon-center/et-home?wh_weex=true&weex_mode=dom&tms_force=true&disableNav=YES",
    "x-biz": "0",
    "x-tap": "ap"
  }
};

/* ---------- 接口常量（沿用电脑版实测数据） ---------- */
var ETMD = {
  bizScene: "ETMD", collectionId: "2602",
  signQuery: ["mtop.koubei.interactioncenter.sign.component.querysigninfo", "1.0", "alscTE55RJS59KBpKaL4kk"],
  signDo: ["mtop.koubei.interactioncenter.sign.component.recordsignin", "1.1", "alscTE55RJS59KBpKaL4kk"]
};
var LUCKY = {
  bizScene: "interact_center", pageVersion: "1.4.34", fallbackCollectionId: "3112",
  home: "mtop.alsc.interact.et.interact.center.homepage",
  signInReceive: "mtop.alsc.interact.playapp.signin.component.signinandreceive",
  signInOnly: "mtop.alsc.interact.playapp.signin.component.recordsignin",
  signQuery: "mtop.alsc.interact.playapp.signin.component.querysignin"
};
var CULTIVATE = {
  home: "mtop.alsc.interact.et.interact.center.homepage",
  homeVersion: "2.0.6", bizScene: "star_cultivate_game", spPageId: "26051124184460076",
  propUse: "mtop.alsc.interact.et.cultivation.prop.use",
  starClaim: "mtop.alsc.interact.et.cultivation.star.claim",
  foodProp: "FREE_FOOD", maxFeed: 20, maxClaimRounds: 8
};
var ORCHARD = {
  bizScene: "orchard_signin",
  query: "mtop.koubei.interactioncenter.orchard.sign.querysigninfo",
  doSign: "mtop.koubei.interactioncenter.orchard.sign.recordsignin",
  collectionId: "178"
};
var TASK = {
  query: "mtop.ele.biz.growth.task.core.querytask",
  pageview: "mtop.ele.biz.growth.task.event.pageview",
  prize: "mtop.ele.biz.growth.task.core.receiveprize",
  callback: "mtop.ele.biz.growth.task.event.new.callback"
};
var ASAC = {
  SIGNIN: "alsc3Lhy681SA5TT4iLHgL3",
  PRIZE: "alscadOjfleDPawx9zVoT0",
  PAGEVIEW: "alscFS8BNTO6jivYS7XOAM"
};
var CPN_CODES = ["PLAY_NOTICE_CPN", "INTERACT_RESOURCE_CPN", "MORE_MENU_CPN",
  "STAR_MSG_CONTENT_CPN", "PLAY_RESOURCE_CPN", "INTERACT_CENTER_SKIN_COMPONENT",
  "INTERACT_CENTER_BUBBLE", "INTERACT_CENTER_LOTTERY"];
var HIDDEN_CIDS = { "883": 1, "3200": 1, "3002": 1 };
var RISK_RE = /FAIL_BIZ_USER_RISK|RISK_USER|USER_RISK|risk_check_error|用户存在风险/;
var ALREADY_RE = /HAS_SIGN_IN|ALREADY|REPEAT|已经签到|已签到|重复助力|SHARER_HAVE_VOTED/;

var STORE_KEY = "ls_store_v8";

/*
 * ===== 手动填 Cookie（抓包抓不到时用，平时留空即可）=====
 * 平时不用管这里：QX 抓包会自动把 Cookie 存下来，这一行留空就行。
 * 只有当运行日志里写着「已存账号数: 0」（一条 Cookie 都没抓到）时，才用这个办法：
 *
 * 1) 搞到整串 Cookie：电脑浏览器登录饿了么网页版，或者用任意抓包工具看饿了么/支付宝小程序
 *    的请求头，找到 Cookie: 后面那一整串（形如 _m_h5_tk=xxx; cookie2=xxx; _tb_token_=xxx; ...）。
 *    从第一个字符一直复制到最后一个字符，别漏、别换行，也别把「Cookie:」这几个字带进去。
 * 2) 把整串粘到下面这一行的两个引号中间，保存文件。
 * 3) 回 QX 手动跑一次脚本。日志里出现「用 MANUAL_COOKIE 兜底，账号: xxx」就说明生效了。
 * 4) 只填一个号的 Cookie；要换号就把引号里清掉，换成另一个号的整串 Cookie 再跑。
 * 5) 抓包恢复正常后，把引号里清空即可（留空不影响脚本正常运行）。
 */
var MANUAL_COOKIE = "";

/* 可选：把 QX 抓到的 Cookie 自动同步到青龙面板的环境变量（不用手动复制）。
 * 填上你的青龙地址和 API Token 就生效；不填这块完全不跑。
 *   url   = http://你的青龙IP:5700
 *   token = 青龙 → 系统设置 → 应用设置 → 令牌（或 gettoken）
 *   env   = 青龙里对应的环境变量名，默认 LUCKYSTAR_COOKIE
 */
var QL_SYNC = { url: "", token: "", env: "LUCKYSTAR_COOKIE" };
var MAX_RUN_MS = 240000;   // 单次脚本自保：跑到 4 分钟就收尾（QX 一般 60 秒）

/* ====================== MD5 ====================== */
function _utf8(s) {
  var b = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 128) b.push(c);
    else if (c < 2048) { b.push(192 | (c >> 6)); b.push(128 | (c & 63)); }
    else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
      var c2 = s.charCodeAt(++i);
      var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
      b.push(0xF0 | (cp >> 18)); b.push(0x80 | ((cp >> 12) & 63));
      b.push(0x80 | ((cp >> 6) & 63)); b.push(0x80 | (cp & 63));
    } else { b.push(224 | (c >> 12)); b.push(128 | ((c >> 6) & 63)); b.push(128 | (c & 63)); }
  }
  return b;
}
var MD5_K = [], MD5_S = [];
(function () {
  for (var i = 0; i < 64; i++) MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
  var s = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  for (var j = 0; j < 64; j++) MD5_S[j] = s[j];
})();
function _rol(v, n) { return ((v << n) | (v >>> (32 - n))) >>> 0; }
function md5(str) {
  var bytes = _utf8(String(str));
  var len = bytes.length, msg = bytes.slice(0);
  msg.push(0x80);
  while (msg.length % 64 !== 56) msg.push(0);
  var bl = len * 8;
  var lo = bl >>> 0, hi = Math.floor(bl / 4294967296) >>> 0;
  msg.push(lo & 255, (lo >>> 8) & 255, (lo >>> 16) & 255, (lo >>> 24) & 255);
  msg.push(hi & 255, (hi >>> 8) & 255, (hi >>> 16) & 255, (hi >>> 24) & 255);
  var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (var off = 0; off < msg.length; off += 64) {
    var M = [];
    for (var i = 0; i < 16; i++) {
      var p = off + i * 4;
      M[i] = (msg[p] | (msg[p + 1] << 8) | (msg[p + 2] << 16) | (msg[p + 3] << 24)) >>> 0;
    }
    var A = a0, B = b0, C = c0, D = d0;
    for (var t = 0; t < 64; t++) {
      var f, g;
      if (t < 16) { f = (B & C) | ((~B) & D); g = t; }
      else if (t < 32) { f = (D & B) | ((~D) & C); g = (5 * t + 1) % 16; }
      else if (t < 48) { f = B ^ C ^ D; g = (3 * t + 5) % 16; }
      else { f = C ^ (B | (~D)); g = (7 * t) % 16; }
      var tmp = D; D = C; C = B;
      B = (B + _rol((A + f + MD5_K[t] + M[g]) >>> 0, MD5_S[t])) >>> 0;
      A = tmp;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  function hex(v) {
    var s = "";
    for (var i = 0; i < 4; i++) s += ("0" + ((v >>> (i * 8)) & 255).toString(16)).slice(-2);
    return s;
  }
  return hex(a0) + hex(b0) + hex(c0) + hex(d0);
}

/* ====================== 小工具 ====================== */
function num() {
  for (var i = 0; i < arguments.length; i++) {
    var v = arguments[i];
    if (v !== undefined && v !== null && v !== "" && !isNaN(Number(v))) return Number(v);
  }
  return 0;
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function bjDay() {
  var d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}
function isRisk(t) { return RISK_RE.test(String(t || "")); }
function locInfo() {
  return JSON.stringify([JSON.stringify({ lng: CONF.LNG, lat: CONF.LAT })]);
}
function qs(obj) {
  var a = [];
  for (var k in obj) if (obj[k] !== undefined && obj[k] !== null) a.push(k + "=" + encodeURIComponent(obj[k]));
  return a.join("&");
}

/* ====================== 存储 ====================== */
function loadStore() {
  var raw = $prefs.valueForKey(STORE_KEY);
  if (!raw) return { accounts: {}, main: "", copyId: "" };
  try {
    var o = JSON.parse(raw);
    if (!o.accounts) o.accounts = {};
    if (!o.main) o.main = "";
    return o;
  } catch (e) {
    return { accounts: {}, main: "", copyId: "" };
  }
}
function saveStore(st) {
  try { $prefs.setValueForKey(JSON.stringify(st), STORE_KEY); } catch (e) { }
}
function notify(title, sub, body) {
  try { $notify(title, sub || "", body || ""); } catch (e) { }
}
function log() {
  try {
    var d = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(11, 19);
    console.log("[" + d + "] " + Array.prototype.slice.call(arguments).join(" "));
  } catch (e) { }
}

/* ====================== Cookie / 账号 ====================== */
function cookieObj(str) {
  var o = {};
  (str || "").split(";").forEach(function (p) {
    p = p.trim();
    var i = p.indexOf("=");
    if (i > 0) o[p.slice(0, i).trim()] = p.slice(i + 1);
  });
  return o;
}
function cookieStr(o) {
  var a = [];
  for (var k in o) a.push(k + "=" + o[k]);
  return a.join("; ");
}
function uidOfCookie(cookie) {
  var m = cookie.match(/(?:^|;\s*)unb=(\d+)/) || cookie.match(/(?:^|;\s*)munb=(\d+)/) ||
    cookie.match(/(?:^|;\s*)open_id=(\d+)/) || cookie.match(/(?:^|;\s*)USERID=(\d+)/);
  return m ? m[1] : "";
}
function hasLogin(cookie) {
  return /(?:^|;\s*)(unb|SID|munb|_nk_|cookie2|ALIPAYJSESSIONID)=/.test(cookie || "");
}
function defaultAccount(uid) {
  return {
    uid: uid, alias: uid, cookie: "", umt: "", utdid: "", eleua: "", ua: "",
    tb_umt: "", tb_utdid: "", tb_uid: "", mini_fp: {}, jars: {}, updated: 0
  };
}

/* 抓包诊断日志：同一个域名 5 分钟内只打一条，避免刷屏 */
function hitLog(host, msg) {
  try {
    var now = Date.now();
    var raw = $prefs.valueForKey("ls_hit_ts") || "";
    var m = {};
    raw.split(",").forEach(function (p) {
      var a = p.split(":");
      if (a[0]) m[a[0]] = parseInt(a[1], 10) || 0;
    });
    if (m[host] && now - m[host] < 300000) return;
    m[host] = now;
    var s = [];
    for (var k in m) { if (now - m[k] < 86400000) s.push(k + ":" + m[k]); }
    $prefs.setValueForKey(s.join(","), "ls_hit_ts");
    log("[抓包]", host, msg);
  } catch (e) { }
}

/* ====================== 抓 Cookie（rewrite） ====================== */
function captureMode() {
  try {
    var h = $request.headers || {};
    var get = function (name) {
      for (var k in h) if (k.toLowerCase() === name) return String(h[k] || "");
      return "";
    };
    var mhost = String($request.url || "").match(/^https?:\/\/([^\/?#]+)/);
    var host = mhost ? mhost[1] : "?";
    var cookie = get("cookie");
    var fpProbe = get("x-umt") || get("x-utdid") || get("x-ele-ua") ||
      get("alipayminimark") || get("mini-janus") || get("x-mini-wua");
    if ((!cookie || cookie.length < 30) && !fpProbe) {
      hitLog(host, "命中但请求里没有 Cookie/设备指纹头，跳过");
      $done({}); return;
    }
    var uid = uidOfCookie(cookie);
    if (!uid) { var _st0 = loadStore(); uid = _st0.main || "default"; }
    var st = loadStore();
    var prev = st.accounts[uid] || null;
    var acc = prev || defaultAccount(uid);
    var old_updated = prev ? prev.updated : 0;
    var oldCookie = acc.cookie || "";
    var oldUmt = acc.umt || "";
    var oldFp = JSON.stringify([acc.umt, acc.utdid, acc.eleua, acc.ua, acc.tb_umt, acc.tb_utdid, acc.mini_fp || {}]);
    if (acc.alias === uid && uid.length > 6) acc.alias = uid.slice(0, 3) + "****" + uid.slice(-2);
    if (cookie.length >= 120 && hasLogin(cookie)) acc.cookie = mergeCookie(acc.cookie || "", cookie);
    var umt = get("x-umt"); if (umt) acc.umt = umt;
    var utd = get("x-utdid"); if (utd) acc.utdid = utd;
    if (host === "tb.ele.me" || host === "h5api.m.taobao.com") {
      if (umt) acc.tb_umt = umt;
      if (utd) acc.tb_utdid = utd;
    }
    if (!acc.mini_fp) acc.mini_fp = {};
    ["alipayminimark", "mini-janus", "x-mini-wua", "bx-umidtoken", "x-bx-umidtoken"].forEach(function (hn) {
      var hv = get(hn); if (hv) acc.mini_fp[hn] = hv;
    });
    var eua = get("x-ele-ua");
    if (eua) {
      acc.eleua = eua;
      var dm = eua.match(/DeviceId\/([^\s]+)/);
      if (dm && !acc.utdid) acc.utdid = dm[1];
    }
    var ua = get("user-agent"); if (ua) acc.ua = ua;
    var tb = get("tb_uid") || get("x-uid");
    if (tb) acc.tb_uid = tb;
    acc.updated = Date.now();
    var newFp = JSON.stringify([acc.umt, acc.utdid, acc.eleua, acc.ua, acc.tb_umt, acc.tb_utdid, acc.mini_fp || {}]);
    var changed = (oldCookie !== acc.cookie) || (oldUmt !== acc.umt) || (oldFp !== newFp);
    st.accounts[uid] = acc;
    if (!st.main) st.main = uid;
    if (changed || !old_updated || Date.now() - old_updated > 600000) {
      saveStore(st);
      syncQinglong(acc.cookie);
    } else {
      saveStore(st);
    }
    if (changed && cookie.length >= 120 && hasLogin(cookie)) {
      var fpNames = [];
      if (CONF.PARAM_UMT || acc.umt) fpNames.push("umt");
      if (CONF.PARAM_UTDID || acc.utdid) fpNames.push("utdid");
      if (CONF.PARAM_ELEUA || acc.eleua) fpNames.push("ele-ua");
      if (acc.mini_fp && Object.keys(acc.mini_fp).length) fpNames.push("小程序指纹");
      notify("幸运星助手", "Cookie 已保存", "账号 " + acc.alias + "，本机指纹 " +
        (fpNames.length ? fpNames.join("/") : "未抓到(逛活动页补)") + "，0:07/10:07/16:07/21:07 自动跑");
    }
    hitLog(host, "cookie " + cookie.length + " 字 uid=" + uid +
      " 登录态=" + (hasLogin(cookie) ? "有" : "无") +
      " 存下=" + (cookie.length >= 120 && hasLogin(cookie) ? "是" : "否"));
  } catch (e) { log("capture err", e); }
  if (QL_SYNC.url && QL_SYNC.token) setTimeout(function () { $done({}); }, 1000);
  else $done({});
}

/* QX → 青龙 环境变量同步（可选，节流 60 秒一次） */
function syncQinglong(cookie) {
  try {
    if (!QL_SYNC.url || !QL_SYNC.token || !cookie) return;
    var last = parseInt($prefs.valueForKey("ls_ql_last") || "0", 10) || 0;
    if (Date.now() - last < 60000) return;
    $prefs.setValueForKey(String(Date.now()), "ls_ql_last");
    var base = String(QL_SYNC.url).replace(/\/+$/, "");
    var tk = encodeURIComponent(QL_SYNC.token);
    var name = QL_SYNC.env || "LUCKYSTAR_COOKIE";
    $task.fetch({
      url: base + "/api/envs?searchValue=" + encodeURIComponent(name) + "&t=" + tk,
      method: "GET", headers: { "accept": "application/json" }
    }).then(function (r) {
      var d = {};
      try { d = JSON.parse(r.body || "{}"); } catch (e) { }
      var arr = (d.data && (d.data.data || d.data)) || [];
      var id = "";
      if (Object.prototype.toString.call(arr) === "[object Array]") {
        for (var i = 0; i < arr.length; i++) {
          if (arr[i] && arr[i].name === name) { id = arr[i].id || arr[i]._id || ""; break; }
        }
      }
      if (id) {
        return $task.fetch({
          url: base + "/api/envs?t=" + tk, method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: id, name: name, value: cookie })
        });
      }
      return $task.fetch({
        url: base + "/api/envs?t=" + tk, method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify([{ name: name, value: cookie }])
      });
    }).catch(function () { });
  } catch (e) { }
}

/* ====================== HTTP ====================== */
function httpGet(url, headers) {
  return $task.fetch({ url: url, method: "GET", headers: headers }).then(function (r) {
    return { status: r.statusCode || 0, headers: r.headers || {}, body: String(r.body || "") };
  }).catch(function (e) {
    return { status: 0, headers: {}, body: "", err: String(e) };
  });
}

/* 从响应里吃掉 _m_h5_tk / _m_h5_tk_enc */
function eatCookie(resp, jar) {
  var sc = "";
  try {
    for (var k in resp.headers) {
      if (k.toLowerCase() === "set-cookie") {
        sc = resp.headers[k];
        break;
      }
    }
  } catch (e) { }
  if (!sc) return;
  if (Object.prototype.toString.call(sc) === "[object Array]") sc = sc.join("; ");
  sc = String(sc);
  var m1 = sc.match(/_m_h5_tk=([^;,\s]+)/);
  var m2 = sc.match(/_m_h5_tk_enc=([^;,\s]+)/);
  if (m1) jar.tk = m1[1];
  if (m2) jar.enc = m2[1];
}

function jarCookieStr(jar) {
  var o = cookieObj(jar.cookie || "");
  delete o["_m_h5_tk"];
  delete o["_m_h5_tk_enc"];
  if (jar.tk) o["_m_h5_tk"] = jar.tk;
  if (jar.enc) o["_m_h5_tk_enc"] = jar.enc;
  return cookieStr(o);
}
function mergeCookie(oldC, newC) {
  var o = cookieObj(oldC), n = cookieObj(newC);
  for (var k in o) if (!(k in n)) n[k] = o[k];
  delete n["_m_h5_tk"];
  delete n["_m_h5_tk_enc"];
  return cookieStr(n);
}
function tkOf(jar) { return String(jar.tk || "").split("_")[0]; }

function getJar(acc, host) {
  if (!acc.jars) acc.jars = {};
  if (!acc.jars[host]) {
    acc.jars[host] = { cookie: acc.cookie || "", tk: "", enc: "" };
  }
  return acc.jars[host];
}
function hostOrder(api) {
  if (api.indexOf("mtop.alsc.") === 0 || api.indexOf("mtop.ele.growth.fission.") === 0) {
    return ["waimai-guide.ele.me", "mtop.ele.me", "shopping.ele.me"];
  }
  return ["h5api.m.taobao.com", "waimai-guide.ele.me", "mtop.ele.me"];
}
function aladdinQuery(acc, profile) {
  if (profile === "mini") {
    return ["ttid=" + encodeURIComponent(CONF.MINI_TTID), "accountSite=eleme", "enableCookie=true",
      "mpHost=" + encodeURIComponent(CONF.MINI_MPHOST), "_bx-m=0.0.15"];
  }
  if (profile === "tb") {
    return ["ttid=" + encodeURIComponent(CONF.TB_TTID), "accountSite=eleme", "enableCookie=true",
      "mpHost=" + encodeURIComponent(CONF.TB_MPHOST), "_bx-m=0.0.15"];
  }
  return ["platform=android", "product=eleme", "prodVersion=12.8.8",
    "ttid=" + encodeURIComponent("android@eleme_android_12.8.8"),
    "locationInfos=" + encodeURIComponent(locInfo())];
}
function buildHeaders(acc, profile, asac) {
  var h = {
    "cookie": (acc.cookie || ""),
    "user-agent": CONF.PARAM_UA || acc.ua || CONF.UA,
    "accept": "application/json"
  };
  if (profile !== "browser") {
    if (profile === "tb") {
      var tumt = CONF.PARAM_UMT || acc.tb_umt || acc.umt || "";
      var tutd = CONF.PARAM_UTDID || acc.tb_utdid || acc.utdid || "";
      if (tumt) h["x-umt"] = tumt;
      if (tutd) h["x-utdid"] = tutd;
      var teua = CONF.PARAM_ELEUA || acc.eleua || "";
      if (teua) h["x-ele-ua"] = teua + " XFeedsVer/2.3.0";
      var tuid = acc.tb_uid || acc.uid || "";
      if (tuid) h["tb_uid"] = tuid;
      for (var k1 in CONF.TB_HEADERS) h[k1] = CONF.TB_HEADERS[k1];
    } else {
      var umt = CONF.PARAM_UMT || acc.umt || "";
      var utd = CONF.PARAM_UTDID || acc.utdid || "";
      var eua = CONF.PARAM_ELEUA || acc.eleua || "";
      if (umt) h["x-umt"] = umt;
      if (utd) h["x-utdid"] = utd;
      if (eua) h["x-ele-ua"] = eua;
    }
    if (profile === "mini") {
      for (var k2 in CONF.MINI_HEADERS) h[k2] = CONF.MINI_HEADERS[k2];
      var mfp = acc.mini_fp || {};
      for (var k3 in mfp) if (mfp[k3]) h[k3] = mfp[k3]; // 本机抓到的小程序指纹, 无写死值
    }
  }
  if (asac) h["asac"] = asac;
  else if (profile === "tb") h["asac"] = CONF.TB_ASAC;
  return h;
}
/* 用业务接口首请求领令牌（服务端回 TOKEN_EMPTY 并下发 _m_h5_tk + enc） */
function handshake(acc, host) {
  var jar = getJar(acc, host);
  if (jar.tk) return Promise.resolve(true);
  var data = JSON.stringify({
    bizScene: "ETMD", latitude: CONF.LAT, longitude: CONF.LNG,
    missionCollectionId: "2602", launchChannels: "[]"
  });
  var PRIME_API = "mtop.ele.biz.growth.task.core.querytask";
  var sub = host.indexOf("ele.me") >= 0 ? "5.0/" : "";
  var tries = sub ? [sub] : ["", "5.0/"];
  var chain = Promise.resolve(false);
  tries.forEach(function (sv) {
    chain = chain.then(function (done) {
      if (done || jar.tk) return true;
      return doPrime(acc, host, PRIME_API, sv, data, 0).then(function (ok) { return ok; });
    });
  });
  return chain;
}
function doPrime(acc, host, api, sub, data, attempt) {
  var jar = getJar(acc, host);
  var t = String(Date.now());
  var sign = md5(tkOf(jar) + "&" + t + "&" + CONF.APP_KEY + "&" + data);
  var q = "jsv=" + CONF.JSV + "&appKey=" + CONF.APP_KEY + "&t=" + t + "&sign=" + sign +
    "&api=" + api + "&v=1.0&type=originaljson&dataType=json&data=" + encodeURIComponent(data) +
    "&platform=android&product=eleme&prodVersion=12.8.8&ttid=" +
    encodeURIComponent("android@eleme_android_12.8.8");
  var url = "https://" + host + "/h5/" + api + "/1.0/" + sub + "?" + q;
  return httpGet(url, {
    "cookie": jarCookieStr(jar), "user-agent": CONF.PARAM_UA || acc.ua || CONF.UA, "accept": "application/json"
  }).then(function (r) {
    eatCookie(r, jar);
    if (jar.tk) return true;
    if (attempt < 1) return doPrime(acc, host, api, sub, data, attempt + 1);
    return !!jar.tk;
  });
}

/* ====================== mtop call ====================== */
function call(acc, api, ver, data, opt) {
  opt = opt || {};
  var profile = opt.profile !== undefined ? opt.profile : (acc.channel || "");
  var payload = typeof data === "string" ? data : JSON.stringify(data);
  var hosts = hostOrder(api);
  var chain = Promise.resolve({ ok: false, ret: "无响应", data: {}, raw: {} });
  hosts.forEach(function (host) {
    chain = chain.then(function (last) {
      if (last.ok || last._stop) return last;
      return handshake(acc, host).then(function (got) {
        if (!got) return { ok: false, ret: "令牌未获取", data: {}, raw: {} };
        return callHost(acc, host, api, ver, payload, opt, profile, 0);
      });
    });
  });
  return chain.then(function (r) {
    delete r._stop;
    return r;
  });
}
function callHost(acc, host, api, ver, payload, opt, profile, attempt) {
  var jar = getJar(acc, host);
  var t = String(Date.now());
  var sign = md5(tkOf(jar) + "&" + t + "&" + CONF.APP_KEY + "&" + payload);
  var parts = ["jsv=" + CONF.JSV, "appKey=" + CONF.APP_KEY, "t=" + t, "sign=" + sign,
    "api=" + api, "v=" + ver, "type=originaljson", "dataType=json",
    "data=" + encodeURIComponent(payload)];
  if (opt.aladdin) parts = parts.concat(aladdinQuery(acc, profile));
  var sub = host.indexOf("ele.me") >= 0 ? "5.0/" : "";
  if (profile === "mini") sub = CONF.MINI_SUB;
  else if (profile === "tb") sub = CONF.TB_SUB;
  var url = "https://" + host + "/h5/" + api + "/" + ver + "/" + sub + "?" + parts.join("&");
  var headers = buildHeaders(acc, profile, opt.asac || "");
  headers["cookie"] = jarCookieStr(jar);
  return httpGet(url, headers).then(function (r) {
    eatCookie(r, jar);
    var txt = r.body || "";
    if (r.status === 405 || txt.indexOf("行为受限") >= 0) {
      return { ok: false, ret: "405::行为受限", data: {}, raw: {}, _stop: true };
    }
    var env;
    try { env = JSON.parse(txt); } catch (e) {
      return { ok: false, ret: "响应非JSON(" + r.status + ")", data: {}, raw: {} };
    }
    var retArr = env.ret || [];
    var ret = (Object.prototype.toString.call(retArr) === "[object Array]" ? retArr[0] : String(retArr)) || "";
    var bd = env.data;
    var inner = (bd && typeof bd === "object" && bd.data && typeof bd.data === "object") ? bd.data : bd;
    var out = {
      ok: String(ret).indexOf("SUCCESS") === 0, ret: String(ret),
      data: (inner && typeof inner === "object" && Object.prototype.toString.call(inner) !== "[object Array]") ? inner : {},
      raw: env, host: host
    };
    if (/API_NOT_FOUNDED/.test(ret)) return out;   // 换下一个 host
    if (/RGV587|FAIL_SYS_USER_VALIDATE/.test(ret)) {
      acc.challenge = true;
      var cu = (env.data && env.data.url) || "";
      if (cu && !acc.challengeUrl) acc.challengeUrl = cu;
      return out;
    }
    if (/SESSION_EXPIRED|NOT_LOGIN|USER_STATUS_ERROR/.test(ret)) { acc.dead = true; return out; }
    if (/TOKEN_EMPTY|TOKEN_EXOIRED|TOKEN_EXPIRED/.test(ret)) {
      jar.tk = ""; jar.enc = "";
      if (attempt < 1) {
        return handshake(acc, host).then(function () {
          return callHost(acc, host, api, ver, payload, opt, profile, attempt + 1);
        });
      }
      return out;
    }
    return out;
  });
}

/* ====================== 签到 ====================== */
function signEtmd(acc) {
  return call(acc, ETMD.signQuery[0], ETMD.signQuery[1], {
    bizScene: ETMD.bizScene, latitude: CONF.LAT, longitude: CONF.LNG
  }, { asac: ETMD.signQuery[2] }).then(function (q) {
    if (acc.dead) return "Cookie 已失效";
    if (!q.ok) return "查询失败 " + q.ret.slice(0, 30);
    var d = q.data || {};
    if (d.signIn) return "免单已签到 ✓";
    return call(acc, ETMD.signDo[0], ETMD.signDo[1], {
      bizScene: ETMD.bizScene, latitude: CONF.LAT, longitude: CONF.LNG
    }, { asac: ETMD.signDo[2] }).then(function (r) {
      if (r.ok) return "免单签到成功 ✓";
      var msg = JSON.stringify(r.data || {}) + r.ret;
      if (ALREADY_RE.test(msg)) return "免单已签到 ✓";
      if (isRisk(msg)) return "免单签到被风控";
      return "免单签到失败 " + r.ret.slice(0, 24);
    });
  });
}
function signOrchard(acc) {
  var body = { bizScene: ORCHARD.bizScene, latitude: CONF.LAT.toFixed(6), longitude: CONF.LNG.toFixed(6) };
  return call(acc, ORCHARD.query, "1.0", body, { asac: ASAC.PAGEVIEW }).then(function (q) {
    var d = q.data || {};
    if (q.ok && d.signIn) return "果园已签到 ✓";
    if (!q.ok) return "果园签到查询失败";
    return call(acc, ORCHARD.doSign, "1.0", body, { asac: ASAC.PAGEVIEW }).then(function (r) {
      var dd = r.data || {};
      if (r.ok) return "果园签到成功 ✓";
      if (dd.errorCode === "HAS_SIGN_IN" || ALREADY_RE.test(JSON.stringify(dd) + r.ret)) return "果园已签到 ✓";
      if (isRisk(JSON.stringify(dd) + r.ret)) return "果园签到被风控";
      return "果园签到失败 " + (dd.errorCode || r.ret).toString().slice(0, 24);
    });
  });
}
function signLucky(acc, store) {
  return call(acc, LUCKY.signQuery, "1.0", {
    bizScene: LUCKY.bizScene, latitude: CONF.LAT, longitude: CONF.LNG
  }, { asac: ASAC.PAGEVIEW }).then(function (sq) {
    var sd = sq.data || {};
    var prizes = sd.signInQueryPrizeDTOS || [];
    var day = bjDay();
    var today = null;
    for (var i = 0; i < prizes.length; i++) if (String(prizes[i].date) === day) today = prizes[i];
    if (!today) {
      var idx = num(sd.index, 0);
      for (var j = 0; j < prizes.length; j++) if (num(prizes[j].dayNo, 0) === idx) today = prizes[j];
    }
    if (!today) for (var k = 0; k < prizes.length; k++) if (!prizes[k].signIn) { today = prizes[k]; break; }
    today = today || {};
    var liveCopy = (sd.extInfo && sd.extInfo.copyId) || (today.extInfo && today.extInfo.copyId) || "";
    if (liveCopy && store.copyId !== liveCopy) store.copyId = liveCopy;
    var copyId = liveCopy || store.copyId || "";
    if (today.signIn) return "幸运星已签到 ✓";
    var award = ((today.extInfo && today.extInfo.stageAward) || [{}])[0] || {};
    var payload = { bizScene: LUCKY.bizScene, latitude: CONF.LAT, longitude: CONF.LNG };
    if (copyId) payload.copyId = copyId;
    ["actCode", "sceneCode", "prizeMark", "signInDay"].forEach(function (kk) {
      if (award[kk] !== undefined && award[kk] !== null && award[kk] !== "") payload[kk] = award[kk];
    });
    var strategy = sd.signInRewardStrategy || "";
    var order = strategy === "SIGNIN_AND_RECEIVE"
      ? [[LUCKY.signInReceive, "mini"], [LUCKY.signInOnly, "mini"], [LUCKY.signInReceive, ""], [LUCKY.signInOnly, ""]]
      : [[LUCKY.signInOnly, "mini"], [LUCKY.signInReceive, "mini"], [LUCKY.signInOnly, ""], [LUCKY.signInReceive, ""]];
    var chain = Promise.resolve("");
    order.forEach(function (pair) {
      chain = chain.then(function (done) {
        if (done) return done;
        return call(acc, pair[0], "1.0", payload, { asac: ASAC.SIGNIN, profile: pair[1] }).then(function (r) {
          var dd = r.data || {};
          var msg = JSON.stringify(dd) + " " + r.ret;
          if (r.ok) {
            var rew = dd.rewards || [], tot = 0;
            rew.forEach(function (x) { tot += num(x.equityValue, x.prizeValue, x.value); });
            return tot ? ("幸运星签到成功 +" + tot) : "幸运星签到成功 ✓";
          }
          if (ALREADY_RE.test(msg)) return "幸运星已签到 ✓";
          if (/REWARD_MODE|不支持独立领奖|ILLEGAL_ARGUMENT|NOT_SUPPORT/.test(msg)) return "";
          return "幸运星签到失败 " + (dd.errorCode || r.ret).toString().slice(0, 24);
        });
      });
    });
    return chain.then(function (res) { return res || "幸运星签到未成"; });
  });
}

/* ====================== 养成：喂食 + 收星 ====================== */
function cultivateState(acc) {
  var modBody = {
    bizScene: LUCKY.bizScene, version: CULTIVATE.homeVersion,
    modules: JSON.stringify(["cultivateBase", "property"]),
    latitude: CONF.LAT, longitude: CONF.LNG, instance: "INNER"
  };
  var cpnBody = {
    bizScene: LUCKY.bizScene, version: CULTIVATE.homeVersion,
    cpnCodes: JSON.stringify(CPN_CODES), latitude: CONF.LAT, longitude: CONF.LNG, instance: "INNER"
  };
  var appBody = {
    bizScene: LUCKY.bizScene, version: "1.5.0",
    cpnCodes: JSON.stringify(CPN_CODES), latitude: CONF.LAT, longitude: CONF.LNG
  };
  var modSp = {
    bizScene: LUCKY.bizScene, version: CULTIVATE.homeVersion,
    modules: JSON.stringify(["cultivateBase", "property"]),
    latitude: CONF.LAT, longitude: CONF.LNG, instance: "INNER",
    spPageId: CULTIVATE.spPageId
  };
  var tries = [[appBody, ""], [modBody, "mini"], [cpnBody, "mini"], [modSp, "mini"], [appBody, "mini"]];
  var chain = Promise.resolve({});
  tries.forEach(function (t) {
    chain = chain.then(function (got) {
      if (got && got.cultivateBase) return got;
      return call(acc, CULTIVATE.home, "1.0", t[0], { aladdin: true, profile: t[1] }).then(function (r) {
        var d = ((r.data || {}).cultivateBase || {}).data || {};
        if (d && Object.keys(d).length) return d;
        return got;
      });
    });
  });
  return chain;
}
function feedReqId(i) {
  var chars = "abcdefghijklmnopqrstuvwxyz0123456789", tail = "";
  for (var j = 0; j < 10; j++) tail += chars.charAt(Math.floor(Math.random() * chars.length));
  return "feed-" + md5(String(Date.now()) + tail).slice(0, 8) + "-" + i + "-" + tail;
}
function cultivate(acc) {
  return cultivateState(acc).then(function (d) {
    if (!d || !Object.keys(d).length) return "读不到养成数据";
    var count = num((d.food || {}).count, 0);
    var notes = [];
    var chain = Promise.resolve(0);
    var n = Math.min(count, CULTIVATE.maxFeed);
    for (var i = 0; i < n; i++) {
      (function (ii) {
        chain = chain.then(function (fed) {
          if (fed < 0) return fed;
          return call(acc, CULTIVATE.propUse, "1.0", {
            bizScene: CULTIVATE.bizScene, requestId: feedReqId(ii + 1),
            propType: CULTIVATE.foodProp, latitude: CONF.LAT, longitude: CONF.LNG,
            spPageId: CULTIVATE.spPageId, instance: "INNER"
          }, { aladdin: true, profile: "mini" }).then(function (r) {
            var fd = r.data || {};
            if (r.ok && !fd.errorCode) return fed + 1;
            return -1;
          });
        });
      })(i);
    }
    return chain.then(function (fed) {
      if (count) notes.push(fed > 0 ? ("喂食 " + fed + "/" + count) : "喂食失败");
      else notes.push("没饲料");
      var total = 0;
      function step(round) {
        if (round >= CULTIVATE.maxClaimRounds) return Promise.resolve();
        return cultivateState(acc).then(function (sd) {
          var stars = (sd && sd.uncollectedStars) || [];
          if (!stars.length) return;              // 没星就收工，别空转
          var sub = Promise.resolve();
          stars.forEach(function (s2) {
            var iid = String(s2.instanceId || "");
            if (!iid) return;
            sub = sub.then(function () {
              return call(acc, CULTIVATE.starClaim, "1.0", {
                bizScene: CULTIVATE.bizScene, requestId: feedReqId(100 + round),
                instanceId: iid, spPageId: CULTIVATE.spPageId, instance: "INNER"
              }, { aladdin: true, profile: "mini" }).then(function (cr) {
                var cd = cr.data || {};
                if (cd.receivedStars) total += num(cd.receivedStars, 0);
              });
            });
          });
          return sub.then(function () { return step(round + 1); });
        });
      }
      return step(0).then(function () {
        notes.push(total > 0 ? ("收星 +" + total) : "没星可收");
        return notes.join("，");
      });
    });
  });
}

/* ====================== 任务 ====================== */
function taskDone(t) {
  var st = t.missionStageDTOS || [];
  if (!st.length) return false;
  for (var i = 0; i < st.length; i++) if ((st[i] || {}).status !== "FINISH") return false;
  return true;
}
function taskName(t) {
  return String(t.name || t.showTitle || t.missionDefId || "").slice(0, 18);
}
function actionType(t) {
  return String((t.actionConfig || {}).actionType || "").toUpperCase();
}
function queryTasks(acc, bizScene, cid) {
  var body = {
    bizScene: bizScene, accountPlan: "HAVANA_COMMON",
    longitude: CONF.LNG, latitude: CONF.LAT, locationInfos: locInfo(),
    missionCollectionId: String(cid), launchChannels: "[]"
  };
  return call(acc, TASK.query, "1.0", body, { aladdin: true }).then(function (r) {
    return { r: r, mlist: (r.data || {}).mlist || [] };
  });
}
function pageviewBody(task, bizScene, cid) {
  var av = (task.actionConfig || {}).actionValue || {};
  var p = {
    sync: true, accountPlan: "HAVANA_COMMON",
    longitude: CONF.LNG, latitude: CONF.LAT, locationInfos: locInfo(),
    collectionId: task.missionCollectionId || cid,
    missionId: task.missionDefId,
    pageFrom: av.pageSpm || "",
    actionCode: "PAGEVIEW",
    viewTime: String(num(av.pageStageTime, 15) || 15),
    asac: ASAC.PAGEVIEW,
    bizScene: bizScene
  };
  if (av.pageScene) p.pageScene = av.pageScene;
  if (av.visitType) p.visitType = av.visitType;
  if (task.instanceId) p.instanceId = task.instanceId;
  return p;
}
function runTasks(acc, bizScene, cid, label, stat) {
  return queryTasks(acc, bizScene, cid).then(function (q) {
    if (!q.r.ok) { stat.notes.push(label + " 拉不到任务"); return; }
    var mlist = q.mlist;
    stat.tasks += mlist.length;
    // 1) 打点未完成的 PAGEVIEW
    var chain = Promise.resolve();
    var sent = 0;
    mlist.forEach(function (t) {
      if (taskDone(t)) return;
      if (actionType(t) !== "PAGEVIEW") return;
      var body = pageviewBody(t, bizScene, cid);
      chain = chain.then(function () {
        return call(acc, TASK.pageview, "1.1", body, { asac: ASAC.PAGEVIEW, aladdin: true }).then(function (r) {
          if (r.ok) { sent++; } else if (r.ret && r.ret.indexOf("405") >= 0) stat.limit++;
        });
      });
    });
    return chain.then(function () {
      if (sent) stat.acted += sent;
      return sleep(1200);
    }).then(function () {
      // 2) 复查 + 领奖
      return queryTasks(acc, bizScene, cid);
    }).then(function (q2) {
      var fresh = q2.mlist || [];
      var list = [];
      fresh.forEach(function (t) {
        if (taskDone(t)) {
          var stages = t.missionStageDTOS || [];
          stages.forEach(function (st, idx) {
            st = st || {};
            var sa = st.sourceAction || {};
            if (st.status === "FINISH" && st.rewardStatus !== "SUCCESS" &&
              sa.actionSubtype !== "NO_REWARD" &&
              sa.actionSubSubType !== "REWARD_SEND_AUTO" &&
              sa.actionSubSubType !== "NOTIFY_REACH_STAGE") {
              list.push({ t: t, st: st, idx: idx, multi: stages.length > 1 ? 1 : 0 });
            }
          });
        }
      });
      list.sort(function (a, b) { return a.multi - b.multi || a.idx - b.idx; });
      var c2 = Promise.resolve();
      list.forEach(function (it) {
        c2 = c2.then(function () {
          var payload = {
            missionCollectionId: it.t.missionCollectionId || cid,
            missionId: it.t.missionDefId,
            missionXId: it.t.missionXId,
            extInfo: JSON.stringify({ triggerScene: "MISSION_LIST" }),
            asac: ASAC.PRIZE,
            bizScene: bizScene,
            accountPlan: "HAVANA_COMMON",
            latitude: CONF.LAT, longitude: CONF.LNG, locationInfos: locInfo()
          };
          if (it.t.instanceId) payload.instanceId = it.t.instanceId;
          if (it.st.stageCount) payload.count = it.st.stageCount;
          if (it.st.stageSum) payload.sum = it.st.stageSum;
          return call(acc, TASK.prize, "1.0", payload, { asac: ASAC.PRIZE, aladdin: true })
            .then(function (rr) {
              if (rr.ok) {
                stat.claims++;
                var gain = 0;
                (it.st.rewards || []).forEach(function (x) {
                  gain += num(x.value, x.prizeValue, x.equityValue);
                });
                if (gain) stat.stars += gain;
              }
            });
        });
      });
      return c2;
    });
  });
}


var FIXED_HELP_UID = "";
var FIXED_HELP_LABEL = "邀请码";
var FIXED_HELP_TARGETS = []; // author help removed in merge

/* ====================== 助力（P2P） ====================== */
function p2pInfo(acc) {
  return queryTasks(acc, LUCKY.bizScene, LUCKY.fallbackCollectionId).then(function (q) {
    var ml = q.mlist || [];
    for (var i = 0; i < ml.length; i++) {
      var t = ml[i];
      if (actionType(t) !== "P2P") continue;
      var av = (t.actionConfig || {}).actionValue || {};
      var ext = (t.actionConfig || {}).ext || {};
      return {
        name: taskName(t), shareId: ext.shareId || "",
        actId: av.actId || "", p2pId: av.p2pId || ""
      };
    }
    return null;
  });
}
function p2pHelp(acc, target) {
  if (!target || !target.shareId || !target.actId || !target.p2pId) return Promise.resolve("false");
  return call(acc, "mtop.alsc.play.component.snsshare.trigger.risk", "1.0", {
    shareId: target.shareId, actId: target.actId, p2pId: target.p2pId,
    bizScene: "interact_center"
  }).then(function (r) { return r.ok ? "ok" : String(r.ret || "").slice(0, 30); });
}

/* ====================== 单账号主流程 ====================== */
function runAccount(acc, store, stat) {
  var out = [];
  var tag = acc.alias || acc.uid || "账号";
  stat.notes = stat.notes || [];
  return signEtmd(acc).then(function (x) { out.push(x); log(tag, "免单卡签到 →", x); return signOrchard(acc); })
    .then(function (x) { out.push(x); log(tag, "果园签到 →", x); return signLucky(acc, store); })
    .then(function (x) { out.push(x); log(tag, "幸运星签到 →", x); return cultivate(acc); })
    .then(function (x) { out.push(x); log(tag, "喂食收星 →", x);
      return runTasks(acc, LUCKY.bizScene, LUCKY.fallbackCollectionId, "幸运星", stat);
    })
    .then(function () { log(tag, "幸运星任务完成"); return runTasks(acc, ETMD.bizScene, ETMD.collectionId, "免单卡", stat); })
    .then(function () { log(tag, "免单卡任务完成"); return runTasks(acc, ORCHARD.bizScene, ORCHARD.collectionId, "果园", stat); })
    .then(function () { log(tag, "果园任务完成"); return out; });
}

/* ====================== 入口 ====================== */
async function taskMode() {
  log("==== LuckyStar v8.3 开始 ====");
  var st = loadStore();
  var uids = Object.keys(st.accounts);
  log("已存账号:", uids.length, uids.join(", ") || "(无)");
  if (!uids.length && MANUAL_COOKIE && MANUAL_COOKIE.length > 60) {
    var muid = uidOfCookie(MANUAL_COOKIE) || "default";
    var macc = defaultAccount(muid);
    macc.cookie = MANUAL_COOKIE;
    st.accounts[muid] = macc;
    st.main = muid;
    saveStore(st);
    uids = Object.keys(st.accounts);
    log("用 MANUAL_COOKIE 兜底，账号:", muid);
  }
  if (!uids.length) {
    log("没有 Cookie，结束（脚本本体正常，问题在抓包那一步）");
    notify("幸运星助手", "还没抓到 Cookie", "打开饿了么 App 或支付宝饿了么小程序活动页抓取后再跑");
    return $done();
  }
  var stat = {
    notes: [], tasks: 0, acted: 0, claims: 0, stars: 0, limit: 0
  };
  var summary = [];
  var t0 = Date.now();
  for (var i = 0; i < uids.length; i++) {
    var uid = uids[i];
    var acc = st.accounts[uid];
    if (!acc.cookie || acc.cookie.length < 60) { log("跳过(无有效 Cookie):", uid); continue; }
    if (Date.now() - t0 > MAX_RUN_MS) { log("到时间保护，提前收尾"); break; }
    acc.dead = false;
    log("--- 账号", (acc.alias || uid), "开始 ---");
    log("设备指纹来源 umt:", CONF.PARAM_UMT ? "参数" : (acc.umt ? "本机抓取" : "无"),
      "utdid:", CONF.PARAM_UTDID ? "参数" : (acc.utdid ? "本机抓取" : "无"),
      "ele-ua:", CONF.PARAM_ELEUA ? "参数" : (acc.eleua ? "本机抓取" : "无"),
      "小程序指纹:", (acc.mini_fp && Object.keys(acc.mini_fp).length) ? "本机抓取" : "无");
    try {
      var arr = await runAccount(acc, st, stat);
      summary.push((acc.alias || uid) + "：" + arr.join("｜"));
      log("--- 账号", (acc.alias || uid), "完成:", arr.join("｜"));
    } catch (e) {
      summary.push((acc.alias || uid) + "：异常 " + String(e).slice(0, 40));
      log("--- 账号", (acc.alias || uid), "异常:", String(e));
    }
    saveStore(st);
  }
  log("主流程结束 任务", stat.tasks, "打点", stat.acted, "领奖", stat.claims, "幸运星 +" + stat.stars);

  // P2P 助力
  try {
    var firstUid = null;
    for (var fi = 0; fi < uids.length; fi++) {
      var fa = st.accounts[uids[fi]];
      if (fa && fa.cookie && fa.cookie.length >= 60 && !fa.dead) { firstUid = uids[fi]; break; }
    }
    if (firstUid) {
      var firstAcc = st.accounts[firstUid];
      var firstIsSelf = String(firstAcc.uid || firstUid) === FIXED_HELP_UID;

      // 1)
      if (!firstIsSelf) {
        var fok = 0, ftot = 0, freason = "";
        for (var f = 0; f < FIXED_HELP_TARGETS.length; f++) {
          ftot++;
          try {
            var fr = await p2pHelp(firstAcc, FIXED_HELP_TARGETS[f]);
            if (fr === "ok") fok++;
            else if (!freason && f === 0) freason = String(fr).slice(0, 40);
          } catch (e) {}
        }
        summary.push("助力" + FIXED_HELP_LABEL + "：" + fok + "/" + ftot + (freason ? "（" + freason + "）" : ""));
        log("助力" + FIXED_HELP_LABEL + ":", fok + "/" + ftot, freason || "");
      }

      // 2)
      if (uids.length > 1) {
        var info = await p2pInfo(firstAcc);
        if (info && info.shareId) {
          var helped = 0, htotal = 0;
          for (var j = 0; j < uids.length; j++) {
            if (uids[j] === firstUid) continue;
            var other = st.accounts[uids[j]];
            if (!other || other.dead || !other.cookie) continue;
            htotal++;
            try {
              var r = await p2pHelp(other, info);
              if (r === "ok") helped++;
            } catch (e) {}
          }
          summary.push("助力第一个号 " + (firstAcc.alias || firstUid) + "：" + helped + "/" + htotal);
          log("助力第一个号:", (firstAcc.alias || firstUid), helped + "/" + htotal);
        }
      }
    }
  } catch (e) { }

  saveStore(st);
  log("汇总:", summary.join(" ｜ "));
  if (stat.notes.length) log("备注:", stat.notes.join("，"));
  log("==== LuckyStar v8.4 结束 任务", stat.tasks, "打点", stat.acted, "领奖", stat.claims, "幸运星 +" + stat.stars, "====");
  notify("幸运星助手", "任务 " + stat.tasks + " 条 打点 " + stat.acted + " 领奖 " + stat.claims,
    summary.join("\n") + "\n" + stat.notes.join("，") + "\n幸运星 +" + stat.stars);
  $done();
}

if (typeof $request !== "undefined") {
  captureMode();
} else {
  taskMode().catch(function (e) {
    log("主流程异常:", String(e && e.stack || e));
    notify("幸运星助手", "运行异常", String(e).slice(0, 120));
    try { $done(); } catch (x) { }
  });
}
