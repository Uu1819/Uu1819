#!/usr/bin/env python3
"""B站签到: 每小时拉 BOBOLAOSHIV587 上游脚本。失败保留旧文件。"""
import sys, urllib.request
URL="https://raw.githubusercontent.com/BOBOLAOSHIV587/Rules/main/Task/Bilibili/JS/JS-1/Bilibili-Checkin-Pages.js"
src=urllib.request.urlopen(URL,timeout=60).read().decode()
if 'bilibili' not in src.lower() or 'SESSDATA' not in src: sys.exit('upstream looks wrong')
open('modules/bili.js','w').write(src)
print('bili synced')
