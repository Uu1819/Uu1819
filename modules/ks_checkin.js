// 快手极速版签到 (Surge/Loon)
// 2026-12-30 移植自 yang7758258/ohhh_QL-Script ks_nebula_daily.js (2026-11-22 首发,
// 明文纯 HTTP)。与旧 ksjsb 混淆脚本不同: 本版业务代码可核实。只移植免签子集:
// 签到 / 开宝箱 / 任务卡领奖 (Cookie 带 egid 时免 __NS_sig3, 上游 README 实测)。
// 不移植: 需 sig3 的接口 (本地沙箱是官方 chunk 字节码, 56 位降级签名服务端回
// result=50, 68 位真值需 Frida 网关, 不把不透明字节码带进模块)、招财鸭
// (需 Playwright 跑真实页面, sig4 现场生成)、看视频 (需越狱 Frida 网关)。
// 凭证: 快手极速版赚钱页 nebula.kuaishou.com 请求的完整 Cookie (含 egid /
// kuaishou.api_st), 由本模块 http-request 抓取存本机。STS 几天到几周过期,
// 过期后重开赚钱页自动重抓。密码登录已被平台封死, 无自动续期。
const KS_KEY = "ks_nebula_v1";
const KS_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ksNebula/14.9.21.4453 ISLP/0 KDT/PHONE NetType/WIFI locale/zh-Hans WebViewType/WK";
const HOST = "https://nebula.kuaishou.com";
const HOST_ENC = "https://encourage.kuaishou.com";

let doneCalled = false;
function done(v) {
  if (doneCalled) return;
  doneCalled = true;
  if (typeof $done !== "function") return;
  if (v !== undefined) $done(v); else $done();
}
function load() {
  try { const o = JSON.parse($persistentStore.read(KS_KEY) || "{}"); return o && typeof o === "object" ? o : {}; }
  catch (e) { return {}; }
}
function save(st) { try { $persistentStore.write(JSON.stringify(st), KS_KEY); } catch (e) {} }
function notify(sub, body) { try { $notification.post("快手极速版签到", sub || "", body || ""); } catch (e) {} }
function hdr(headers, name) {
  const t = name.toLowerCase();
  for (const k of Object.keys(headers || {})) if (k.toLowerCase() === t) return String(headers[k] || "");
  return "";
}
function plain(s) { return String(s == null ? "" : s).replace(/<[^>]+>/g, ""); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 抓取 ----
if (typeof $request !== "undefined" && $request && $request.headers) {
  const cookie = hdr($request.headers, "cookie");
  const hasApiSt = /(?:^|;\s*)kuaishou\.api_st=/.test(cookie);
  const hasWebSt = /(?:^|;\s*)kuaishou\.web\.api_st=/.test(cookie);
  const hasEgid = /(?:^|;\s*)egid=/.test(cookie);
  const score = (hasApiSt ? 2 : 0) + (hasEgid ? 1 : 0);
  const st = load();
  if (cookie && (hasApiSt || hasWebSt || (hasEgid && /(?:^|;\s*)userId=/.test(cookie)))) {
    if (st.cookie !== cookie && score >= (st.score || 0)) {
      save({ cookie, score, capturedAt: Date.now(), diagAt: st.diagAt || 0 });
      notify("CK 已获取", (hasApiSt ? "含 api_st" : "网页版 web.api_st") + (hasEgid ? " + egid，写接口免签可用" : "，缺 egid，签到可能被签名拦"));
    }
  } else if (/nebula\.kuaishou\.com|encourage\.kuaishou\.com/.test($request.url || "")) {
    // 诊断: 看到赚钱页请求但 Cookie 不合用, 10 分钟最多提示一次 (只报字段名)
    const now = Date.now();
    if (!st.cookie && now - (st.diagAt || 0) > 600000) {
      const names = cookie ? cookie.split(";").map((x) => x.split("=")[0].trim()).filter(Boolean).slice(0, 12).join(",") : "无 Cookie 头";
      save(Object.assign({}, st, { diagAt: now }));
      notify("已看到赚钱页请求但没抓到 CK", "字段: " + names + "\n在赚钱页停留/下拉刷新再试");
    }
  }
  done({});
} else {
  main().then(() => done()).catch((e) => { notify("运行失败", String(e && e.message || e)); done(); });
}

function fixKpn(cookie) {
  return cookie.replace(/(^|;\s*)kpn=([^;]*)/, (m, p, v) => /NEBULA/i.test(v) ? m : p + "kpn=KUAISHOU_NEBULA");
}
function call(cookie, path, o) {
  o = o || {};
  let url = (o.host || HOST) + path;
  if (o.params) {
    const q = Object.keys(o.params).map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(o.params[k])).join("&");
    if (q) url += "?" + q;
  }
  const headers = { Cookie: cookie, "User-Agent": KS_UA, Referer: o.referer || HOST + "/nebula/task/cash?layoutType=4" };
  const method = o.method || "GET";
  const opt = { url, method, headers };
  if (method !== "GET") { opt.body = JSON.stringify(o.body || {}); headers["Content-Type"] = "application/json"; }
  return new Promise((resolve) => {
    const cb = (err, resp, data) => {
      let json = null;
      try { json = JSON.parse(data); } catch (e) {}
      resolve({ err, status: resp && resp.status, json });
    };
    if (method === "GET") $httpClient.get(opt, cb); else $httpClient.post(opt, cb);
  });
}
function why(r) {
  if (r.err) return "网络错误";
  if (!r.json) return "HTTP " + r.status + " 非 JSON";
  const code = Number(r.json.result);
  if (code === 50) return "result=50 签名验证失败（Cookie 可能缺 egid）";
  if (code === 10023) return "result=10023 未登录（CK 过期，重开赚钱页重抓）";
  return "result=" + r.json.result + " " + plain(r.json.error_msg || r.json.msg || "");
}

