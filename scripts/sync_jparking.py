#!/usr/bin/env python3
"""捷停车签到: 每小时拉 leesincool6/loon 上游 jtc.js 镜像到 modules/jparking_sign.js。
上游原生兼容 Surge/Loon ($persistentStore/$httpClient/$notification), 仅做日志脱敏补丁。
锚点失效则保留旧文件并失败, 不覆盖可用版本。"""
import sys, urllib.request
URL = "https://raw.githubusercontent.com/leesincool6/loon/main/jtc/jtc.js"
req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
src = urllib.request.urlopen(req, timeout=60).read().decode()
for anchor in ("jslife.com.cn", "T47", "$persistentStore", "get_openid_by_code"):
    if anchor not in src:
        sys.exit(f"upstream anchor missing: {anchor}")
# 日志脱敏: 不打印响应体/完整手机号/userId/openId
patches = [
    ('log("[捷停车抓包] 响应无 token: " + url.slice(0, 120) + " body=" + String(($response && $response.body) || "").slice(0, 200));',
     'log("[捷停车抓包] 响应无 token: " + url.slice(0, 120));'),
    ('log("[捷停车抓包] 已保存登录态: userId=" + info.userId + " openId=" + info.openId.slice(0, 10) +\n      " mobile=" + info.mobile + "（共 " + list.length + " 个账号）");',
     'log("[捷停车抓包] 已保存登录态（共 " + list.length + " 个账号）");'),
]
for old, new in patches:
    if old not in src:
        sys.exit("patch anchor missing, kept local copy")
    src = src.replace(old, new)
header = ("// 捷停车签到 (leesincool6/loon jtc.js 镜像, 业务逻辑原样, 仅日志脱敏)\n"
          "// 由 scripts/sync_jparking.py 随上游自动更新, 请勿手改。\n")
open("modules/jparking_sign.js", "w").write(header + src)
print("jparking synced")
