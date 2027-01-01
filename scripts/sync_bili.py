#!/usr/bin/env python3
"""B站签到: 每小时拉 zhangxuanyu2019/adblock-all bili.js 镜像, 套 1 处本地补丁。
补丁锚点失效时退出非零且不写文件, 保留旧版, 同步 visibly 失败。"""
import sys, urllib.request
URL = "https://raw.githubusercontent.com/zhangxuanyu2019/adblock-all/main/bili.js"
HEADER = """// B站签到 (镜像版)
// 原脚本: zhangxuanyu2019/adblock-all bili.js, 由 scripts/sync_bili.py 每小时同步。
// 本地补丁: 去掉抓取时的调试日志 (Cookie 长度/字段有无)。请勿手改。
"""
src = urllib.request.urlopen(URL, timeout=60).read().decode()
if "bili_cookie" not in src or "B站签到" not in src:
    sys.exit("upstream looks wrong")

anchor = "  console.log(`Cookie长度:${c.length} SESSDATA:${hasSess} bili_jct:${hasCsrf}`);\n"
if anchor not in src:
    sys.exit("patch anchor missing: debug log")
src = src.replace(anchor, "", 1)

open("modules/bili.js", "w").write(HEADER + src)
print("bili synced")
