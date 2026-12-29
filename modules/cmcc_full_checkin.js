// 中国移动全功能签到 (Surge/Loon)
 // 移植自 mli84/cmcc-auto-checkin (Python): cmcc_sign/gold/seed/wed/extra/seckill/rate/session。
 // 加密(AES-128-CBC/MD5/x-token/x-sign)与凭证抓取层复用本仓库 cmcc_checkin.js 的实现,
 // 与旧模块共用同一持久化存储(cmcc_sign_qx_v1), 已抓的 CK/模板可直接用; 请勿与旧模块同时启用 cron 以免重复签到。
 // 未移植: 话费/流量查询(cmcc_fee/flow, 需常驻/Widget)、辽宁专属、Server酱/Bark(用系统通知替代)、
 // 秒杀长时间等待开抢(Surge cron 不宜常驻等待; 仅做资格/场次检查, 场次进行中时立即尝试 redeem)。
const $prefs = {
  valueForKey: k => $persistentStore.read(k),
  setValueForKey: (v, k) => $persistentStore.write(v, k),
  removeValueForKey: k => $persistentStore.write(null, k)
};
const $notify = (t, s, b) => $notification.post(t, s || "", b || "");
const $task = {
  fetch: o => new Promise((resolve, reject) => {
    const method = (o.method || "GET").toLowerCase();
    $httpClient[method]({url: o.url, headers: o.headers || {}, body: o.body}, (err, resp, data) => {
      if (err) reject(err);
      else resolve({statusCode: resp.status, headers: resp.headers, body: data});
    });
  })
};

function cmHex(s) {
  var o = new Uint8Array(s.length / 2);
  for (var i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16);
  return o;
}

var CM_AES = (function () {
  var S = new Uint8Array(256), I = new Uint8Array(256), d = new Uint8Array(256);
  var i, x = 0, xi = 0;
  for (i = 0; i < 256; i++) d[i] = i < 128 ? i << 1 : (i << 1) ^ 0x11b;
  for (i = 0; i < 256; i++) {
    var s = xi ^ (xi << 1) ^ (xi << 2) ^ (xi << 3) ^ (xi << 4);
    s = (s >>> 8) ^ (s & 255) ^ 0x63;
    S[x] = s;
    I[s] = x;
    var x2 = d[x], x4 = d[x2], x8 = d[x4];
    if (!x) { x = xi = 1; } else { x = x2 ^ d[d[d[x8 ^ x2]]]; xi ^= d[d[xi]]; }
  }
  var T = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  var U = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  for (i = 0; i < 256; i++) {
    var a = S[i], a2 = d[a], a3 = a2 ^ a;
    var t = ((a2 << 24) | (a << 16) | (a << 8) | a3) >>> 0;
    T[0][i] = t; T[1][i] = ((t >>> 8) | (t << 24)) >>> 0; T[2][i] = ((t >>> 16) | (t << 16)) >>> 0; T[3][i] = ((t >>> 24) | (t << 8)) >>> 0;
    var b = I[i], b2 = d[b], b4 = d[b2], b8 = d[b4];
    var m9 = b8 ^ b, mb = b8 ^ b2 ^ b, md = b8 ^ b4 ^ b, me = b8 ^ b4 ^ b2;
    var u = ((me << 24) | (m9 << 16) | (md << 8) | mb) >>> 0;
    U[0][i] = u; U[1][i] = ((u >>> 8) | (u << 24)) >>> 0; U[2][i] = ((u >>> 16) | (u << 16)) >>> 0; U[3][i] = ((u >>> 24) | (u << 8)) >>> 0;
  }
  function expand(k) {
    var w = new Uint32Array(44), r = 1;
    for (var n = 0; n < 4; n++) w[n] = ((k[n * 4] << 24) | (k[n * 4 + 1] << 16) | (k[n * 4 + 2] << 8) | k[n * 4 + 3]) >>> 0;
    for (n = 4; n < 44; n++) {
      var v = w[n - 1];
      if (n % 4 === 0) {
        v = ((S[(v >>> 16) & 255] << 24) | (S[(v >>> 8) & 255] << 16) | (S[v & 255] << 8) | S[v >>> 24]) ^ (r << 24);
        r = d[r] & 255;
      }
      w[n] = (w[n - 4] ^ v) >>> 0;
    }
    return w;
  }
  function invExpand(w) {
    var o = new Uint32Array(44);
    for (var r = 0; r <= 10; r++) {
      for (var c = 0; c < 4; c++) {
        var v = w[(10 - r) * 4 + c];
        o[r * 4 + c] = (r === 0 || r === 10) ? v : (U[0][S[v >>> 24]] ^ U[1][S[(v >>> 16) & 255]] ^ U[2][S[(v >>> 8) & 255]] ^ U[3][S[v & 255]]) >>> 0;
      }
    }
    return o;
  }
  function be(b, p) { return ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0; }
  function put(b, p, v) { b[p] = v >>> 24; b[p + 1] = (v >>> 16) & 255; b[p + 2] = (v >>> 8) & 255; b[p + 3] = v & 255; }
  function encrypt(pt, key, iv) {
    var w = expand(key), pad = 16 - (pt.length % 16), n = pt.length + pad, out = new Uint8Array(n);
    out.set(pt);
    for (var i = pt.length; i < n; i++) out[i] = pad;
    var c0 = be(iv, 0), c1 = be(iv, 4), c2 = be(iv, 8), c3 = be(iv, 12);
    var T0 = T[0], T1 = T[1], T2 = T[2], T3 = T[3];
    for (var p = 0; p < n; p += 16) {
      var a = (be(out, p) ^ c0 ^ w[0]) >>> 0, b = (be(out, p + 4) ^ c1 ^ w[1]) >>> 0, c = (be(out, p + 8) ^ c2 ^ w[2]) >>> 0, e = (be(out, p + 12) ^ c3 ^ w[3]) >>> 0;
      var k = 4;
      for (var r = 1; r < 10; r++) {
        var a1 = T0[a >>> 24] ^ T1[(b >>> 16) & 255] ^ T2[(c >>> 8) & 255] ^ T3[e & 255] ^ w[k++];
        var b1 = T0[b >>> 24] ^ T1[(c >>> 16) & 255] ^ T2[(e >>> 8) & 255] ^ T3[a & 255] ^ w[k++];
        var c1x = T0[c >>> 24] ^ T1[(e >>> 16) & 255] ^ T2[(a >>> 8) & 255] ^ T3[b & 255] ^ w[k++];
        var e1 = T0[e >>> 24] ^ T1[(a >>> 16) & 255] ^ T2[(b >>> 8) & 255] ^ T3[c & 255] ^ w[k++];
        a = a1 >>> 0; b = b1 >>> 0; c = c1x >>> 0; e = e1 >>> 0;
      }
      c0 = (((S[a >>> 24] << 24) | (S[(b >>> 16) & 255] << 16) | (S[(c >>> 8) & 255] << 8) | S[e & 255]) ^ w[k++]) >>> 0;
      c1 = (((S[b >>> 24] << 24) | (S[(c >>> 16) & 255] << 16) | (S[(e >>> 8) & 255] << 8) | S[a & 255]) ^ w[k++]) >>> 0;
      c2 = (((S[c >>> 24] << 24) | (S[(e >>> 16) & 255] << 16) | (S[(a >>> 8) & 255] << 8) | S[b & 255]) ^ w[k++]) >>> 0;
      c3 = (((S[e >>> 24] << 24) | (S[(a >>> 16) & 255] << 16) | (S[(b >>> 8) & 255] << 8) | S[c & 255]) ^ w[k++]) >>> 0;
      put(out, p, c0); put(out, p + 4, c1); put(out, p + 8, c2); put(out, p + 12, c3);
    }
    return out;
  }
  function decrypt(ct, key, iv) {
    if (!ct.length || ct.length % 16) return null;
    var w = invExpand(expand(key)), out = new Uint8Array(ct.length);
    var c0 = be(iv, 0), c1 = be(iv, 4), c2 = be(iv, 8), c3 = be(iv, 12);
    var U0 = U[0], U1 = U[1], U2 = U[2], U3 = U[3];
    for (var p = 0; p < ct.length; p += 16) {
      var n0 = be(ct, p), n1 = be(ct, p + 4), n2 = be(ct, p + 8), n3 = be(ct, p + 12);
      var a = (n0 ^ w[0]) >>> 0, b = (n1 ^ w[1]) >>> 0, c = (n2 ^ w[2]) >>> 0, e = (n3 ^ w[3]) >>> 0;
      var k = 4;
      for (var r = 1; r < 10; r++) {
        var a1 = U0[a >>> 24] ^ U1[(e >>> 16) & 255] ^ U2[(c >>> 8) & 255] ^ U3[b & 255] ^ w[k++];
        var b1 = U0[b >>> 24] ^ U1[(a >>> 16) & 255] ^ U2[(e >>> 8) & 255] ^ U3[c & 255] ^ w[k++];
        var c1x = U0[c >>> 24] ^ U1[(b >>> 16) & 255] ^ U2[(a >>> 8) & 255] ^ U3[e & 255] ^ w[k++];
        var e1 = U0[e >>> 24] ^ U1[(c >>> 16) & 255] ^ U2[(b >>> 8) & 255] ^ U3[a & 255] ^ w[k++];
        a = a1 >>> 0; b = b1 >>> 0; c = c1x >>> 0; e = e1 >>> 0;
      }
      var o0 = ((I[a >>> 24] << 24) | (I[(e >>> 16) & 255] << 16) | (I[(c >>> 8) & 255] << 8) | I[b & 255]) ^ w[k++];
      var o1 = ((I[b >>> 24] << 24) | (I[(a >>> 16) & 255] << 16) | (I[(e >>> 8) & 255] << 8) | I[c & 255]) ^ w[k++];
      var o2 = ((I[c >>> 24] << 24) | (I[(b >>> 16) & 255] << 16) | (I[(a >>> 8) & 255] << 8) | I[e & 255]) ^ w[k++];
      var o3 = ((I[e >>> 24] << 24) | (I[(c >>> 16) & 255] << 16) | (I[(b >>> 8) & 255] << 8) | I[a & 255]) ^ w[k++];
      put(out, p, (o0 ^ c0) >>> 0); put(out, p + 4, (o1 ^ c1) >>> 0); put(out, p + 8, (o2 ^ c2) >>> 0); put(out, p + 12, (o3 ^ c3) >>> 0);
      c0 = n0; c1 = n1; c2 = n2; c3 = n3;
    }
    var pad = out[out.length - 1];
    if (pad < 1 || pad > 16) return null;
    for (var q = out.length - pad; q < out.length; q++) if (out[q] !== pad) return null;
    return out.subarray(0, out.length - pad);
  }
  return { encrypt: encrypt, decrypt: decrypt };
})();

