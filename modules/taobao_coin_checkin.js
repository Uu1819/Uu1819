// 淘宝淘金币签到(修复版, Surge/Loon 共用)
// 根因: Xiang-0925 版只存 URL+请求头, 每天原样重放。mtop 请求 URL 里带
//       t(毫秒时间戳)和 sign(签名, 覆盖 t+data), 隔天重放 t 已过期、
//       sign 随之失效, 服务端返回 FAIL_SYS_ILLEGAL_ACCESS 之类拒绝,
//       但原版通知只报「完成 200」+回包前 120 字, 看起来像成功其实没签上。
// 本版: 抓整包(method/url/headers/body); cron 时刷新 t, 若 Cookie 里有
//       _m_h5_tk 且 URL 带 appKey/data, 按 mtop H5 口径重算
//       sign=md5(token&t&appKey&data) 再发; token 过期且回包下发新
//       _m_h5_tk 时更新 Cookie 重试一次; 仍失败则原样重放兜底一次。
//       结果只认服务端 ret: SUCCESS 才报签到成功, 其余如实报 ret 原文。
// 边界: 若 App 请求另带 x-sign/mini-wua 等设备签名(原生 App 常见),
//       那些签名无法在脚本里复现, 重算 sign 也可能被拒 —— 通知会如实
//       报服务端 ret, 那种情况只能手动签一次重新抓取, 本模块不假报成功。
var KEY = "taobao_coin_sign_req_v2";
var SEEN_KEY = "taobao_coin_coingame_seen_v1";

function notify(sub, body) { $notification.post("淘宝淘金币签到", sub || "", body || ""); }
function cleanHeaders(src) {
  var h = {};
  Object.keys(src || {}).forEach(function (k) {
    var lk = k.toLowerCase();
    if (k[0] !== ":" && lk !== "content-length" && lk !== "host") h[k] = src[k];
  });
  return h;
}
function headerGet(h, name) {
  var ln = name.toLowerCase(), found = null;
  Object.keys(h || {}).forEach(function (k) { if (k.toLowerCase() === ln) found = k; });
  return found ? h[found] : null;
}
function headerSet(h, name, val) {
  var ln = name.toLowerCase(), found = null;
  Object.keys(h || {}).forEach(function (k) { if (k.toLowerCase() === ln) found = k; });
  h[found || name] = val;
}

// ---- MD5 (pure JS, UTF-8) ----
function md5(input) {
  function rl(n, c) { return (n << c) | (n >>> (32 - c)); }
  function add(x, y) {
    var l = (x & 0xffff) + (y & 0xffff);
    var m = (x >> 16) + (y >> 16) + (l >> 16);
    return (m << 16) | (l & 0xffff);
  }
  var K = [], S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
                   5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
                   4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
                   6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  var str = unescape(encodeURIComponent(String(input)));
  var bytes = [];
  for (i = 0; i < str.length; i++) bytes.push(str.charCodeAt(i) & 255);
  var bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (i = 0; i < 8; i++) bytes.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 255);
  var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (var off = 0; off < bytes.length; off += 64) {
    var M = [];
    for (i = 0; i < 16; i++)
      M[i] = bytes[off + i * 4] | (bytes[off + i * 4 + 1] << 8) |
             (bytes[off + i * 4 + 2] << 16) | (bytes[off + i * 4 + 3] << 24);
    var A = a0, B = b0, C = c0, D = d0;
    for (i = 0; i < 64; i++) {
      var F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      var tmp = D; D = C; C = B;
      B = add(B, rl(add(add(A, F), add(K[i], M[g])), S[i]));
      A = tmp;
    }
    a0 = add(a0, A); b0 = add(b0, B); c0 = add(c0, C); d0 = add(d0, D);
  }
  function hex(n) {
    var s = "";
    for (var j = 0; j < 4; j++) {
      var b = (n >> (8 * j)) & 255;
      s += (b < 16 ? "0" : "") + b.toString(16);
    }
    return s;
  }
  return hex(a0) + hex(b0) + hex(c0) + hex(d0);
}

