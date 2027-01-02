// 同程旅行签到(修复版)
// 根因: Xiang-0925 版重放的是 signIndex —— 那只是领福利页的查询接口,
//       重放多少次都不会签到(HTTP 200 回包只是页面数据)。
//       真正的签到提交是 POST /welfarecenter/index/sign {type:1, day:"yyyy-MM-dd"},
//       鉴权靠请求头 phone/apptoken/device(chavyleung/tongcheng-trip 实测口径)。
// 本脚本: 抓 signIndex 请求头 -> cron 先查 todaySign -> 未签则提交 sign ->
//         再查一次验证, 通知如实报已签/未签+服务端 code/message。
// 兜底: 若在 App 里手动点过签到, 会抓到真实 sign 提交请求整包保存;
//       明文提交失败时重放该整包再验证(加密 body 含时间戳可能过期, 结果如实报)。
var KEY_HDR = "tongcheng_sign_headers_v1";
var KEY_SUBMIT = "tongcheng_sign_submit_v1";
var BASE = "https://app.17u.cn/welfarecenter";

function notify(sub, body) { $notification.post("同程签到", sub || "", body || ""); }
function today() {
  var d = new Date();
  var m = d.getMonth() + 1, day = d.getDate();
  return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
}
var DROP_HEADERS = {
  "content-length": 1, "host": 1, "content-type": 1,
  // 同程每请求现算的加密/签名头: signIndex 抓到的值提交 sign 时对不上,
  // 会导致 code=5000; zpiz/tclx 口径必须丢弃, 只留 apptoken/sec-token/device/cookie 等
  "aenc": 1, "denc": 1, "dp": 1, "reqdata": 1, "secsign": 1, "apmat": 1,
  "traceparent": 1, "accept-encoding": 1, "connection": 1
};
function cleanHeaders(src) {
  var h = {};
  Object.keys(src || {}).forEach(function (k) {
    var lk = k.toLowerCase();
    if (k[0] !== ":" && !DROP_HEADERS[lk]) h[k] = src[k];
  });
  return h;
}
var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function bytesToB64(bytes) {
  var out = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : "=";
    out += i + 2 < bytes.length ? B64[c & 63] : "=";
  }
  return out;
}
function b64ToBytes(s) {
  var clean = String(s || "").replace(/[^A-Za-z0-9+/]/g, "");
  var out = [];
  for (var i = 0; i < clean.length; i += 4) {
    var a = B64.indexOf(clean[i]), b = B64.indexOf(clean[i + 1] || "A");
    var c = i + 2 < clean.length ? B64.indexOf(clean[i + 2]) : -1;
    var d = i + 3 < clean.length ? B64.indexOf(clean[i + 3]) : -1;
    out.push(((a << 2) | (b >> 4)) & 255);
    if (c >= 0) out.push((((b & 15) << 4) | (c >> 2)) & 255);
    if (d >= 0) out.push((((c & 3) << 6) | d) & 255);
  }
  return new Uint8Array(out);
}
function bodyBytes(body) {
  if (!body) return null;
  if (typeof body !== "string" && typeof body.length === "number") return new Uint8Array(body);
  if (typeof body === "string" && body.length) {
    var b = new Uint8Array(body.length);
    for (var i = 0; i < body.length; i++) b[i] = body.charCodeAt(i) & 255;
    return b;
  }
  return null;
}

