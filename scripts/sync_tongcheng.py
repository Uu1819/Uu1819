#!/usr/bin/env python3
"""同程旅行签到: 每小时镜像上游 tongcheng-sign.js (原生 Surge/Loon API)。失败保留旧文件。"""
import sys, urllib.request
URL="https://raw.githubusercontent.com/Xiang-0925/Loon-Plugins/main/tongcheng-sign.js"
src=urllib.request.urlopen(URL,timeout=60).read().decode()
if '17u.cn' not in src or '$persistentStore' not in src: sys.exit('upstream looks wrong')
open('modules/tongcheng_checkin.js','w').write(src)
print('tongcheng synced')
