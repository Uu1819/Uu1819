#!/usr/bin/env python3
"""同程旅行签到: 每小时镜像上游 tongcheng-sign.js (原生 Surge/Loon API)。
本地补丁: 上游 sign body {type:1,day} 实测回 5000 (2026-12-22, App 手动签正常),
改为抓 App 真实 sign 请求体并回放 (day/date 字段更新为当天)。失败保留旧文件。"""
import sys, urllib.request
URL = "https://raw.githubusercontent.com/Xiang-0925/Loon-Plugins/main/tongcheng-sign.js"
src = urllib.request.urlopen(URL, timeout=60).read().decode()
if '17u.cn' not in src or '$persistentStore' not in src:
    sys.exit('upstream looks wrong')

old_req = '''if (typeof $request !== "undefined" && $request && $request.url) {
  var h = {}, src = $request.headers || {};'''
new_req = '''if (typeof $request !== "undefined" && $request && $request.url) {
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
  var h = {}, src = $request.headers || {};'''
assert old_req in src, "request branch not found"
src = src.replace(old_req, new_req)
old_done = '''  notify("请求已保存", "每天 8:35 自动签到");
  $done({});
} else {'''
new_done = '''  notify("请求已保存", "每天 8:35 自动签到");
  $done({});
  }
} else {'''
assert old_done in src, "capture done not found"
src = src.replace(old_done, new_done)

old_sign = 'post("/index/sign", { type: 1, day: day },'
new_sign = '''var signBody = { type: 1, day: day };
      try { var cap = JSON.parse($persistentStore.read(KEY + "_sign_body") || "null"); if (cap && typeof cap === "object") { signBody = cap; if ("day" in signBody) signBody.day = day; if ("date" in signBody) signBody.date = day; } } catch (e) {}
      post("/index/sign", signBody,'''
assert old_sign in src, "sign post not found"
src = src.replace(old_sign, new_sign)

open('modules/tongcheng_checkin.js', 'w').write(src)
print('tongcheng synced (patched)')