if (typeof $request !== "undefined" && $request && $request.url) {
  var url = $request.url;
  if (/\/welfarecenter\/index\/signIndex/.test(url)) {
    var h = cleanHeaders($request.headers);
    var old = $persistentStore.read(KEY_HDR);
    var val = JSON.stringify(h);
    if (old !== val) {
      $persistentStore.write(val, KEY_HDR);
      notify("CK 已获取", "请求头已保存，每天 08:35 自动签到");
    }
  } else if (/(welfare|sign)/i.test(url) && ($request.method || "GET").toUpperCase() === "POST") {
    // 放宽抓取: *.17u.cn / *.ly.com 下 welfare/sign 路径的 POST 整包保存
    // (真实签到请求可能不在 app.17u.cn/welfarecenter)。通知只报 host+path+body 长度。
    var bytes = bodyBytes($request.body);
    var hostPath = url.replace(/^https?:\/\//, "").split("?")[0];
    $persistentStore.write(JSON.stringify({
      url: url, method: $request.method || "POST", capturedAt: Date.now(),
      headers: cleanHeaders($request.headers),
      bodyB64: bytes && bytes.length ? bytesToB64(bytes) : ""
    }), KEY_SUBMIT);
    notify("签到请求已保存", hostPath + " body " + (bytes ? bytes.length : 0) + "字节");
  }
  $done({});
} else {
  var rawHdr = $persistentStore.read(KEY_HDR);
  if (!rawHdr) { notify("签到失败", "还没存请求头，先打开同程 App 领福利页一次"); $done(); }
  else {
    var headers = {};
    try { headers = cleanHeaders(JSON.parse(rawHdr) || {}); } catch (e) {}
    var post = function (path, obj, cb) {
      var hh = {};
      Object.keys(headers).forEach(function (k) { hh[k] = headers[k]; });
      hh["content-type"] = "application/json";
      $httpClient.post({ url: BASE + path + "?version=11.3.8", headers: hh, body: JSON.stringify(obj || {}), timeout: 15000 },
        function (err, resp, data) {
          var j = null;
          try { j = JSON.parse(data); } catch (e) {}
          cb(err, resp ? resp.status : 0, j, data);
        });
    };
    var describe = function (j, status) {
      if (j) return "code=" + j.code + (j.message ? " " + j.message : "");
      return "HTTP " + status + " 回包非 JSON(可能接口已改加密)";
    };
    var verify = function (prefix) {
      post("/index/signIndex", {}, function (err, status, j) {
        if (!err && j && j.code === 2200 && j.data) {
          var d = j.data;
          var mileage = d.mileageBalance ? d.mileageBalance.mileage : "?";
          if (d.todaySign) notify("签到成功", prefix + "今日已签，本月 " + (d.cycleSighNum != null ? d.cycleSighNum : "?") + " 天，里程 " + mileage);
          else notify("未签上", prefix + "验证 todaySign=false，进 App 领福利页手动签一次并抓真实签到请求");
        } else {
          notify("签到结果未知", prefix + "验证查询失败: " + (err ? String(err) : describe(j, status)));
        }
        $done();
      });
    };
    var replaySubmit = function (why) {
      var rawSub = $persistentStore.read(KEY_SUBMIT);
      var r = null;
      try { r = JSON.parse(rawSub); } catch (e) {}
      if (!r || !r.url) {
        notify("未签上", why + "；且没抓到真实签到请求，进 App 领福利页手动点一次签到抓取");
        $done();
        return;
      }
      var rbody = r.bodyB64 ? b64ToBytes(r.bodyB64) : new Uint8Array(0);
      var rheaders = cleanHeaders(r.headers || {});
      try {
        var rtxt = "";
        for (var i2 = 0; i2 < rbody.length; i2++) rtxt += String.fromCharCode(rbody[i2]);
        var robj = JSON.parse(rtxt);
        var risky = Object.keys(robj).some(function (k) { return /sign|token|nonce|timestamp|time/i.test(k); });
        if (!risky && ("day" in robj || "date" in robj)) {
          if ("day" in robj) robj.day = today();
          if ("date" in robj) robj.date = today();
          rbody = JSON.stringify(robj);
          rheaders["content-type"] = "application/json";
        }
      } catch (e) {}
      $httpClient.post({
        url: r.url, headers: rheaders, body: rbody,
        timeout: 15000, "binary-mode": true
      }, function (err, resp, data) {
        if (err) { notify("未签上", why + "；兜底重放失败: " + String(err)); $done(); }
        else verify(why + "；已兜底重放真实签到请求(HTTP " + (resp ? resp.status : 0) + ")，");
      });
    };
    post("/index/signIndex", {}, function (err, status, j) {
      if (err) { notify("签到失败", "查询失败: " + String(err)); $done(); return; }
      if (!j || j.code !== 2200) {
        // 明文查询不通: token 失效或接口改加密, 走兜底重放
        replaySubmit("查询 signIndex 失败(" + describe(j, status) + ")，token 可能失效或接口改加密");
        return;
      }
      if (j.data && j.data.todaySign) {
        notify("今日已签到", "本月 " + (j.data.cycleSighNum != null ? j.data.cycleSighNum : "?") + " 天，里程 " +
          (j.data.mileageBalance ? j.data.mileageBalance.mileage : "?"));
        $done();
        return;
      }
      var rawSub0 = $persistentStore.read(KEY_SUBMIT);
      var sub0 = null; try { sub0 = JSON.parse(rawSub0); } catch (e) {}
      // 只优先重放今天抓到的真实请求; 旧的加密 body 多半已过期, 先走明文提交
      if (sub0 && sub0.capturedAt && new Date(sub0.capturedAt).toDateString() === new Date().toDateString()) { replaySubmit("优先重放今日真实签到请求"); return; }
      post("/index/sign", { type: 1, day: today() }, function (err2, status2, j2) {
        if (!err2 && j2 && j2.code === 2200) verify("签到提交成功，");
        else replaySubmit("签到提交失败(" + (err2 ? String(err2) : describe(j2, status2)) + ")");
      });
    });
  }
}
