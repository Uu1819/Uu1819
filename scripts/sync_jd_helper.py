#!/usr/bin/env python3
"""京东助手: 每小时拉 githubdulong/Script jd_price1.js 镜像, 套 3 处本地补丁。
补丁锚点失效时退出非零且不写文件, 保留旧版, 同步 visibly 失败。"""
import sys, urllib.request
URL = "https://raw.githubusercontent.com/githubdulong/Script/master/jd_price1.js"
HEADER = """// 京东助手 (镜像版)
// 原脚本: githubdulong/Script jd_price1.js, 由 scripts/sync_jd_helper.py 每小时同步。
// 本地补丁: 1) 慢慢买 CK 抓取分支 done({}) 放行且通知不回显 CK;
//           2) 不再打印全部参数 (含 appkey)。请勿手改。
"""
src = urllib.request.urlopen(URL, timeout=60).read().decode()
if "manmanbuy_val" not in src or "京东助手" not in src:
    sys.exit("upstream looks wrong")

# 补丁 1: 参数日志含 appkey, 去掉
anchor_log = '$.log(`读取参数: ${args}`);'
if anchor_log not in src:
    sys.exit("patch anchor missing: param log")
src = src.replace(anchor_log, '$.log("读取参数完成");', 1)

# 补丁 2: CK 抓取分支无 $done 会挂到超时, 且通知回显 CK 原文
anchor_ck = """if (requestUrl.includes(path2)) {
  const reqbody = $request.body;
  $.setdata(reqbody, manmanbuy_key);
  $.msg($.name, "获取CK成功 🎉", reqbody);
}"""
patched_ck = """if (requestUrl.includes(path2)) {
  const reqbody = $request.body;
  $.setdata(reqbody, manmanbuy_key);
  $.msg($.name, "获取CK成功 🎉", "慢慢买 CK 已保存");
  $done({});
}"""
if anchor_ck not in src:
    sys.exit("patch anchor missing: CK capture branch")
src = src.replace(anchor_ck, patched_ck, 1)

open("modules/jd_helper.js", "w").write(HEADER + src)
print("jd_helper synced")
