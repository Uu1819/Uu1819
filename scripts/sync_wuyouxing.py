#!/usr/bin/env python3
"""无忧行签到: 每小时拉 ZenmoFeiShi 上游 wuyouxing.js 套 Surge/Loon 适配层。失败保留旧文件。"""
import sys, urllib.request
URL="https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/wuyouxing.js"
SHIM='''// 无忧行签到与每日任务 (Surge/Loon 适配版)
// 原脚本: ZenmoFeiShi/Qx wuyouxing.js, 业务逻辑原样保留,
// 仅加适配层把 QX API ($prefs/$notify/$task.fetch/$environment) 映射到 Surge/Loon。
// 由 scripts/sync_wuyouxing.py 随上游自动更新, 请勿手改。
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
const $environment = { variables: (() => {
  const out = {};
  try {
    String(typeof $argument !== "undefined" ? $argument : "").split("&").forEach(pair => {
      if (!pair) return;
      const i = pair.indexOf("=");
      const k = i >= 0 ? pair.slice(0, i) : pair;
      const v = i >= 0 ? pair.slice(i + 1) : "";
      try { out[decodeURIComponent(k)] = decodeURIComponent(v); } catch (e) { out[k] = v; }
    });
  } catch (e) {}
  return out;
})() };

'''
src=urllib.request.urlopen(URL,timeout=60).read().decode()
if 'wuyouxing' not in src.lower() or '$prefs' not in src or 'jegotrip' not in src: sys.exit('upstream looks wrong')
body=src[src.index('*/')+2:].lstrip('\n')
open('modules/wuyouxing_checkin.js','w').write(SHIM+body)
print('wuyouxing synced')