// ---- URL query helpers (keep raw encoding of untouched params) ----
function parseQuery(url) {
  var q = url.split("?")[1] || "";
  var pairs = [];
  q.split("&").forEach(function (p) {
    if (!p) return;
    var idx = p.indexOf("=");
    if (idx < 0) pairs.push([p, ""]);
    else pairs.push([p.slice(0, idx), p.slice(idx + 1)]);
  });
  return pairs;
}
function queryGet(pairs, name) {
  for (var i = 0; i < pairs.length; i++)
    if (pairs[i][0] === name) {
      try { return decodeURIComponent(pairs[i][1].replace(/\+/g, " ")); }
      catch (e) { return pairs[i][1]; }
    }
  return null;
}
function buildUrl(url, pairs) {
  var base = url.split("?")[0];
  return base + "?" + pairs.map(function (p) { return p[0] + "=" + p[1]; }).join("&");
}
function cookieToken(headers) {
  var cookie = headerGet(headers, "cookie") || "";
  var m = cookie.match(/(?:^|;\s*)_m_h5_tk=([^;]+)/);
  if (!m) return null;
  var v = decodeURIComponent(m[1]);
  return v.split("_")[0] || null;
}
function updateCookie(headers, setCookie) {
  // setCookie: string or array; merge _m_h5_tk / _m_h5_tk_enc into Cookie header
  var list = Array.isArray(setCookie) ? setCookie : [setCookie];
  var cookie = headerGet(headers, "cookie") || "";
  var changed = false;
  list.forEach(function (sc) {
    var m = String(sc).match(/^(_m_h5_tk(?:_enc)?)=([^;]+)/);
    if (!m) return;
    var re = new RegExp("(^|;\\s*)" + m[1] + "=[^;]*");
    if (re.test(cookie)) cookie = cookie.replace(re, "$1" + m[1] + "=" + m[2]);
    else cookie = (cookie ? cookie + "; " : "") + m[1] + "=" + m[2];
    changed = true;
  });
  if (changed) headerSet(headers, "cookie", cookie);
  return changed;
}

function bodyToString(body) {
  if (!body) return null;
  if (typeof body === "string") return body || null;
  if (typeof body.length === "number") {
    var s = "";
    for (var i = 0; i < body.length; i++) s += String.fromCharCode(body[i] & 255);
    return s || null;
  }
  return null;
}

if (typeof $request !== "undefined" && $request && $request.url) {
  if ($request.url.indexOf("mtop.coingame.collect.reward") < 0) {
    // Widened capture: any other coingame request only proves the MITM/capture
    // path works; never store it as the sign template. Notify once.
    if (!$persistentStore.read(SEEN_KEY)) {
      $persistentStore.write("1", SEEN_KEY);
      var apiMatch = $request.url.match(/mtop\.coingame\.([a-zA-Z0-9_.]+)/);
      notify("已看到淘金币请求",
        "抓取通道正常（" + (apiMatch ? "mtop.coingame." + apiMatch[1] : "coingame") +
        "），但这不是签到提交；请在淘金币页手动点一次签到，弹「CK 已获取」才算存好");
    }
    $done({});
  } else {
  var rec = {
    method: ($request.method || "GET").toUpperCase(),
    url: $request.url,
    headers: cleanHeaders($request.headers),
    body: bodyToString($request.body),
    savedAt: Date.now()
  };
  var oldRaw = $persistentStore.read(KEY);
  var changed = true;
  if (oldRaw) {
    try {
      var old = JSON.parse(oldRaw);
      changed = old.url !== rec.url ||
        (headerGet(old.headers, "cookie") || "") !== (headerGet(rec.headers, "cookie") || "");
    } catch (e) { changed = true; }
  }
  $persistentStore.write(JSON.stringify(rec), KEY);
  if (changed) {
    var hasTk = !!cookieToken(rec.headers);
    notify("CK 已获取",
      "签到请求整包已保存，每天 08:40 自动签到" +
      (hasTk ? "（含 _m_h5_tk，可重算签名）" : "（未见 _m_h5_tk，签名可能无法重算）"));
  }
  $done({});
  }
} else {
  var raw = $persistentStore.read(KEY);
  if (!raw) {
    notify("还没存请求", "先在淘宝 App 淘金币页手动签一次抓请求");
    $done();
  } else {
    var saved = JSON.parse(raw);
    run(saved);
  }
}

