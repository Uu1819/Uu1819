#!/usr/bin/env python3
"""夸克扫描王签到: 每小时镜像上游 quark-scan-sign.js (原生 Surge/Loon API)。失败保留旧文件。"""
import sys, urllib.request
URL="https://raw.githubusercontent.com/Xiang-0925/Loon-Plugins/main/quark-scan-sign.js"
src=urllib.request.urlopen(URL,timeout=60).read().decode()
if 'quark' not in src.lower() or '$persistentStore' not in src: sys.exit('upstream looks wrong')
open('modules/quark_scan_checkin.js','w').write(src)
print('quark scan synced')
