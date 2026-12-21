#!/usr/bin/env python3
"""淘宝淘金币签到: 每小时镜像上游 taobao-coin-sign.js (原生 Surge/Loon API)。失败保留旧文件。"""
import sys, urllib.request
URL="https://raw.githubusercontent.com/Xiang-0925/Loon-Plugins/main/taobao-coin-sign.js"
src=urllib.request.urlopen(URL,timeout=60).read().decode()
if 'taobao' not in src.lower() or '$persistentStore' not in src: sys.exit('upstream looks wrong')
open('modules/taobao_coin_checkin.js','w').write(src)
print('taobao coin synced')