function buildAttempt(saved, mode) {
  // mode: "resign" (refresh t + recompute sign) | "original"
  var headers = {};
  Object.keys(saved.headers || {}).forEach(function (k) { headers[k] = saved.headers[k]; });
  var url = saved.url, body = saved.body || null;
  if (mode === "resign") {
    var pairs = parseQuery(url);
    var appKey = queryGet(pairs, "appKey") || queryGet(pairs, "appkey");
    var data = queryGet(pairs, "data");
    // POST form body may carry data instead of query
    if (data === null && body && /(^|&)data=/.test(body)) {
      data = queryGet(parseQuery("?" + body), "data");
    }
    var token = cookieToken(headers);
    var t = String(Date.now());
    var canSign = !!(token && appKey && data !== null);
    pairs = pairs.map(function (p) {
      if (p[0] === "t") return ["t", t];
      if (p[0] === "sign" && canSign)
        return ["sign", md5(token + "&" + t + "&" + appKey + "&" + data)];
      return p;
    });
    url = buildUrl(url, pairs);
    if (body && /(^|&)t=/.test(body)) {
      var bp = parseQuery("?" + body).map(function (p) {
        if (p[0] === "t") return ["t", t];
        if (p[0] === "sign" && canSign)
          return ["sign", md5(token + "&" + t + "&" + appKey + "&" + data)];
        return p;
      });
      body = bp.map(function (p) { return p[0] + "=" + p[1]; }).join("&");
    }
    if (headerGet(headers, "x-t") !== null)
      headerSet(headers, "x-t", String(Math.floor(Date.now() / 1000)));
    return { url: url, headers: headers, body: body, canSign: canSign };
  }
  return { url: url, headers: headers, body: body, canSign: false };
}

function send(saved, attempt, cb) {
  var opt = { url: attempt.url, headers: attempt.headers, timeout: 20000 };
  if (attempt.body) opt.body = attempt.body;
  var fn = (saved.method === "POST") ? $httpClient.post : $httpClient.get;
  fn.call($httpClient, opt, function (err, resp, data) {
    cb(err, resp, data);
  });
}

function parseRet(data) {
  try {
    var j = JSON.parse(data);
    var ret = (j.ret && j.ret[0]) || "";
    return { json: j, ret: String(ret) };
  } catch (e) {
    return { json: null, ret: "" };
  }
}
function rewardText(j) {
  if (!j || !j.data) return "";
  var d = j.data, bits = [];
  ["amount", "coinAmount", "coins", "rewardAmount", "sendAmount", "totalCoin", "balance"]
    .forEach(function (k) {
      if (d[k] !== undefined && d[k] !== null && d[k] !== "") bits.push(k + "=" + d[k]);
    });
  if (d.msg) bits.push(String(d.msg));
  if (d.message) bits.push(String(d.message));
  return bits.join("，");
}

function run(saved) {
  var attempts = ["resign", "original"];
  var idx = 0, lastInfo = "", tokenRetried = false;
  function next() {
    if (idx >= attempts.length) {
      notify("未签上", lastInfo +
        "。mtop 签名/设备签名可能已过期，请在淘宝 App 手动签一次重新抓取");
      $done();
      return;
    }
    var mode = attempts[idx++];
    var attempt = buildAttempt(saved, mode);
    send(saved, attempt, function (err, resp, data) {
      if (err) { lastInfo = "请求失败: " + String(err); next(); return; }
      var parsed = parseRet(data);
      var ret = parsed.ret;
      var status = resp ? resp.status : "?";
      // token expired: server often sets a fresh _m_h5_tk; merge and retry resign once
      var sc = resp && resp.headers &&
        (resp.headers["Set-Cookie"] || resp.headers["set-cookie"]);
      if (mode === "resign" && !tokenRetried && sc && /TOKEN/i.test(ret) &&
          updateCookie(saved.headers, sc)) {
        $persistentStore.write(JSON.stringify(saved), KEY);
        tokenRetried = true; idx = 0; // retry from resign with fresh token, then original
        lastInfo = "token 已刷新重试";
        next();
        return;
      }
      if (/^SUCCESS/.test(ret)) {
        var extra = rewardText(parsed.json);
        notify("签到成功",
          (mode === "resign" ? "重算签名" : "原样重放") + " · " + ret +
          (extra ? " · " + extra : ""));
        $done();
        return;
      }
      lastInfo = (lastInfo && lastInfo.indexOf("被拒") >= 0 ? lastInfo + "；" : "") + (mode === "resign"
          ? (attempt.canSign ? "重算签名被拒" : "无 _m_h5_tk/appKey/data 无法重算签名")
          : "原样重放被拒") +
        " HTTP " + status + (ret ? " · " + ret : " · " + String(data || "").slice(0, 120));
      next();
    });
  }
  next();
}
