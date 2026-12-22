// 同程旅行签到：打开领福利页存请求头，每天 8:35 自动签到
var KEY = "tongcheng_sign_headers";
var BASE = "https://app.17u.cn/welfarecenter";

function notify(title, body) { $notification.post("同程签到", title, body); }

if (typeof $request !== "undefined" && $request && $request.url) {
  if ($request.url.indexOf("/welfarecenter/index/sign") >= 0 && $request.url.indexOf("signIndex") < 0) {
    var hh = {}, ss = $request.headers || {};
    Object.keys(ss).forEach(function (k) { if (k[0] !== ":") hh[k] = ss[k]; });
    $persistentStore.write(JSON.stringify(hh), KEY);
    $persistentStore.write($request.body || "", KEY + "_sign_body");
    var keys = "";
    try { keys = Object.keys(JSON.parse($request.body || "{}")).join(","); } catch (e) { keys = "non-JSON:" + String($request.body || "").slice(0, 60); }
    notify("sign请求已保存", keys);
    $done({});
  } else {
  var h = {}, src = $request.headers || {};
  Object.keys(src).forEach(function (k) { if (k[0] !== ":") h[k] = src[k]; });
  $persistentStore.write(JSON.stringify(h), KEY);
  notify("请求已保存", "每天 8:35 自动签到");
  $done({});
  }
} else {
  var raw = $persistentStore.read(KEY);
  if (!raw) { notify("签到失败", "还没存请求，先打开领福利页"); $done(); }
  else {
    var headers = JSON.parse(raw);
    headers["content-type"] = "application/json";
    delete headers["content-length"]; delete headers["Content-Length"];
    // 同程按北京时间算签到日：洛杉矶 8:35 时北京已是次日凌晨，用本地日期会被服务器拒
    var bj = new Date(Date.now() + 8 * 3600 * 1000);
    var day = bj.getUTCFullYear() + "-" + String(bj.getUTCMonth() + 1).padStart(2, "0") + "-" + String(bj.getUTCDate()).padStart(2, "0");
    function post(path, body, cb) {
      $httpClient.post({ url: BASE + path, headers: headers, body: JSON.stringify(body), timeout: 15000, node: "DIRECT" }, function (e, resp, data) {
        var j = null; try { j = JSON.parse(data); } catch (err) {}
        cb(e, resp, j, data);
      });
    }
    post("/index/signIndex", {}, function (e, resp, j, data) {
      if (e || !j || j.code !== 2200) {
        notify("签到失败", e ? String(e) : ("signIndex " + (resp ? resp.status : "") + " " + String(data || "").slice(0, 100)));
        $done(); return;
      }
      if (j.data && j.data.todaySign) { notify("签到成功", "今日已签到"); $done(); return; }
      var signBody = { type: 1, day: day };
      try { var cap = JSON.parse($persistentStore.read(KEY + "_sign_body") || "null"); if (cap && typeof cap === "object") { signBody = cap; if ("day" in signBody) signBody.day = day; if ("date" in signBody) signBody.date = day; } } catch (e) {}
      post("/index/sign", signBody, function (e2, resp2, j2, data2) {
        if (!e2 && j2 && j2.code === 2200) notify("签到成功", day);
        else notify("签到失败", e2 ? String(e2) : ("sign " + (resp2 ? resp2.status : "") + " " + String(data2 || "").slice(0, 100)));
        $done();
      });
    });
  }
}
