#!/usr/bin/env python3
"""淘宝淘金币签到: 每小时镜像上游 taobao-coin-sign.js (原生 Surge/Loon API)。
本地补丁: 抓取 pattern 放宽到 mtop.coingame.* 后, 只保存 collect/reward/sign 类
领取接口, 其余接口只弹通知报接口名, 避免查询请求覆盖领取请求假成功。失败保留旧文件。"""
import sys, urllib.request
URL = "https://raw.githubusercontent.com/Xiang-0925/Loon-Plugins/main/taobao-coin-sign.js"
src = urllib.request.urlopen(URL, timeout=60).read().decode()
if 'taobao' not in src.lower() or '$persistentStore' not in src:
    sys.exit('upstream looks wrong')

old = '''if (typeof $request!=="undefined" && $request && $request.url) {
  var h={}; var src=$request.headers||{};
  Object.keys(src).forEach(function(k){ if(k[0]!==":") h[k]=src[k]; });
  $persistentStore.write(JSON.stringify({url:$request.url,headers:h}),KEY);
  $notification.post("淘宝签到","请求已保存","每天 8:40 自动签到");
  $done({});'''
new = '''if (typeof $request!=="undefined" && $request && $request.url) {
  var api = ($request.url.match(/mtop\\.coingame\\.[^/?]+/) || [""])[0];
  if (/coingame/i.test(api) && /collect|reward|sign/i.test(api)) {
    var h={}; var src=$request.headers||{};
    Object.keys(src).forEach(function(k){ if(k[0]!==":") h[k]=src[k]; });
    $persistentStore.write(JSON.stringify({url:$request.url,headers:h}),KEY);
    $notification.post("淘宝签到","请求已保存",api);
  } else {
    $notification.post("淘宝签到","抓到非领取接口(未保存)",api);
  }
  $done({});'''
assert old in src, "capture branch not found"
src = src.replace(old, new)
open('modules/taobao_coin_checkin.js', 'w').write(src)
print('taobao coin synced (patched)')
