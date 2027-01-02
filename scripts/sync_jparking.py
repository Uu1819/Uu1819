#!/usr/bin/env python3
"""捷停车签到: 每小时拉 leesincool6/loon 上游 jtc.js 镜像到 modules/jparking_sign.js。
上游原生兼容 Surge/Loon ($persistentStore/$httpClient/$notification), 日志脱敏 + 双抓取合并补丁 (App sytgate 请求体 / 微信小程序 wxhttp 响应, 同一账号列表按 userId 去重; 旧版 jtc_userId 存储自动迁移)。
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

# 双抓取合并: App 抓取 (sytgate pay/info 请求体 userId+token) 与小程序抓取写同一列表
MERGE_JS = r"""
// ── 本地合并补丁: App 双抓取 + 旧版存储迁移 ──
function captureSaveMerged(info, label) {
  let list = [];
  try {
    const oldRaw = storeRead(STORE_TOKEN);
    const old = oldRaw ? JSON.parse(oldRaw) : [];
    if (Array.isArray(old)) list = old.filter(function (x) { return x && typeof x === "object" && x.token; });
  } catch (e) { list = []; }
  let idx = -1;
  for (let i = 0; i < list.length; i++) {
    if (info.userId && String(list[i].userId || "") === info.userId) { idx = i; break; }
  }
  if (idx < 0) for (let i = 0; i < list.length; i++) {
    if (String(list[i].token || "") === info.token) { idx = i; break; }
  }
  const oldToken = idx >= 0 ? String(list[idx].token || "") : "";
  const item = Object.assign({}, idx >= 0 ? list[idx] : {});
  ["token", "userId", "openId", "mobile"].forEach(function (k) { if (info[k]) item[k] = info[k]; });
  item.capturedAt = Date.now();
  if (idx >= 0) list[idx] = item; else list.push(item);
  storeWrite(JSON.stringify(list), STORE_TOKEN);
  log("[捷停车抓包] " + label + " 登录态已保存（共 " + list.length + " 个账号）");
  if (oldToken !== item.token) {
    const display = maskMobileOrName(item.mobile, item.userId ? "用户" + String(item.userId).slice(-4) : "账号");
    try { pushNotify("捷停车", label + " 登录态已保存（当前共 " + list.length + " 个账号）", "登录态已保存 ✅ " + display); } catch (e) {}
  }
}
function captureApp() {
  try {
    let body = (typeof $request !== "undefined" && $request && $request.body) || "";
    if (typeof body === "string") body = JSON.parse(body);
    if (body && body.userId && body.token) {
      captureSaveMerged({ token: String(body.token), userId: String(body.userId), openId: "", mobile: "" }, "App");
    }
  } catch (e) { log("[捷停车抓包] App 解析异常: " + e); }
}

