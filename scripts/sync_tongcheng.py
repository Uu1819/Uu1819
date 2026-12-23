#!/usr/bin/env python3
"""同程旅行签到: 每小时镜像上游 tongcheng-sign.js (原生 Surge/Loon API)。
上游 2026-12-22 重写: 不再发 /index/sign, 改 signIndex 查 todaySign + visit/surprise 补签,
本地 sign 请求体回放补丁已撤。失败保留旧文件。"""
import sys, urllib.request
URL = "https://raw.githubusercontent.com/Xiang-0925/Loon-Plugins/main/tongcheng-sign.js"
src = urllib.request.urlopen(URL, timeout=60).read().decode()
if '17u.cn' not in src or '$persistentStore' not in src:
    sys.exit('upstream looks wrong')
open('modules/tongcheng_checkin.js', 'w').write(src)
print('tongcheng synced')