async function main() {
  const st = load();
  if (!st.cookie) { notify("还没存 CK", "打开快手极速版赚钱页一次完成抓取"); return; }
  const cookie = fixKpn(st.cookie);
  const lines = [];
  let gain = 0;

  const base = await call(cookie, "/rest/n/nebula/activity/earn/overview/basicInfo");
  if (!base.json || Number(base.json.result) !== 1) { notify("会话失效", why(base)); return; }
  const bd = base.json.data || {};
  lines.push((bd.userName || "账号") + " 金币 " + (bd.totalCoin || 0));

  // 签到
  const sg = await call(cookie, "/rest/wd/encourage/unionTask/signIn/report", {
    params: { source: "cash" },
    referer: HOST_ENC + "/kwai/calendar?layoutType=4&source=card",
  });
  const sc = sg.json && Number(sg.json.result);
  if (sc === 1) {
    const rr = (sg.json.data || {}).reportRewardResult || {};
    const amt = (rr.awardToast && (rr.awardToast.amount || (rr.awardToast.title && rr.awardToast.title.rewardCount))) || rr.awardAmount || "";
    gain += Number(amt) || 0;
    lines.push("签到成功 +" + (amt || "?"));
  } else if (sc === 102006) lines.push("签到=已签");
  else lines.push("签到失败 " + why(sg));

  // 任务卡领奖
  const tc = await call(cookie, "/rest/n/nebula/activity/earn/overview/taskCard/list", { params: { source: "cash" } });
  if (tc.json && Number(tc.json.result) === 1) {
    for (const c of ((tc.json.data || {}).taskCards || [])) {
      const d = c.taskCardShowDetail || {};
      const p = d.progressArea || {};
      if (!p.canReward || !d.taskId) continue;
      const rr = await call(cookie, "/rest/n/nebula/task/reward", { method: "POST", body: { taskId: d.taskId } });
      const rc = rr.json && Number(rr.json.result);
      if (rc === 1) {
        const amt = Number(((rr.json.data || {}).popup || {}).amount || 0);
        gain += amt;
        lines.push("任务卡「" + plain(d.title) + "」+" + amt);
      } else if (rc !== 90107) lines.push("任务卡「" + plain(d.title) + "」" + why(rr));
      await sleep(1500);
    }
  }

  // 开宝箱（冷却未到 type=2 属正常，不报错）
  const box = await call(cookie, "/rest/wd/encourage/unionTask/treasureBox/report", { method: "POST", body: {} });
  const bc = box.json && Number(box.json.result);
  if (bc === 1) {
    const d = box.json.data || {};
    if (Number(d.type) === 1) {
      const amt = Number((d.title || {}).rewardCount || 0);
      gain += amt;
      lines.push("宝箱 +" + amt);
    } else lines.push("宝箱冷却中");
  } else lines.push("宝箱 " + why(box));

  notify(gain ? "本次 +" + gain + " 金币" : "运行完成", lines.join("\n"));
}