// App 接口兜底: 小程序接口不认 App token 时走旧版 APP_JTC (T01 浏览 + T00 签到)
async function appFallback(userId, token, name) {
  const H = { "Content-Type": "application/json;charset=utf-8", "User-Agent": "JTC/6.2.0 (iPhone; iOS 16.6.1; Scale/3.00)" };
  const B = "https://sytgate.jslife.com.cn/base-gateway";
  try {
    const q = await requestJson("POST", B + "/member/queryMbrCityBaseInfo", H, { userId: userId, reqSource: "APP_JTC" });
    if (!q.data || String(q.data.code) !== "0" || !q.data.data) return null;
    const ptsBefore = parseInt(q.data.data.integralValue || 0, 10) || 0;
    const parts = [];
    const bc = await requestJson("POST", B + "/integral/v2/task/complete", H,
      { userId: userId, reqSource: "APP_JTC", taskNo: "T01", token: token });
    if (bc.data && bc.data.success) {
      const br = await requestJson("POST", B + "/integral/v2/task/receive", H,
        { userId: userId, reqSource: "APP_JTC", taskNo: "T01", token: token });
      parts.push(br.data && br.data.success ? "优惠+" + (br.data.data || 0) : "优惠已领");
    } else parts.push("优惠已完成");
    const sr = await requestJson("POST", B + "/integral/v2/task/receive", H,
      { userId: userId, reqSource: "APP_JTC", taskNo: "T00", token: token });
    if (sr.data && sr.data.success) parts.push("签到+" + (sr.data.data || 0));
    else parts.push(isAlreadyMsg(sr.data && sr.data.message) ? "已签到" : "签到失败");
    const q2 = await requestJson("POST", B + "/member/queryMbrCityBaseInfo", H, { userId: userId, reqSource: "APP_JTC" });
    const ptsAfter = (q2.data && q2.data.data) ? (parseInt(q2.data.data.integralValue || ptsBefore, 10) || ptsBefore) : ptsBefore;
    const gained = ptsAfter - ptsBefore;
    const ok = parts.some(function (x) { return x.indexOf("签到+") >= 0 || x === "已签到"; });
    logScript("捷停车", name + " App接口兜底: " + parts.join("、") + " 余额" + ptsAfter);
    return { account: name, ok: ok, status: ok ? "success" : "failed",
      line: "[" + name + "] " + parts.join("、") + " 余额" + ptsAfter,
      notify_line: "[" + name + "] " + parts.join("、") + " 余额" + ptsAfter,
      gained: gained, points_before: ptsBefore, points_after: ptsAfter };
  } catch (e) { return null; }
}
"""
anchor = "async function getCookie() {"
if anchor not in src:
    sys.exit("merge anchor missing, kept local copy")
src = src.replace(anchor, MERGE_JS + "\n" + anchor, 1)
old = '  try { url = String((typeof $request !== "undefined" && $request && $request.url) || ""); } catch (e) {}'
new = old + '\n  if (url.indexOf("sytgate.jslife.com.cn") >= 0) { captureApp(); return; }'
if old not in src:
    sys.exit("getCookie url anchor missing, kept local copy")
src = src.replace(old, new, 1)
# 旧版 FoKit 存储 jtc_userId ("userId,token@...") 自动迁移进账号列表
legacy_anchor = "  return out;\n}\n\nasync function processAccount"
legacy_js = """  try {
    const legacy = storeRead("jtc_userId") || "";
    legacy.split("@").forEach(function (seg) {
      const parts = seg.split(",");
      const uid = String(parts[0] || "").trim(), tok = String(parts[1] || "").trim();
      if (!uid || !tok) return;
      if (out.some(function (x) { return x.userId === uid; })) return;
      out.push({ token: tok, userId: uid, openId: "", mobile: "",
        name: "用户" + uid.slice(-4), capturedAt: 0 });
    });
  } catch (e) {}
""" + legacy_anchor
if legacy_anchor not in src:
    sys.exit("legacy anchor missing, kept local copy")
src = src.replace(legacy_anchor, legacy_js, 1)

for old, new in [("  if (!raw) return [];", ""), ("  if (!Array.isArray(data)) return [];", "  if (!Array.isArray(data)) data = [];")]:
    if old not in src:
        sys.exit("parse anchor missing, kept local copy")
    src = src.replace(old, new, 1)

old_hook = """  if (!showInfo.infoArea) {
    logScript("捷停车", name0 + " 登录态已失效，请用微信打开捷停车小程序刷新（Loon 会自动重新抓取）");"""
new_hook = """  if (!showInfo.infoArea) {
    const fb = await appFallback(userId, token, name0);
    if (fb) return fb;
    logScript("捷停车", name0 + " 登录态已失效，请用微信打开捷停车小程序刷新（Loon 会自动重新抓取）");"""
if old_hook not in src:
    sys.exit("fallback hook anchor missing, kept local copy")
src = src.replace(old_hook, new_hook, 1)
header = ("// 捷停车签到 (leesincool6/loon jtc.js 镜像, 业务逻辑原样, 日志脱敏 + App/小程序双抓取合并)\n"
          "// 由 scripts/sync_jparking.py 随上游自动更新, 请勿手改。\n")
open("modules/jparking_sign.js", "w").write(header + src)
print("jparking synced")
