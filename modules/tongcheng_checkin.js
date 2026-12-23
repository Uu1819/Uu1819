// 同程旅行签到：打开领福利页存请求头，每天 8:35 自动签到
// 进领福利页自动签（无需点击）：打 signIndex 后按 todaySign 复查，不假报成功
var KEY = "tongcheng_sign_headers";
var BASE = "https://app.17u.cn";

function notify(title, body) { $notification.post("同程签到", title, body); }

if (typeof $request !== "undefined" && $request && $request.url) {
  var h = {}, src = $request.headers || {};
  Object.keys(src).forEach(function (k) { if (k[0] !== ":") h[k] = src[k]; });
  $persistentStore.write(JSON.stringify(h), KEY);
  notify("请求已保存", "每天 8:35 自动签到");
  $done({});
} else {
  var raw = $persistentStore.read(KEY);
  if (!raw) { notify("签到失败", "还没存请求，先打开领福利页"); $done(); }
  else {
    var headers = JSON.parse(raw);
    headers["content-type"] = "application/json";
    delete headers["content-length"]; delete headers["Content-Length"];
    function post(path, body, cb) {
      $httpClient.post({ url: BASE + path, headers: headers, body: JSON.stringify(body), timeout: 15000, node: "DIRECT" }, function (e, resp, data) {
        var j = null; try { j = JSON.parse(data); } catch (err) {}
        cb(e, resp, j, data);
      });
    }
    function check(cb) {
      post("/welfarecenter/index/signIndex", {}, function (e, resp, j, data) {
        if (e || !j || j.code !== 2200) { cb(false, e ? String(e) : ("signIndex " + (resp ? resp.status : "") + " " + String(data || "").slice(0, 100))); return; }
        cb(!!(j.data && j.data.todaySign), null);
      });
    }
    check(function (signed, err) {
      if (signed) { notify("签到成功", "今日已签到"); $done(); return; }
      if (err) { notify("签到失败", err); $done(); return; }
      // 未签到：按进页面顺序补打 visit + surprise/entrance，再复查
      post("/welfarecenter/index/visit", {}, function () {
        post("/activity/surprise/entrance", { assessCode: "Sign" }, function () {
          check(function (signed2, err2) {
            if (signed2) notify("签到成功", "今日已签到");
            else notify("签到失败", err2 || "signIndex 返回未签到，手动进领福利页签一次");
            $done();
          });
        });
      });
    });
  }
}
