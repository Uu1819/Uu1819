#!/usr/bin/env python3
"""美团每日领券: 每小时镜像上游 meituan-coupon-sign.js (原生 Surge/Loon API)。失败保留旧文件。"""
import sys, urllib.request
URL="https://raw.githubusercontent.com/Xiang-0925/Loon-Plugins/main/meituan-coupon-sign.js"
src=urllib.request.urlopen(URL,timeout=60).read().decode()
if 'meituan' not in src.lower() or '$persistentStore' not in src: sys.exit('upstream looks wrong')
open('modules/meituan_coupon_checkin.js','w').write(src)
print('meituan coupon synced')
