#!/usr/bin/env python3
"""QQ音乐 ZenmoFeiShi 版: 每小时拉上游套适配层。失败保留旧文件。"""
import sys, urllib.request
URL="https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/qqmusic.js"
old=open('modules/qqmusic_checkin.js').read()
shim=old[:old.index("const VERSION")] if "const VERSION" in old else None
src=urllib.request.urlopen(URL,timeout=60).read().decode()
if 'qqmusic' not in src.lower(): sys.exit('upstream looks wrong')
body=src[src.index('const VERSION'):] if 'const VERSION' in src else src[src.index('*/')+2:].lstrip('\n')
open('modules/qqmusic_checkin.js','w').write(shim+body)
print('qqmusic zenmo synced')
