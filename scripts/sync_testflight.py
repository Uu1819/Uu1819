#!/usr/bin/env python3
"""TestFlight 监控: 每小时拉 IBL3ND 上游脚本。失败保留旧文件。"""
import sys, urllib.request
URL="https://raw.githubusercontent.com/IBL3ND/module/main/TestFlight.js"
try:
    src=urllib.request.urlopen(URL,timeout=60).read().decode()
except Exception as e:
    sys.exit(f'fetch failed, kept local copy: {e}')
if 'testflight.apple.com/join/' not in src or 'ctx.env.TF' not in src:
    sys.exit('upstream looks wrong, kept local copy')
open('modules/egern/testflight.js','w').write(src)
print('testflight synced')