var CM_B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function cmB64Dec(s) {
  s = s.replace(/\s+/g, "");
  if (!s.length || s.length % 4 || !/^[A-Za-z0-9+\/]+={0,2}$/.test(s)) return null;
  var map = cmB64Dec.m;
  if (!map) { map = cmB64Dec.m = new Uint8Array(256); for (var i = 0; i < 64; i++) map[CM_B64.charCodeAt(i)] = i; }
  var pad = s.charAt(s.length - 1) === "=" ? (s.charAt(s.length - 2) === "=" ? 2 : 1) : 0;
  var n = s.length / 4 * 3 - pad, o = new Uint8Array(n), p = 0;
  for (var j = 0; j < s.length; j += 4) {
    var v = (map[s.charCodeAt(j)] << 18) | (map[s.charCodeAt(j + 1)] << 12) | (map[s.charCodeAt(j + 2)] << 6) | map[s.charCodeAt(j + 3)];
    if (p < n) o[p++] = v >>> 16;
    if (p < n) o[p++] = (v >>> 8) & 255;
    if (p < n) o[p++] = v & 255;
  }
  return o;
}
function cmB64Enc(b) {
  var parts = [], cur = [], n = b.length;
  for (var i = 0; i < n; i += 3) {
    var a = b[i], c = i + 1 < n ? b[i + 1] : 0, e = i + 2 < n ? b[i + 2] : 0;
    cur.push(CM_B64.charAt(a >>> 2), CM_B64.charAt(((a & 3) << 4) | (c >>> 4)), i + 1 < n ? CM_B64.charAt(((c & 15) << 2) | (e >>> 6)) : "=", i + 2 < n ? CM_B64.charAt(e & 63) : "=");
    if (cur.length >= 8192) { parts.push(cur.join("")); cur = []; }
  }
  parts.push(cur.join(""));
  return parts.join("");
}
function cmUtf8Dec(b) {
  var parts = [], cur = [], i = 0, n = b.length;
  while (i < n) {
    var c = b[i++], u;
    if (c < 0x80) u = c;
    else if (c < 0xe0) u = ((c & 31) << 6) | (b[i++] & 63);
    else if (c < 0xf0) u = ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else u = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    if (u > 0xffff) { u -= 0x10000; cur.push(0xd800 + (u >> 10), 0xdc00 + (u & 1023)); } else cur.push(u);
    if (cur.length >= 4096) { parts.push(String.fromCharCode.apply(null, cur)); cur = []; }
  }
  parts.push(String.fromCharCode.apply(null, cur));
  return parts.join("");
}
function cmUtf8Enc(s) {
  var n = s.length, o = new Uint8Array(n * 3), p = 0;
  for (var i = 0; i < n; i++) {
    var c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < n) { c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(++i) - 0xdc00); }
    if (c < 0x80) o[p++] = c;
    else if (c < 0x800) { o[p++] = 0xc0 | (c >> 6); o[p++] = 0x80 | (c & 63); }
    else if (c < 0x10000) { o[p++] = 0xe0 | (c >> 12); o[p++] = 0x80 | ((c >> 6) & 63); o[p++] = 0x80 | (c & 63); }
    else { o[p++] = 0xf0 | (c >> 18); o[p++] = 0x80 | ((c >> 12) & 63); o[p++] = 0x80 | ((c >> 6) & 63); o[p++] = 0x80 | (c & 63); }
  }
  return o.subarray(0, p);
}
function cmMd5(str) {
  var b = cmUtf8Enc(str), n = b.length, words = ((n + 8) >>> 6) + 1, X = new Int32Array(words * 16), i;
  for (i = 0; i < n; i++) X[i >> 2] |= b[i] << ((i % 4) * 8);
  X[n >> 2] |= 0x80 << ((n % 4) * 8);
  X[words * 16 - 2] = n * 8;
  var K = cmMd5.K;
  if (!K) { K = cmMd5.K = new Int32Array(64); for (i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0; }
  var R = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  var A = 0x67452301, B = 0xefcdab89 | 0, C = 0x98badcfe | 0, D = 0x10325476;
  for (var o = 0; o < X.length; o += 16) {
    var a = A, c1 = B, c = C, d = D;
    for (i = 0; i < 64; i++) {
      var f, g, q = i >> 4;
      if (q === 0) { f = (c1 & c) | (~c1 & d); g = i; }
      else if (q === 1) { f = (d & c1) | (~d & c); g = (5 * i + 1) % 16; }
      else if (q === 2) { f = c1 ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (c1 | ~d); g = (7 * i) % 16; }
      var s = R[q * 4 + (i % 4)], t = (a + f + K[i] + X[o + g]) | 0, tmp = d;
      d = c; c = c1; c1 = (c1 + ((t << s) | (t >>> (32 - s)))) | 0; a = tmp;
    }
    A = (A + a) | 0; B = (B + c1) | 0; C = (C + c) | 0; D = (D + d) | 0;
  }
  var out = "", arr = [A, B, C, D];
  for (i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var v = (arr[i] >>> (j * 8)) & 255; out += (v < 16 ? "0" : "") + v.toString(16); }
  return out;
}

const CMCC_STORE = "cmcc_sign_qx_v1";
const CMCC_BASE = "https://wx.10086.cn";
const CMCC_ACTIVITY = "1021122301";
const CMCC_CHANNEL = "P00000132551";
const CMCC_HUB = "qwhdhub";
const CMCC_H5_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148/wkwebview leadeon/12.5.9/CMCCIT";
const CMCC_APP_UA = "ChinaMobile/12.5.9 (iPhone; iOS 27.0.1; Scale/3.00)";
const CMCC_REQ_KEY = "tVkdaRWRY0ZkV1Vr";
const CMCC_REQ_IV = "VjFSQ1ZtVkQxRTlQ";
const CMCC_RESP_KEY = "RYV0hCV1lV25KYVJ";
const CMCC_TOK_KEY = "bAIgvwAuA4tbDr9d";
const CMCC_TOK_IV = "9791027341711819";
const CMCC_SALT = "Leadeon/SecurityOrganization";

function cmccError(err) {
    return (err && (err.message || err.error)) || String(err || "未知错误");
}

function cmccLog(text) {
    console.log("[中国移动签到] " + text);
}

function cmccMaskPhone(p) {
    var s = String(p || "").replace(/\D/g, "");
    if (s.length === 11) return s.slice(0, 3) + "****" + s.slice(7);
    return s || "";
}

function cmccStatePhone(st) {
    if (!st) return "";
    if (st.base && st.base.userCheckId) {
        var n = parseInt(String(st.base.userCheckId), 16);
        if (n && String(n).length === 11) return String(n);
    }
    if (st.phone) return String(st.phone);
    return "";
}

function cmccNotify(subtitle, body) {
    var st = cmccLoad();
    var ph = cmccMaskPhone(cmccStatePhone(st));
    var sub = (ph ? ph + " · " : "") + (subtitle || "");
    try { $notify("中国移动签到", sub, body || ""); } catch (e) {}
}

function cmccCaptureNotify(detail) {
    var st = cmccLoad();
    var now = Date.now();
    if (st.ckNotifyAt && now - Number(st.ckNotifyAt) < 120000) return;
    st.ckNotifyAt = now;
    cmccSave(st);
    cmccNotify("CK 已获取", detail || "之后会自动签到，也可先手动运行任务「中国移动签到」");
}

function cmccSleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function cmccPad(n) {
    return n < 10 ? "0" + n : String(n);
}

function cmccToday() {
    var d = new Date(Date.now() + 8 * 3600 * 1000);
    return String(d.getUTCFullYear()) + cmccPad(d.getUTCMonth() + 1) + cmccPad(d.getUTCDate());
}

function cmccBytes(s) {
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
    return out;
}

function cmccAesEncStr(text, keyStr, ivStr) {
    return cmB64Enc(CM_AES.encrypt(cmUtf8Enc(text), cmccBytes(keyStr), cmccBytes(ivStr)));
}

function cmccAesDecStr(body, keyStr, ivStr) {
    if (typeof body !== "string") return null;
    var ct = cmB64Dec(body);
    if (!ct || !ct.length) return null;
    var pt = CM_AES.decrypt(ct, cmccBytes(keyStr), cmccBytes(ivStr));
    if (!pt) return null;
    return cmUtf8Dec(pt);
}

function cmccUuid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
        var r = Math.floor(Math.random() * 16);
        var v = c === "x" ? r : ((r & 3) | 8);
        return v.toString(16);
    });
}

function cmccHeader(headers, name) {
    var keys = Object.keys(headers || {});
    for (var i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === name.toLowerCase()) {
            var v = headers[keys[i]];
            return v == null ? "" : String(v);
        }
    }
    return "";
}

function cmccCookieList(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.map(function (x) { return String(x || ""); });
    return String(raw).split(/,(?=\s*[A-Za-z][A-Za-z0-9_\-]*=)/);
}

function cmccCookieMap(raw) {
    var list = cmccCookieList(raw), map = {};
    for (var i = 0; i < list.length; i++) {
        var seg = String(list[i] || "").trim().split(";")[0];
        var eq = seg.indexOf("=");
        if (eq < 1) continue;
        var k = seg.slice(0, eq).trim();
        var v = seg.slice(eq + 1).trim();
        if (k) map[k] = v;
    }
    return map;
}

function cmccAppTokenFromHeaders(headers) {
    var list = cmccCookieList(cmccHeader(headers, "set-cookie"));
    for (var i = 0; i < list.length; i++) {
        var sc = String(list[i] || "").trim();
        if (/(?:^|;\s*)JSESSIONID=/.test(sc)) return sc;
    }
    return "";
}

