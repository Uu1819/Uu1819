#!/usr/bin/env python3
"""夸克扫描王签到: 每小时镜像上游 quark-scan-sign.js (原生 Surge/Loon API)。
本地补丁: 抓取时通知 body 字段名; 重放前更新日期/时间戳类字段 (1002 参数校验, 2026-12-23)。
失败保留旧文件。"""
import sys, urllib.request
URL="https://raw.githubusercontent.com/Xiang-0925/Loon-Plugins/main/quark-scan-sign.js"
src=urllib.request.urlopen(URL,timeout=60).read().decode()
if 'quark' not in src.lower() or '$persistentStore' not in src: sys.exit('upstream looks wrong')
old='''    $notification.post("夸克扫描王签到","请求已保存","每天 8:50 自动签到");'''
new='''    var ks=""; try{ks=Object.keys(JSON.parse(body)).join(",");}catch(e){}
    $notification.post("夸克扫描王签到","请求已保存",ks);'''
assert old in src, "capture notify not found"
src=src.replace(old,new)
old2='''  else { var r=JSON.parse(raw);'''
new2='''  else { var r=JSON.parse(raw);
    try{var b=JSON.parse(r.body);var now=new Date();var pad=function(n){return (n<10?"0":"")+n;};
    var ds=now.getFullYear()+"-"+pad(now.getMonth()+1)+"-"+pad(now.getDate());
    Object.keys(b).forEach(function(k){var lk=k.toLowerCase();
      if(/date|day/.test(lk)&&typeof b[k]==="string"&&/^\\d{4}-\\d{2}-\\d{2}/.test(b[k]))b[k]=ds+b[k].slice(10);
      if(/time|ts|timestamp/.test(lk)&&typeof b[k]==="number")b[k]=b[k]>1e12?Date.now():Math.floor(Date.now()/1000);
      if(/time|ts|timestamp/.test(lk)&&typeof b[k]==="string"&&/^\\d{10,13}$/.test(b[k]))b[k]=String(b[k].length>10?Date.now():Math.floor(Date.now()/1000));});
    r.body=JSON.stringify(b);}catch(e){}'''
assert old2 in src, "replay branch not found"
src=src.replace(old2,new2)
open('modules/quark_scan_checkin.js','w').write(src)
print('quark scan synced (patched)')