function cmccLoad() {
    try { return JSON.parse($prefs.valueForKey(CMCC_STORE) || "{}") || {}; } catch (e) { return {}; }
}

function cmccSave(state) {
    try { $prefs.setValueForKey(JSON.stringify(state), CMCC_STORE); } catch (e) {}
}

function cmccUpdate(patch) {
    var st = cmccLoad();
    var keys = Object.keys(patch || {});
    for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k === "base" && patch.base && st.base) st.base = Object.assign({}, st.base, patch.base);
        else st[k] = patch[k];
    }
    cmccSave(st);
    return st;
}

function cmccPickParams(text, out) {
    if (!text) return;
    var s = String(text);
    var m = /\/qwhdmark\/(\d+)/.exec(s);
    if (m && m[1]) out.activityId = m[1];
    var c = /[?&]channelId=([A-Za-z0-9]+)/.exec(s);
    if (c && c[1]) out.channelId = c[1];
}

function cmccLearnParams(url, referer) {
    var patch = {};
    function add(s) {
        if (!s) return;
        var str = String(s);
        cmccPickParams(str, patch);
        try {
            var dec = decodeURIComponent(str);
            if (dec !== str) cmccPickParams(dec, patch);
            var m = /[?&]actUrl=([^&#]+)/.exec(dec);
            if (m) {
                var au = decodeURIComponent(m[1]);
                cmccPickParams(au, patch);
                try { cmccPickParams(decodeURIComponent(au), patch); } catch (e) {}
            }
        } catch (e) {}
    }
    add(url);
    add(referer);
    if (Object.keys(patch).length) cmccUpdate(patch);
}

function cmccOnRequestHeader() {
    var url = ($request && $request.url) || "";
    var headers = ($request && $request.headers) || {};
    if (/\/qwhdhub\/api\/mark\//.test(url)) {
        var ck = cmccHeader(headers, "cookie");
        var m = /(?:^|;\s*)QWHD_SESSION_TOKEN=([^;]+)/.exec(ck);
        if (m) {
            var patch = { h5Token: m[1], h5At: Date.now(), h5Cookie: ck };
            var ref = cmccHeader(headers, "referer");
            if (/\/qwhdmark\//.test(ref)) patch.referer = ref;
            cmccUpdate(patch);
            cmccCaptureNotify("活动 CK 已获取");
        }
        cmccLearnParams(url, cmccHeader(headers, "referer"));
    }
}

function cmccOnRequestBody() {
    var url = ($request && $request.url) || "";
    var body = ($request && $request.body) || "";
    var headers = ($request && $request.headers) || {};
    if (/\/qwhdsso\/appTokenLogin/i.test(url)) {
        var obj = null;
        try { obj = JSON.parse(body); } catch (e) {}
        if (!obj) return;
        var patch = {};
        if (obj.token && /JSESSIONID=/.test(String(obj.token))) {
            patch.appToken = String(obj.token);
            patch.appTokenAt = Date.now();
        }
        if (obj.jwtToken) patch.jwt = String(obj.jwtToken);
        var base = {};
        ["provinceCode", "cityCode", "userCheckId", "carrierOperator", "appVersionCode"].forEach(function (k) {
            if (obj[k]) base[k] = String(obj[k]);
        });
        if (Object.keys(base).length) patch.base = base;
        var ua = cmccHeader(headers, "user-agent");
        if (ua) patch.h5Ua = ua;
        cmccUpdate(patch);
        cmccLearnParams(url, cmccHeader(headers, "referer"));
        if (patch.appToken || patch.base) cmccCaptureNotify("App CK 已保存，之后可自动签到");
        return;
    }
    if (/\/biz-orange\/LN\/.+\/autoLogin/i.test(url)) {
        var plain = cmccAesDecStr(body, CMCC_REQ_KEY, CMCC_REQ_IV);
        if (!plain) return;
        var tpl = null;
        try { tpl = JSON.parse(plain); } catch (e) {}
        if (!tpl || !tpl.xk) return;
        var p = { tpl: plain, xk: String(tpl.xk), tplUrl: url, tplAt: Date.now() };
        var ua2 = cmccHeader(headers, "user-agent");
        if (ua2) p.tplUa = ua2;
        if (tpl.tel) p.phone = String(tpl.tel);
        var hadTpl = !!cmccLoad().tpl;
        cmccUpdate(p);
        if (!hadTpl) cmccCaptureNotify("自动登录模板已保存，可自动刷新 CK");
    }
}

function cmccOnResponse() {
    var headers = ($response && $response.headers) || {};
    var body = ($response && $response.body) || "";
    var map = cmccCookieMap(cmccHeader(headers, "set-cookie"));
    if (map.QWHD_SESSION_TOKEN) {
        var parts = [];
        if (map.qwhd_center_router) parts.push("qwhd_center_router=" + map.qwhd_center_router);
        if (map.yx) parts.push("yx=" + map.yx);
        parts.push("QWHD_SESSION_TOKEN=" + map.QWHD_SESSION_TOKEN);
        var patch = { h5Token: map.QWHD_SESSION_TOKEN, h5At: Date.now(), h5Cookie: parts.join("; ") };
        var reqUrl = (typeof $request !== "undefined" && $request && $request.url) || "";
        if (/\/qwhdmark\//.test(reqUrl)) patch.referer = reqUrl;
        cmccUpdate(patch);
        cmccCaptureNotify("活动 CK 已获取");
    }
    if (typeof body !== "string" || !body.length) return;
    var obj = null;
    try { obj = JSON.parse(body); } catch (e) {}
    if (obj) {
        if (obj.code === "SUCCESS" && obj.data && obj.data.jwt) {
            cmccUpdate({ jwt: String(obj.data.jwt), jwtAt: Date.now() });
            cmccCaptureNotify("登录凭证已更新");
            if (obj.data.url) {
                try { cmccLearnParams("", decodeURIComponent(obj.data.url)); } catch (e) { cmccLearnParams("", obj.data.url); }
            }
        }
        return;
    }
    if (body.length > 200000 || !/^[A-Za-z0-9+/=\s]+$/.test(body)) return;
    var dec = cmccAesDecStr(body, CMCC_RESP_KEY, CMCC_REQ_IV);
    if (!dec) return;
    var d = null;
    try { d = JSON.parse(dec); } catch (e) {}
    if (d && String(d.retCode) === "000000") {
        var at = cmccAppTokenFromHeaders(headers);
        if (at) {
            var okPatch = { appToken: at, appTokenAt: Date.now() };
            if (d.rspBody && /^1\d{10}$/.test(String(d.rspBody.userName || ""))) okPatch.phone = String(d.rspBody.userName);
            cmccUpdate(okPatch);
            cmccCaptureNotify("App CK 已获取");
        }
    }
}

function cmccEnsureBase(st) {
    var tpl = null;
    try { tpl = JSON.parse(st.tpl || "{}"); } catch (e) { tpl = null; }
    var b = st.base || {};
    if (!b.provinceCode && tpl && tpl.prov) b.provinceCode = String(tpl.prov);
    if (!b.cityCode && tpl && tpl.city) b.cityCode = String(tpl.city);
    if (!b.userCheckId) {
        var ph = st.phone || (tpl && tpl.tel) || "";
        if (/^1\d{10}$/.test(String(ph))) b.userCheckId = parseInt(String(ph), 10).toString(16);
    }
    if (!b.appVersionCode && tpl && tpl.cv) b.appVersionCode = String(tpl.cv);
    if (!b.carrierOperator) b.carrierOperator = "002";
    if (!b.provinceCode) b.provinceCode = "571";
    if (!b.cityCode) b.cityCode = "0579";
    if (!b.appVersionCode) b.appVersionCode = "12.5.9";
    st.base = b;
    return b;
}

function cmccMintAllowed(st) {
    var tpl = null;
    try { tpl = JSON.parse(st.tpl || "{}"); } catch (e) { tpl = null; }
    if (!tpl || !st.xk) return false;
    if (st.base && st.base.userCheckId && tpl.tel) {
        var dec = String(parseInt(String(st.base.userCheckId), 16));
        if (dec !== String(tpl.tel)) return false;
    }
    return true;
}

async function cmccGetLoginPage(st, actUrlOverride) {
    var activityId = st.activityId || CMCC_ACTIVITY;
    var channelId = st.channelId || CMCC_CHANNEL;
    var actUrl = actUrlOverride || (CMCC_BASE + "/" + CMCC_HUB + "/qwhdmark/" + activityId + "?channelId=" + channelId);
    var loginUrl = CMCC_BASE + "/qwhdsso/login?dlwmh=true&actUrl=" + encodeURIComponent(actUrl);
    var res = await $task.fetch({
        url: loginUrl,
        method: "GET",
        headers: {
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh-Hans;q=0.9",
            "User-Agent": st.h5Ua || CMCC_H5_UA
        }
    });
    if (res.statusCode < 200 || res.statusCode >= 300) throw new Error("登录页 HTTP " + res.statusCode);
    var html = String(res.body || "");
    var m = /loginPath\s*=\s*['"]([^'"]+)['"]/.exec(html);
    if (!m) m = /(\/appTokenLogin\?sid=[A-Za-z0-9]+)/.exec(html);
    if (!m) throw new Error("登录页未返回 sid");
    var p = m[1];
    if (p.charAt(0) !== "/") p = "/" + p;
    if (p.indexOf("/qwhdsso/") !== 0) p = "/qwhdsso" + p;
    return { url: CMCC_BASE + p, actUrl: actUrl, loginUrl: loginUrl };
}

async function cmccPostLogin(st, lp, kind, value) {
    var base = cmccEnsureBase(st);
    var body = {
        jwtToken: kind === "jwt" ? value : null,
        token: kind === "jwt" ? "" : value,
        provinceCode: base.provinceCode,
        cityCode: base.cityCode,
        userCheckId: base.userCheckId,
        carrierOperator: base.carrierOperator || "002",
        appVersionCode: base.appVersionCode || "12.5.9",
        took: 60 + Math.floor(Math.random() * 300)
    };
    var res = await $task.fetch({
        url: lp.url,
        method: "POST",
        headers: {
            "Accept": "*/*",
            "Content-Type": "application/json;charset=UTF-8",
            "Origin": CMCC_BASE,
            "Referer": lp.loginUrl,
            "Accept-Language": "zh-CN,zh-Hans;q=0.9",
            "User-Agent": st.h5Ua || CMCC_H5_UA
        },
        body: JSON.stringify(body)
    });
    var json = null;
    try { json = JSON.parse(res.body || ""); } catch (e) {}
    if (!json) throw new Error("登录返回无法解析（HTTP " + res.statusCode + "）");
    return json;
}

async function cmccMint(st) {
    var now = Date.now();
    if (!cmccMintAllowed(st)) throw new Error("缺少可用的自动登录模板，请冷启动中国移动 App 一次");
    if (st.blockedUntil && Number(st.blockedUntil) > now) throw new Error("登录风控静默中，暂不自动刷新 CK");
    if (st.mintAt && now - Number(st.mintAt) < 10 * 60 * 1000) throw new Error("距上次自动刷新不足 10 分钟");
    var url = st.tplUrl || "https://client.app.coc.10086.cn/biz-orange/LN/uamrandcodelogin/autoLogin";
    var plain = String(st.tpl || "");
    var xk = String(st.xk || "");
    var ts = String(now);
    var nonce = String(10000000 + Math.floor(Math.random() * 90000000));
    var jsid = cmccUuid();
    var path = url.replace(/^https?:\/\/[^/]+/, "");
    var tok = cmB64Enc(CM_AES.encrypt(cmUtf8Enc(xk + "_" + path + "_" + ts + "_" + nonce), cmccBytes(CMCC_TOK_KEY), cmccBytes(CMCC_TOK_IV)));
    var xs = cmMd5(url + "_" + plain + "_" + CMCC_SALT);
    var sign = cmMd5(tok + "_" + ts + "_" + nonce + "_" + jsid);
    var payload = cmccAesEncStr(plain, CMCC_REQ_KEY, CMCC_REQ_IV);
    st.mintAt = now;
    cmccSave(st);
    var res = await $task.fetch({
        url: url,
        method: "POST",
        headers: {
            "Accept": "*/*",
            "xs": xs,
            "x-sign": sign,
            "x-nonce": nonce,
            "x-token": tok,
            "x-qen": "14",
            "x-time": ts,
            "Accept-Encoding": "deflate",
            "Accept-Language": "zh-Hans-CN;q=1",
            "Content-Type": "application/Json",
            "User-Agent": st.tplUa || CMCC_APP_UA,
            "Cookie": "JSESSIONID=" + jsid + "; UID=placeholder"
        },
        body: payload
    });
    var dec = cmccAesDecStr(res.body, CMCC_RESP_KEY, CMCC_REQ_IV);
    var obj = null;
    try { obj = JSON.parse(dec || ""); } catch (e) {}
    if (!obj) throw new Error("自动登录返回无法解密（HTTP " + res.statusCode + "）");
    var code = String(obj.retCode || "");
    if (code !== "000000") {
        var block = 0;
        if (code === "214100") block = 2 * 3600 * 1000;
        else if (code === "214103") block = 24 * 3600 * 1000;
        else if (code === "213245") block = 2 * 3600 * 1000;
        else if (code === "233031") block = 10 * 60 * 1000;
        else if (code === "420000") block = 2 * 3600 * 1000;
        if (block) {
            st.blockedUntil = Date.now() + block;
            st.blockedCode = code;
            cmccSave(st);
        }
        throw new Error("自动登录失败：" + code + " " + (obj.retDesc || ""));
    }
    var at = cmccAppTokenFromHeaders(res.headers);
    if (!at) throw new Error("自动登录未返回新的 App 会话");
    st.appToken = at;
    st.appTokenAt = Date.now();
    st.blockedUntil = 0;
    st.blockedCode = "";
    cmccSave(st);
    cmccLog("已自动刷新 App CK");
    return at;
}

// ---------- 通用会话层 (对应 cmcc_sign.exchange_session, 泛化到任意活动页) ----------
var cmccSessions = {};
function cmccBjDate() { return new Date(Date.now() + 8 * 3600 * 1000); }
function cmccWeekday() { var d = cmccBjDate().getUTCDay(); return d === 0 ? 7 : d; } // 1=周一..7=周日
function cmccMainActUrl(st) {
  return CMCC_BASE + "/" + CMCC_HUB + "/qwhdmark/" + (st.activityId || CMCC_ACTIVITY) + "?channelId=" + (st.channelId || CMCC_CHANNEL);
}
async function cmccEstablish(st, actUrl) {
  actUrl = actUrl || cmccMainActUrl(st);
  if (cmccSessions[actUrl]) return cmccSessions[actUrl];
  var lp = await cmccGetLoginPage(st, actUrl);
  var resp = null;
  if (st.jwt) { resp = await cmccPostLogin(st, lp, "jwt", st.jwt); if (resp.code !== "SUCCESS") resp = null; }
  if (!resp && st.appToken) { resp = await cmccPostLogin(st, lp, "token", st.appToken); if (resp.code !== "SUCCESS") resp = null; }
  if (!resp) {
    var fresh = await cmccMint(st);
    resp = await cmccPostLogin(st, lp, "token", fresh);
    if (resp.code !== "SUCCESS") throw new Error("App 登录失败：" + (resp.code || "") + " " + (resp.msg || ""));
  }
  var data = resp.data || {};
  if (!data.url) throw new Error("登录响应缺少活动页地址");
  if (data.jwt) { st.jwt = String(data.jwt); st.jwtAt = Date.now(); cmccSave(st); }
  var res = await $task.fetch({ url: data.url, method: "GET", headers: {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh-Hans;q=0.9", "User-Agent": st.h5Ua || CMCC_H5_UA } });
  var map = cmccCookieMap(cmccHeader(res.headers, "set-cookie"));
  var names = Object.keys(map), hasToken = names.some(function (n) { return /SESSION_TOKEN$/.test(n); });
  if (!hasToken) throw new Error("活动会话未下发 SESSION_TOKEN (HTTP " + res.statusCode + ")");
  var cookie = names.map(function (n) { return n + "=" + map[n]; }).join("; ");
  var session = { cookie: cookie, referer: data.url };
  cmccSessions[actUrl] = session;
  if (actUrl === cmccMainActUrl(st) && map.QWHD_SESSION_TOKEN) {
    st.h5Cookie = cookie; st.h5Token = map.QWHD_SESSION_TOKEN; st.h5At = Date.now(); st.referer = data.url; cmccSave(st);
  }
  return session;
}
function cmccApiHeaders(st, session, referer) {
  return { "Accept": "*/*", "Content-Type": "application/json;charset=UTF-8", "Origin": CMCC_BASE,
    "Referer": referer || session.referer, "login-check": "1", "x-requested-with": "XMLHttpRequest",
    "Accept-Language": "zh-CN,zh-Hans;q=0.9", "User-Agent": st.h5Ua || CMCC_H5_UA, "Cookie": session.cookie };
}
async function cmccCall(st, session, method, path, body, referer) {
  var url = /^https:\/\//.test(path) ? path : CMCC_BASE + path;
  try {
    var res = await $task.fetch({ url: url, method: method, headers: cmccApiHeaders(st, session, referer),
      body: method === "GET" ? undefined : JSON.stringify(body || {}) });
    var json = null; try { json = JSON.parse(res.body || ""); } catch (e) {}
    if (!json) return { code: "HTTP_" + res.statusCode, msg: "响应非 JSON" };
    var map = cmccCookieMap(cmccHeader(res.headers, "set-cookie"));
    var names = Object.keys(map);
    if (names.some(function (n) { return /SESSION_TOKEN$/.test(n); }))
      session.cookie = names.map(function (n) { return n + "=" + map[n]; }).join("; ");
    return json;
  } catch (e) { return { code: "NETWORK_ERROR", msg: cmccError(e) }; }
}
function cmccMark(st, session, path, body) { return cmccCall(st, session, "POST", "/qwhdhub/api/mark/" + path, body); }

// ---------- 主签到 + 累计/连签领奖 (cmcc_sign.py) ----------
async function cmccDoSign(st, lines) {
  var session = await cmccEstablish(st);
  var today = cmccToday();
  var r = await cmccMark(st, session, "mark31/markstatus", {});
  if (r.code !== "SUCCESS") throw new Error("markstatus 失败: " + r.code + " " + (r.msg || ""));
  var data = r.data || {}, acc = (data.userinfo || {}).accumulateTimes;
  var signed = (data.markstatus || []).some(function (d) { return String(d.date) === today && String(d.status) === "1"; });
  if (signed) lines.push("今日已签到（累计 " + acc + " 天）");
  else {
    var m = await cmccMark(st, session, "mark31/domark", { date: today });
    if (m.code === "SUCCESS" || m.status === "HAVE_MARKED" || /已签/.test(m.msg || "")) {
      var prize = m.data && m.data.markPrize;
      lines.push((m.status === "HAVE_MARKED" ? "今日已签到过" : "签到成功") + (prize && prize.name ? "，奖品 " + prize.name : ""));
      var r2 = await cmccMark(st, session, "mark31/markstatus", {});
      if (r2.code === "SUCCESS") { data = r2.data || data; acc = (data.userinfo || {}).accumulateTimes; }
      lines[lines.length - 1] += "（累计 " + acc + " 天）";
    } else lines.push("签到失败: " + m.code + " " + (m.msg || ""));
  }
  var latest = await cmccMark(st, session, "mark31/markstatus", {});
  var chances = (latest.data || {}).taskAwardChance || [];
  if (!chances.length) lines.push("[领奖] 无可领累计/连签奖励");
  for (var i = 0; i < chances.length; i++) {
    var t = chances[i]; if (!t.id) continue;
    var a = await cmccMark(st, session, "mark31/taskAward/" + encodeURIComponent(String(t.id)), {});
    var d = a.data || {};
    lines.push("[领奖] 任务" + t.id + (d.prizeName ? " 领到 " + d.prizeName : ": " + (a.status || a.code) + " " + (a.msg || "")));
    await cmccSleep(1200);
  }
  return session;
}

// ---------- 开放平台握手 (cmcc_extra.open_handshake / cmcc_wed 同款) ----------
var cmccOpenCache = null;
async function cmccOpenSession(st) {
  if (cmccOpenCache) return cmccOpenCache;
  var entry = CMCC_BASE + "/hlwyxhdhub/act-wedrecharge/1024101716?pageId=1849008675699650560&channelId=P00000093619";
  cmccOpenCache = await cmccEstablish(st, entry);
  return cmccOpenCache;
}
async function cmccOpenHandshake(st, jtToken, scan, jumpUrl) {
  try {
    var s2;
    if (jumpUrl && /^https:\/\/wx\.10086\.cn\//.test(jumpUrl)) {
      var sep = jumpUrl.indexOf("?") >= 0 ? "&" : "?";
      s2 = await cmccEstablish(st, jumpUrl + sep + "jtToken=" + encodeURIComponent(jtToken));
    } else s2 = await cmccOpenSession(st);
    async function getCt() {
      var info = await cmccCall(st, s2, "POST", "/hlwyxhdhub/api/open/_pub/task/getOneTaskInfo", { jtToken: jtToken });
      var d = info.data || {}; return { ct: d.cToken || "", scan: d.scanTime };
    }
    var g = await getCt(); if (!g.ct) return false;
    var fin = await cmccCall(st, s2, "POST", "/hlwyxhdhub/api/open/_pub/task/openFinish", { cToken: g.ct });
    if (fin.code === "SUCCESS") return true;
    g = await getCt(); if (!g.ct) return false;
    await cmccSleep((Math.min(Number(g.scan || scan || 0), 20) + 1) * 1000);
    fin = await cmccCall(st, s2, "POST", "/hlwyxhdhub/api/open/_pub/task/openFinish", { cToken: g.ct });
    return fin.code === "SUCCESS";
  } catch (e) { return false; }
}

// ---------- AI豆任务 (cmcc_extra.run_mark_tasks) ----------
async function cmccMarkTasks(st, session, lines) {
  var tl = await cmccCall(st, session, "POST", "/qwhdhub/api/mark/task/taskList", {});
  var tasks = ((tl.data || {}).tasks) || [];
  var ext = tasks.filter(function (t) { return t.status === 0 && t.taskClasifiName === "外部合作区"; });
  var todo = tasks.filter(function (t) { return t.status === 0 && t.taskClasifiName !== "外部合作区"; });
  var got = 0, skipped = 0;
  var pending = tasks.filter(function (t) { return t.status === 1; });
  for (var i = 0; i < pending.length; i++) {
    var aw = await cmccCall(st, session, "POST", "/qwhdhub/api/mark/task/getTaskAward", { taskId: String(pending[i].taskId || "") });
    if (aw.code === "SUCCESS") { got++; cmccLog("[AI豆] 补领 " + (pending[i].taskName || "") + " +" + ((aw.data || {}).awardNum)); }
    await cmccSleep(300);
  }
  for (var j = 0; j < todo.length; j++) {
    var t = todo[j], tid = String(t.taskId || ""); if (!tid) continue;
    var ju = String(t.jumpUrl || "");
    var info = await cmccCall(st, session, "POST", "/qwhdhub/api/mark/task/taskInfo", { taskId: tid });
    var d = info.data || {}, taskType = String(d.taskType || ""), scan = Number(d.scanTime || 0);
    var done = false, r = null;
    if (d.taskToken) done = await cmccOpenHandshake(st, String(d.taskToken), scan);
    if (!done) {
      r = await cmccCall(st, session, "POST", "/qwhdhub/api/mark/task/finishTask", { taskId: tid, taskType: taskType });
      if (r.code !== "SUCCESS" && /公众号/.test(r.msg || "")) { skipped++; continue; }
      if (r.code !== "SUCCESS" && /^https:\/\//.test(ju)) {
        try { await $task.fetch({ url: ju, method: "GET", headers: cmccApiHeaders(st, session) }); } catch (e) {}
        r = await cmccCall(st, session, "POST", "/qwhdhub/api/mark/task/finishTask", { taskId: tid, taskType: taskType }, ju);
        if (r.code !== "SUCCESS" && scan) {
          await cmccSleep((Math.min(scan, 15) + 1) * 1000);
          r = await cmccCall(st, session, "POST", "/qwhdhub/api/mark/task/finishTask", { taskId: tid, taskType: taskType }, ju);
        }
      }
      if (r.code !== "SUCCESS" && /特殊处理|openFinish/.test(r.msg || "")) {
        var mm = /taskToken=([^&]+)/.exec(ju);
        if (mm && await cmccOpenHandshake(st, decodeURIComponent(mm[1]), scan)) { done = true; r = { code: "SUCCESS" }; }
      }
    }
    if (done || (r && r.code === "SUCCESS")) {
      var aw2 = await cmccCall(st, session, "POST", "/qwhdhub/api/mark/task/getTaskAward", { taskId: tid });
      cmccLog("[AI豆] " + (t.taskName || tid) + " +" + (aw2.code === "SUCCESS" ? (aw2.data || {}).awardNum : "?"));
      got++;
    } else skipped++;
    await cmccSleep(400);
  }
  lines.push("[AI豆任务] 待办 " + todo.length + "，完成 " + got + "，跳过 " + skipped + "，外部合作区 " + ext.length + " 未计入");
}

// ---------- AI豆兑换话费券 (cmcc_gold.py, 5→2→1.5→1) ----------
async function cmccGold(st, session, lines) {
  var TIERS = ["5元话费券", "2元话费券", "1.5元话费券", "1元话费券"], MIN_STOCK = 100;
  async function state() {
    var r = await cmccMark(st, session, "task/getExchangeList", { channel: "app" });
    var d = r.data || {};
    return { balance: Number(d.currentFee || 0), data: d, prizes: Array.isArray(d.prizes) ? d.prizes : [] };
  }
  var s0 = await state();
  lines.push("[AI豆兑换] 余额 " + s0.balance + "（累计 " + Number(s0.data.totalFee || 0) + "，已兑 " + Number(s0.data.exchangeFee || 0) + "）");
  TIERS.forEach(function (name) {
    var p = s0.prizes.filter(function (x) { return x.name === name; })[0];
    if (p) lines.push("[档位] " + name + " " + Number(p.cost || 0) + "豆 库存 " + Number(p.stock || 0) +
      "（" + (p.status === "WITHOUT" ? (Number(p.stock || 0) <= MIN_STOCK ? "已抢光" : "可兑") : p.status === "USED" ? "已兑过" : p.status) + "）");
  });
  var exchanged = 0;
  for (var round = 0; round < 8; round++) {
    var s = await state(), target = null;
    for (var i = 0; i < TIERS.length; i++) {
      var p = s.prizes.filter(function (x) { return x.name === TIERS[i]; })[0];
      if (p && p.status === "WITHOUT" && Number(p.stock || 0) > MIN_STOCK && Number(p.cost || 0) <= s.balance) { target = p; break; }
    }
    if (!target) break;
    var stock = await cmccMark(st, session, "task/checkStock", { prizeId: target.id });
    var left = (stock.data || {}).stock;
    if (typeof left !== "number" || left <= MIN_STOCK) { target.status = "SOLDOUT"; continue; }
    var r = await cmccMark(st, session, "task/exchange", { prizeId: target.id });
    if (r.code === "SUCCESS") { exchanged++; lines.push("[兑换] " + target.name + " 成功"); await cmccSleep(1000); continue; }
    var reason = { 1: "内部员工不在兑换范围", 2: "今日已抢光", 3: "今日已抢光" }[r.data] || ("错误码 " + r.data);
    lines.push("[兑换] " + target.name + " 失败：" + reason);
    if (r.data === 1) break;
    break;
  }
  if (!exchanged) lines.push("[兑换] 本次无可兑档位（AI豆不足/已兑过/已抢光）");
}

// ---------- AI豆苗阳光值 (cmcc_seed.py) ----------
async function cmccSeed(st, lines) {
  var BASE = "https://dev.coc.10086.cn/coc3/coc3-market-activity";
  var LOGIN = "https://dev.coc.10086.cn/coc3/gr/login/ssoRights/userLoginV2";
  var PAGE = "https://dev.coc.10086.cn/coc3/canvas/rightsmarket-h5-canvas/online/2026dmycj?pageRecorded=true";
  var CHANNEL = "P00000011939", WTAC = "P00000008211_";
  async function login(ticket) {
    var res = await $task.fetch({ url: LOGIN, method: "POST", headers: {
      "User-Agent": st.h5Ua || CMCC_H5_UA, "Accept": "application/json, text/plain, */*",
      "Content-Type": "application/json;charset=utf-8", "Origin": "https://dev.coc.10086.cn", "Referer": PAGE },
      body: JSON.stringify({ ticket: ticket, ticketType: 11, businessType: "RIGHTS_MARKET", wxoaType: "", m1: "", m2: "", s1: "", s2: "", from: "", jsid: ticket }) });
    var j = null; try { j = JSON.parse(res.body || ""); } catch (e) {}
    return j && j.data && j.data.token ? String(j.data.token) : "";
  }
  var token = st.appToken ? await login(st.appToken) : "";
  if (!token) { var fresh = await cmccMint(st); token = await login(fresh); }
  if (!token) { lines.push("[AI豆苗] coc3 ticket 换 token 失败，跳过"); return; }
  async function post(path, body) {
    try {
      var res = await $task.fetch({ url: BASE + path, method: "POST", headers: {
        "User-Agent": st.h5Ua || CMCC_H5_UA, "Accept": "application/json, text/plain, */*",
        "Content-Type": "application/json;charset=utf-8", "Origin": "https://dev.coc.10086.cn",
        "Referer": PAGE, "phone": token }, body: JSON.stringify(body || {}) });
      return JSON.parse(res.body || "{}");
    } catch (e) { return { resultCode: "NETWORK_ERROR", msg: cmccError(e) }; }
  }
  async function growth() {
    var r = await post("/api/activity/slgCredits/queryGrowthValue", { activityId: 17692 });
    return r.resultCode === 0 ? (r.data || {}).growthValue : null;
  }
  var before = await growth();
  // 签到 (本地状态防重复, 同 Python)
  st.seed = st.seed || {};
  var info = await post("/cmpp-manage/task/getTaskSignInfo", { taskId: 3115, needQyCredits: 1, needLimit: 0 });
  var today = cmccToday();
  if (info.resultCode !== 0) lines.push("[AI豆苗] 签到信息失败: " + info.resultCode + " " + (info.msg || ""));
  else {
    var count = Number((info.data || {}).accumulateCount || 0);
    if (st.seed.lastSignDate === today) lines.push("[AI豆苗] 今日已签到（本地记录）");
    else if (st.seed.lastSignCount != null && count > Number(st.seed.lastSignCount)) {
      st.seed.lastSignDate = today; st.seed.lastSignCount = count; cmccSave(st);
      lines.push("[AI豆苗] 今日已签到（天数已增加）");
    } else if (st.seed.lastSignCount == null && count > 0) {
      st.seed.lastSignDate = today; st.seed.lastSignCount = count; cmccSave(st);
      lines.push("[AI豆苗] 已有签到记录，今日不重复签");
    } else {
      var sr = await post("/cmpp-manage/task/accumulateSign",
        { taskId: 3115, channelCode: CHANNEL, needLimit: 0, wtAc: WTAC, wtAcId: cmccUuid() });
      if (sr.resultCode === 0 && Array.isArray(sr.data) && sr.data.length) {
        st.seed.lastSignDate = today; st.seed.lastSignCount = count + 1; cmccSave(st);
        lines.push("[AI豆苗] 签到成功：" + sr.data.map(function (a) { return a.awardName || "奖励"; }).join("、"));
      } else if (sr.resultCode === 500 || sr.resultCode === 502 || /已签|重复/.test(sr.msg || "")) {
        st.seed.lastSignDate = today; st.seed.lastSignCount = count; cmccSave(st);
        lines.push("[AI豆苗] 今日已签到");
      } else lines.push("[AI豆苗] 签到失败: " + sr.resultCode + " " + (sr.msg || ""));
    }
  }
  // 任务: 类型 3 订购 / 6 邀请跳过, 其余 visit/share
  var tr = await post("/cmpp-manage/task/getGrowthTaskList", { taskListId: 55 });
  if (tr.resultCode !== 0) lines.push("[AI豆苗] 任务清单失败: " + tr.resultCode);
  else {
    var todo = (tr.data || []).filter(function (t) { return t.isFinish === 0; }), done = 0, skipped = [];
    for (var i = 0; i < todo.length; i++) {
      var t = todo[i], title = t.taskMainTitle || ("任务" + t.taskId);
      if (t.taskType === 3 || t.taskType === 6) { skipped.push(title + "（" + (t.taskType === 3 ? "需真实办理/订购" : "需真实好友助力") + "）"); continue; }
      if ([1, 2, 4, 5].indexOf(t.taskType) < 0) { skipped.push(title + "（类型" + t.taskType + "）"); continue; }
      var key = (/\/online\/([^/?#]+)/.exec(String(t.unfinishRedirectUrl || "")) || [])[1] || "";
      if (t.taskType !== 2 && !key) { skipped.push(title + "（缺少目标页）"); continue; }
      async function doTask() {
        return t.taskType === 2
          ? post("/cmpp-manage/task/share", { channelCode: CHANNEL, visitUrl: "2026dmycj", taskId: t.taskId })
          : post("/cmpp-manage/task/visit", { channelCode: CHANNEL, visitUrl: key, taskId: t.taskId });
      }
      var resp = await doTask();
      if (typeof resp.data === "string" && /频繁/.test(resp.data)) { await cmccSleep(5000); resp = await doTask(); }
      if (resp.resultCode === 0 && (resp.data == null || resp.data === true)) { done++; lines.push("[AI豆苗] ✓ " + title); }
      else if (resp.resultCode === 0 && typeof resp.data === "string") skipped.push(title + "（" + resp.data + "）");
      else lines.push("[AI豆苗] ✗ " + title + "：" + (resp.msg || resp.resultCode));
      await cmccSleep(1000);
    }
    if (skipped.length) lines.push("[AI豆苗] 跳过: " + skipped.join("；"));
    if (!todo.length) lines.push("[AI豆苗] 任务已全部完成");
  }
  // 领阳光值气泡
  var home = await post("/api/activity/slgCredits/getSlgCreditsHomePage", { activityId: 17692 });
  var records = ((home.data || {}).unreceivedCreditsVOList) || [], got = 0;
  if (!records.length) lines.push("[AI豆苗] 待领阳光值：无");
  for (var k = 0; k < records.length; k++) {
    var cr = await post("/api/activity/slgCredits/getGrowthBubble",
      { activityId: 17692, creditsRecordId: records[k].recordId, referer: "2026dmycj", channelNo: CHANNEL });
    if (cr.resultCode === 0) { got += Number(records[k].showNum || 0); lines.push("[AI豆苗] ✓ 领取 " + (records[k].showName || "阳光值") + " +" + records[k].showNum); }
    else lines.push("[AI豆苗] ✗ 领取失败: " + (cr.msg || cr.resultCode));
    await cmccSleep(500);
  }
  var after = await growth();
  lines.push("[阳光值] " + (before == null ? "?" : before) + " → " + (after == null ? "?" : after) + (got ? "（本次领取 +" + got + "）" : ""));
}

// ---------- 周三充值日 (cmcc_wed.py, 不含长时间等待秒杀) ----------
async function cmccWed(st, lines) {
  var ENTRY = CMCC_BASE + "/hlwyxhdhub/act-wedrecharge/1024101716?pageId=1849008675699650560&channelId=P00000093619";
  var session = await cmccEstablish(st, ENTRY);
  async function wed(path, payload) {
    var r = await cmccCall(st, session, "POST", "/hlwyxhdhub/api/wedrecharge/" + path, payload || {});
    if (String(r.code) !== "0") throw new Error(path + " 失败: " + r.code + " " + (r.msg || ""));
    return r.data || {};
  }
  await wed("queryActivityInfo");
  var state = await wed("queryPictureActInfo");
  var tasks = await wed("taskList");
  var TIERS = { dp1: "95折话费券", dp2: "9折话费券", dp3: "8折话费券" };
  lines.push("[周三充值日] 剩余抽奖 " + state.drawTimes + " 次，当前拼图 " + (TIERS["dp" + state.activeIndex] || state.activeIndex));
  function puzzleText(s) {
    var pics = s.pictureList || {}, out = [];
    Object.keys(pics).sort().forEach(function (idx) {
      var pieces = pics[idx] || {}, keys = Object.keys(pieces);
      var held = keys.filter(function (k) { return Number(pieces[k]) >= 1; }).length;
      out.push("拼图" + idx + " " + held + "/" + keys.length + (keys.length && held === keys.length ? " ✓集齐" : ""));
    });
    return out.join("，");
  }
  lines.push("[周三充值日] " + puzzleText(state));
  var SKIP = { yqyh: "需邀请助力", czhf: "需真实充值", llym: "需App内浏览", dlhd: "进页自动完成" };
  var todo = (Array.isArray(tasks) ? tasks : []).filter(function (t) {
    return !(t.taskId in SKIP) && t.status !== 2 &&
      !(typeof t.requireTimes === "number" && t.requireTimes > 0 && (t.completedTimes || 0) >= t.requireTimes);
  });
  for (var i = 0; i < todo.length; i++) {
    var t = todo[i], done = false;
    try {
      var r = await wed("finishTask", { taskId: t.taskId });
      lines.push("[周三任务] " + (t.title || t.taskId) + " 代做成功" + ((r.data || {}).addDrawTimes ? " +" + r.data.addDrawTimes + "次" : ""));
      done = true;
    } catch (e) { cmccLog("[周三任务] " + t.taskId + " 直接上报未过, 走 jt 握手"); }
    if (!done) {
      try {
        var jr = await cmccCall(st, session, "POST", "/hlwyxhdhub/api/wedrecharge/getJtToken", { taskId: t.taskId });
        var jt = jr.data;
        if (typeof jt === "string" && jt && await cmccOpenHandshake(st, jt, 5, t.jumpUrl || "")) {
          var cur = (await wed("taskList")).filter(function (x) { return x.taskId === t.taskId; })[0] || {};
          if (cur.status !== 2) { await cmccSleep(1000); cur = (await wed("taskList")).filter(function (x) { return x.taskId === t.taskId; })[0] || {}; }
          if (cur.status === 2) { lines.push("[周三任务] " + (t.title || t.taskId) + " 代做成功（+1次）"); done = true; }
        }
      } catch (e) {}
    }
    if (!done) {
      try { var r2 = await wed("finishTask", { taskId: t.taskId }); lines.push("[周三任务] " + (t.title || t.taskId) + " 代做成功"); done = true; }
      catch (e) { lines.push("[周三任务] " + (t.title || t.taskId) + " 上报失败: " + cmccError(e)); }
    }
    await cmccSleep(800);
  }
  // 抽光次数 (当前拼图集齐则暂存)
  var drawn = 0;
  for (var n = 0; n < 30; n++) {
    state = await wed("queryPictureActInfo");
    if (Number(state.drawTimes || 0) <= 0) break;
    var active = Number(state.activeIndex || 1);
    var pieces = (state.pictureList || {})[String(active)] || {};
    var keys = Object.keys(pieces);
    if (keys.length && keys.every(function (k) { return Number(pieces[k]) >= 1; })) {
      lines.push("[周三抽奖] 拼图" + active + "已集齐，剩 " + state.drawTimes + " 次暂存"); break;
    }
    var dr = await cmccCall(st, session, "POST", "/hlwyxhdhub/api/wedrecharge/drawPicture", { round: "dp" + active });
    if (String(dr.code) !== "0") { lines.push("[周三抽奖] 停止: " + dr.code + " " + (dr.msg || "")); break; }
    drawn++; await cmccSleep(1200);
  }
  if (drawn) lines.push("[周三抽奖] 本次共抽 " + drawn + " 次");
  var final = await wed("queryPictureActInfo");
  lines.push("[周三充值日] 终态剩余 " + final.drawTimes + " 次，" + puzzleText(final));
  var RECEIVE = { 1: "r6", 2: "r5", 3: "r4" }, LABELS = { r6: "95折话费券", r5: "9折话费券", r4: "8折话费券" };
  var pics = final.pictureList || {};
  for (var idx in pics) {
    var pk = Object.keys(pics[idx] || {});
    if (!pk.length || !pk.every(function (k) { return Number(pics[idx][k]) >= 1; })) continue;
    var rnd = RECEIVE[Number(idx)]; if (!rnd) continue;
    var rr = await cmccCall(st, session, "POST", "/hlwyxhdhub/api/wedrecharge/receiveNew", { round: rnd });
    if (String(rr.code) === "0") lines.push("[周三领取] " + LABELS[rnd] + " 领取成功");
    else if (/已领取/.test(rr.msg || "")) lines.push("[周三领取] " + LABELS[rnd] + " 已领取过");
    else lines.push("[周三领取] " + LABELS[rnd] + " 失败: " + (rr.msg || rr.code));
    await cmccSleep(1000);
  }
  // 周三秒杀场次信息 (仅检查, 不等待开抢)
  try {
    var info = await wed("queryDrawPrizeInfo");
    var recRes = await cmccCall(st, session, "GET", "/hlwyxhdhub/api/wedrecharge/_pub/rec_login");
    var rec = recRes.data || {};
    var hours = rec.seckillTime && rec.seckillTime.length ? rec.seckillTime : [8];
    var prizes = (rec.Seckillnfos || []).map(function (p) { return p.name + (p.subTitle ? "（" + p.subTitle + "）" : ""); }).join("；");
    lines.push("[周三秒杀] 场次 " + hours.map(function (h) { return h + ":00"; }).join("/") +
      "，rdStatus=" + info.rdStatus + (prizes ? "，奖品 " + prizes : ""));
  } catch (e) { lines.push("[周三秒杀] 场次查询失败: " + cmccError(e)); }
}

// ---------- 拓展活动: 周六游戏中心/追剧/玩游戏抽话费 (cmcc_extra.run_games) ----------
async function cmccDiyTasks(st, session, component, lines, name) {
  var r = await cmccCall(st, session, "GET", "/qwhdhub/diyTask/list/" + component);
  var tasks = Array.isArray(r.data) ? r.data : [];
  if (!tasks.length && r.code !== "SUCCESS") { lines.push(name + " 代币任务清单失败: " + r.code); return; }
  var todo = tasks.filter(function (t) { return t.taskStage === "UNDO"; });
  var done = 0;
  for (var i = 0; i < todo.length; i++) {
    if (!todo[i].taskId) continue;
    await cmccCall(st, session, "POST", "/qwhdhub/diyTask/finish/" + todo[i].taskId, {});
    var chk = await cmccCall(st, session, "GET", "/qwhdhub/diyTask/list/" + component);
    var cur = (chk.data || []).filter(function (x) { return x.taskId === todo[i].taskId; })[0];
    if (!cur || cur.taskStage === "DONE") done++;
    await cmccSleep(1500);
  }
  lines.push(name + " 代币任务待办 " + todo.length + "，完成 " + done);
}
async function cmccLottery(st, session, cfg, lines, name) {
  var rem = await cmccCall(st, session, "POST", "/qwhdhub/diyLottery/period/remain/" + cfg.component, {});
  if (rem.code !== "SUCCESS") { lines.push(name + " 抽奖余额查询失败: " + rem.code); return; }
  var d = rem.data || {}, wallet = Number(d[cfg.walletKey] || 0);
  var n = Math.floor(wallet / cfg.cost);
  if (cfg.countKey) n = Math.min(n, Number(d[cfg.countKey] || 0));
  var head = name + " 抽奖[" + cfg.label + "] 余额 " + wallet + " 可抽 " + n + " 次";
  if (n <= 0) { lines.push(head); return; }
  var now = cmccBjDate();
  if ((cfg.weekday && cmccWeekday() !== cfg.weekday) || (cfg.startHour && now.getUTCHours() < cfg.startHour)) {
    lines.push(head + "；未到窗口（周" + cfg.weekday + (cfg.startHour ? " " + cfg.startHour + ":00起" : "") + "），不消耗"); return;
  }
  var results = [];
  for (var i = 0; i < n; i++) {
    var r = await cmccCall(st, session, "GET", "/qwhdhub/diyLottery/lotterySafely/" + cfg.component);
    var won = r.code === "SUCCESS" && Array.isArray(r.data) ? r.data[0] : null;
    if (won) results.push(String(won.prizeName || "?"));
    else if (r.code === "SUCCESS" || r.code === "NOT_WON") { results.push("未中奖"); if (cfg.stopOnMiss) break; }
    else { results.push("失败(" + r.code + ")"); break; }
    await cmccSleep(1800);
  }
  lines.push(head + "，已抽 " + results.length + " 次: " + results.join(" / "));
}
async function cmccVideoDay(st, session, lines) {
  var r = await cmccCall(st, session, "GET", "/qwhdhub/api/diyVideoDayRedesign/task/queryDiyVideoTask");
  if (r.code !== "SUCCESS") { lines.push("追剧 视频任务清单失败: " + r.code); return; }
  function pick(data) {
    var todo = (data.undoTodayTaskList || []).filter(function (t) {
      return t.taskStage === "UNDO" && Number(t.todayRemain || 0) > 0 && Number(t.earnOpportunity || 0) > 0; });
    var video = todo.filter(function (t) { return /视频/.test((t.name || "") + (t.description || "")) || /cmlive/.test(String(t.url || "")); });
    return video.length ? video : (todo.length === 1 ? todo : []);
  }
  if (!pick(r.data || {}).length) { lines.push("追剧 视频任务今日已完成（或已到上限）"); return; }
  var ydrzRes = await cmccCall(st, session, "GET", "/qwhdhub/user/getYDRZToken?targetSourceId=017027");
  var ydrz = ydrzRes.data || "";
  if (!ydrz) { lines.push("追剧 视频站取票失败"); return; }
  var VREF = "https://v.cmcc-cs.cn/cmlive/live/feed?id=102518&cmliveChannelId=203&belongChannelId=203&secondChannel=spr&openSelfResearch=1&tagId=157&jtCode=1";
  function vHeaders(jwt) {
    var h = { "Accept": "application/json, text/plain, */*", "Origin": "https://v.cmcc-cs.cn",
      "Referer": VREF, "x-requested-with": "XMLHttpRequest", "User-Agent": st.h5Ua || CMCC_H5_UA,
      "Content-Type": "application/json;charset=UTF-8" };
    if (jwt) h["Authorization"] = jwt;
    return h;
  }
  var loginRes = await $task.fetch({ url: "https://v.cmcc-cs.cn/cmlive/api/user/auth/cmpassLoginByCmToken",
    method: "POST", headers: vHeaders(""), body: JSON.stringify({ cmpassToken: ydrz }) });
  var loginJson = null; try { loginJson = JSON.parse(loginRes.body || ""); } catch (e) {}
  var jwt = loginJson && loginJson.object && loginJson.object.data && loginJson.object.data.token;
  if (!loginJson || String(loginJson.rtnCode) !== "0" || !jwt) { lines.push("追剧 视频站登录失败"); return; }
  async function vGet(path, params) {
    var qs = Object.keys(params).map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
    var res = await $task.fetch({ url: "https://v.cmcc-cs.cn/cmlive/api" + path + "?" + qs, method: "GET", headers: vHeaders(jwt) });
    try { return JSON.parse(res.body || "{}"); } catch (e) { return { rtnCode: "HTTP_" + res.statusCode }; }
  }
  var results = [];
  for (var round = 0; round < 5; round++) {
    var q = await cmccCall(st, session, "GET", "/qwhdhub/api/diyVideoDayRedesign/task/queryDiyVideoTask");
    if (q.code !== "SUCCESS") break;
    var tasks = pick(q.data || {}); if (!tasks.length) break;
    var task = tasks[0], name = task.name || "看精彩视频";
    var jt = String(task.param || "");
    if (jt.indexOf("QWHD_") !== 0 && task.taskId) jt = "QWHD_" + task.taskId;
    if (!jt) { results.push("✗ " + name + " 缺少 jtToken"); break; }
    var info = await vGet("/advert/lottery/getFiveMinuteTaskInfo", { token: jt });
    var obj = info.object || {}, d = obj.data || {};
    if (String(info.rtnCode) !== "0" || obj.code !== "SUCCESS" || !d.status) { results.push("✗ " + name + " 领取失败"); break; }
    if (String(d.status) === "0") { results.push("✓ " + name + " 已完成"); break; }
    if (String(d.status) !== "1" || !d.cToken) { results.push("✗ " + name + " 状态异常"); break; }
    var fin = await vGet("/advert/lottery/fiveMinuteTaskFinish", { token: d.cToken });
    var fobj = fin.object || {};
    if (String(fin.rtnCode) !== "0" || !fobj.data) { results.push("✗ " + name + " 上报失败"); break; }
    results.push("✓ " + name + " 完成");
    await cmccSleep(1000);
  }
  lines.push("追剧 视频任务: " + (results.join("；") || "今日已完成"));
}
async function cmccGames(st, lines) {
  var ACTS = [
    { name: "周六游戏中心", entry: CMCC_BASE + "/qwhdhub/diy-client/1126086939?A_C_CODE=pXMkQhEmZ7&channelId=P00000119581",
      sign: ["POST", "/qwhdhub/api/diySaturdayGame/clockIn", "POST", "/qwhdhub/api/diySaturdayGame/getClockInStatus"],
      signed: function (d) { return !!d.signed || /已签到/.test(d.message || ""); },
      component: "50HQAg0-9YaSW4St7MDT",
      lottery: { component: "50HQAg0-9YaSW4St7MDT", walletKey: "remainGameVal", cost: 10, countKey: "remain", weekday: 6, startHour: 12, label: "游戏币", stopOnMiss: true } },
    { name: "追剧领福利", entry: CMCC_BASE + "/qwhdhub/diy-client/1126082530?A_C_CODE=10hep1ZhkL&channelId=P00000119581",
      sign: ["GET", "/qwhdhub/api/diyVideoDayRedesign/sign/doSign", "GET", "/qwhdhub/api/diyVideoDayRedesign/sign/querySignStatus"],
      signed: function (d) { return String(d.todaySignFlag) === "1"; },
      component: "4EC96l0-9btuobajC9Yu", videoDay: true,
      lottery: { component: "4EC96l0-9btuobajC9Yu", walletKey: "remain", cost: 1, countKey: null, weekday: 7, label: "次数", stopOnMiss: false } },
    { name: "玩游戏抽话费", entry: CMCC_BASE + "/qwhdhub/diy-client/1126090514?A_C_CODE=aEvxYYAV3C&channelId=P00000119581",
      sign: null, component: "7M6vIq0-TFMj5T-ZGjks" }
  ];
  for (var i = 0; i < ACTS.length; i++) {
    var act = ACTS[i];
    try {
      var session = await cmccEstablish(st, act.entry);
      if (act.sign) {
        var stRes = await cmccCall(st, session, act.sign[2], act.sign[3], {});
        if (act.signed(stRes.data || {})) lines.push(act.name + ": 今日已打卡");
        else {
          var r = await cmccCall(st, session, act.sign[0], act.sign[1], {});
          lines.push(act.name + ": 打卡" + ((r.code === "SUCCESS" || /已签/.test(r.msg || "")) ? "成功" : "失败 " + (r.msg || r.code)));
        }
      }
      await cmccDiyTasks(st, session, act.component, lines, act.name);
      if (act.videoDay) await cmccVideoDay(st, session, lines);
      if (act.lottery) await cmccLottery(st, session, act.lottery, lines, act.name);
    } catch (e) { lines.push(act.name + " 失败: " + cmccError(e)); }
    await cmccSleep(2000);
  }
}

// ---------- 假期秒杀资格/场次检查 (cmcc_seckill.py, 进行中场次立即尝试) ----------
async function cmccSeckillCheck(st, session, lines) {
  var sys = await cmccMark(st, session, "markSeckill/sysTime", {});
  var srvMs = sys.data && sys.data.sysTime ? Number(sys.data.sysTime) : Date.now();
  var cfg = await cmccMark(st, session, "markSeckill/secConfig", {});
  var zones = cfg.data && cfg.data.secKillData && cfg.data.secKillData.secKillZones;
  if (!Array.isArray(zones) || !zones.length) { lines.push("[秒杀] 无场次（活动未配置/已结束）"); return; }
  var todayRes = await cmccMark(st, session, "markSeckill/todayMarkStatus", {});
  var eligible = !!(todayRes.data && todayRes.data.markStatus === "marked");
  var zone = null, active = false;
  for (var i = 0; i < zones.length; i++)
    if (Number(zones[i].startTime) <= srvMs && srvMs <= Number(zones[i].endTime)) { zone = zones[i]; active = true; break; }
  if (!zone) {
    var upcoming = zones.filter(function (z) { return Number(z.startTime) > srvMs; })
      .sort(function (a, b) { return Number(a.startTime) - Number(b.startTime); });
    zone = upcoming[0] || null;
  }
  if (!zone) { lines.push("[秒杀] 场次已全部结束，资格 " + (eligible ? "已具备" : "未具备")); return; }
  var prize = zone.prize || {};
  var start = new Date(Number(zone.startTime) + 8 * 3600 * 1000);
  var when = (start.getUTCMonth() + 1) + "-" + start.getUTCDate() + " " +
    cmccPad(start.getUTCHours()) + ":" + cmccPad(start.getUTCMinutes());
  lines.push("[秒杀] " + (active ? "进行中" : "下一场 " + when) + " " + (prize.name || "") +
    " 库存 " + (prize.leaveStock == null ? "未知" : prize.leaveStock) + "，资格 " + (eligible ? "已具备（已签到）" : "未具备"));
  if (String(prize.status) === "1") { lines.push("[秒杀] 本场已抢到，无需重复"); return; }
  if (!active || !eligible || Number(prize.leaveStock || 0) === 0) return;
  var STOP = { PRIZE_NO_STOCK: "券已抢完", ZONE_TODAY_COMPLETE: "今日已中过", PRIZE_LIMIT_DAY: "当日次数用完",
    PRIZE_LIMIT_MONTH: "当月次数用完", PRIZE_RESTRIC_LIMIT: "活动次数达上限", WORK_ORDER_RESTRIC_LIMIT: "风控限流" };
  for (var a = 1; a <= 6; a++) {
    var r = await cmccMark(st, session, "markSeckill/redeem", { secId: String(zone.id), prizeId: String(prize.id) });
    if (r.code === "SUCCESS") { lines.push("[秒杀] 抢中 " + (prize.name || "") + "，去 App「我的奖品」核销"); return; }
    if (STOP[r.status]) { lines.push("[秒杀] " + STOP[r.status]); return; }
    await cmccSleep(r.status === "NOT_TIME_IN" ? 100 : 350);
  }
  lines.push("[秒杀] 6 发未中");
}

// ---------- 评价有礼 (cmcc_rate.py, 自动满分 + 兑 2元话费券) ----------
async function cmccRate(st, lines) {
  var ENTRY = CMCC_BASE + "/qwhdhub/assess/1024071116?A_C_CODE=mbQ0p2z44K&channelId=P00000054182&yx=1182211444";
  var session = await cmccEstablish(st, ENTRY);
  var stRes = await cmccCall(st, session, "GET", "/qwhdhub/assess/markStatus");
  var d = stRes.data || {};
  if (d.chance) {
    var r = await cmccCall(st, session, "GET", "/qwhdhub/assess/assess?score=10&time=" + Date.now());
    lines.push("[评价] " + (r.code === "SUCCESS" ? "满分评价成功，+10 评价币" : "评价失败: " + r.code + " " + (r.msg || "")));
  } else lines.push("[评价] 本周已评过（上次 " + (d.score == null ? "?" : d.score) + " 分）");
  var acc = (await cmccCall(st, session, "POST", "/qwhdhub/account/query", {})).data || {};
  lines.push("[评价] 评价币余额 " + (acc.balance == null ? "?" : acc.balance));
  var info = (await cmccCall(st, session, "GET", "/qwhdhub/activity/info")).data || {};
  var pz = (await cmccCall(st, session, "GET", "/qwhdhub/assess/prizeStatus")).data || {};
  var statusMap = pz.prizeStatusHashMap || {};
  var meta = (info.prizes || []).filter(function (p) { return String(p.name || "").trim() === "2元话费券" && statusMap[String(p.id)]; })[0] ||
             (info.prizes || []).filter(function (p) { return /话费/.test(p.name || "") && statusMap[String(p.id)]; })[0];
  lines.push("[评价] 月剩余兑换 " + (pz.remain == null ? "?" : pz.remain) + " 次");
  if (meta && typeof acc.balance === "number" && Number(meta.exchangePrice || 0) > 0 && acc.balance >= Number(meta.exchangePrice)) {
    var ex = await cmccCall(st, session, "GET", "/qwhdhub/assess/redeem?prizeId=" + encodeURIComponent(meta.id) + "&time=" + Date.now());
    lines.push("[评价] 兑换 " + meta.name + (ex.code === "SUCCESS" ? " 成功，48 小时内到账" : " 失败: " + ex.code + " " + (ex.msg || "")));
  } else if (meta) lines.push("[评价] 余额不足兑 " + meta.name + "（需 " + meta.exchangePrice + " 币），先攒币");
}

// ---------- 主流程 ----------
async function cmccFullTask() {
  var st = cmccLoad();
  cmccEnsureBase(st);
  if (!st.jwt && !st.appToken && !st.tpl) {
    cmccNotify("尚未获取 CK", "请打开中国移动 App → 我的 → 签到有礼，进入签到页一次后自动获取");
    return;
  }
  var lines = [];
  var session = null;
  async function section(name, fn) {
    try { await fn(); } catch (e) { lines.push("[" + name + "] 失败: " + cmccError(e)); cmccLog(name + " 失败: " + cmccError(e)); }
  }
  await section("签到", async function () { session = await cmccDoSign(st, lines); });
  if (!session) { try { session = await cmccEstablish(st); } catch (e) {} }
  if (session) {
    await section("AI豆任务", function () { return cmccMarkTasks(st, session, lines); });
    await section("AI豆兑换", function () { return cmccGold(st, session, lines); });
    await section("秒杀", function () { return cmccSeckillCheck(st, session, lines); });
  }
  await section("AI豆苗", function () { return cmccSeed(st, lines); });
  await section("周三充值日", function () { return cmccWed(st, lines); });
  await section("拓展活动", function () { return cmccGames(st, lines); });
  await section("评价有礼", function () { return cmccRate(st, lines); });
  st.lastFullRun = new Date().toISOString();
  st.lastFullResult = lines.join("；").slice(0, 2000);
  cmccSave(st);
  lines.forEach(function (l) { cmccLog(l); });
  var body = lines.join("\n");
  if (body.length > 1800) body = body.slice(0, 1800) + "\n…（过长已截断，完整见脚本日志）";
  cmccNotify(lines[0] || "完成", lines.slice(1).join("\n").slice(0, 1800));
}

function cmccRewrite() {
  if (typeof $response !== "undefined" && $response) { cmccOnResponse(); return; }
  if (typeof $request !== "undefined" && $request) {
    var url = $request.url || "";
    if (/\/qwhdsso\/appTokenLogin/i.test(url) || /\/biz-orange\/LN\/.+\/autoLogin/i.test(url)) cmccOnRequestBody();
    else if (/\/qwhdhub\/api\/mark\//.test(url)) cmccOnRequestHeader();
  }
}

if (typeof $request === "undefined" && typeof $response === "undefined") {
  cmccFullTask().catch(function (err) {
    var msg = cmccError(err);
    cmccLog("任务失败：" + msg);
    cmccNotify("全功能签到失败", msg.slice(0, 300) + "\n请打开中国移动 App → 我的 → 签到有礼 进入签到页一次");
  }).then(function () { $done(); }, function () { $done(); });
} else {
  try { cmccRewrite(); } catch (e) { cmccLog("CK 捕获失败：" + cmccError(e)); }
  $done({});
}
