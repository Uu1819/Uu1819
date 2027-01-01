// 快手极速版签到 (Surge/Loon)
// 2026-12-30 移植自 yang7758258/ohhh_QL-Script ks_nebula_daily.js (2026-11-22 首发,
// 明文纯 HTTP)。与旧 ksjsb 混淆脚本不同: 本版业务代码可核实。只移植免签子集:
// 签到 / 开宝箱 / 任务卡领奖 (Cookie 带 egid 时免 __NS_sig3, 上游 README 实测)
// + 抓鸭子 (ks_catch_duck.js 纯接口, 游戏域 ppg.viviv.com) + 饭补/睡觉时段提醒
// (只读查询, 实际领取要 App 内看广告/传感器) + 每日任务清单汇总。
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
const HOST_GAME = "https://ppg.viviv.com";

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
// 字段级合并: 不同域名/请求携带的 Cookie 子集不同 (egid 可能只在部分请求里),
// 整串评分会让缺 egid 的高分串挡住后来带 egid 的串 (2027-01-01 抓鸭子
// result=50 实测)。改为逐字段合并, 新值覆盖旧值, egid/api_st 只进不出。
function cookieMap(c) {
  const m = {};
  for (const part of String(c || "").split(";")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k && v) m[k] = v;
  }
  return m;
}
if (typeof $request !== "undefined" && $request && $request.headers) {
  const cookie = hdr($request.headers, "cookie");
  const incoming = cookieMap(cookie);
  const st = load();
  const merged = Object.assign({}, cookieMap(st.cookie || ""), incoming);
  const hasApiSt = !!merged["kuaishou.api_st"];
  const hasWebSt = !!merged["kuaishou.web.api_st"];
  const hasEgid = !!merged.egid;
  const usable = hasApiSt || hasWebSt || (hasEgid && merged.userId);
  if (cookie && usable) {
    const mergedStr = Object.keys(merged).map((k) => k + "=" + merged[k]).join("; ");
    if (mergedStr !== st.cookie) {
      const gainedEgid = hasEgid && !cookieMap(st.cookie || "").egid;
      save({ cookie: mergedStr, score: (hasApiSt ? 2 : 0) + (hasEgid ? 1 : 0), capturedAt: Date.now(), diagAt: st.diagAt || 0 });
      if (!st.cookie || gainedEgid) {
        notify("CK 已获取", (hasApiSt ? "含 api_st" : "网页版 web.api_st") + (hasEgid ? " + egid，写接口免签可用" : "，缺 egid，进赚钱页/抓鸭子页再停留抓一次"));
      }
    }
  } else if (/nebula\.kuaishou\.com|encourage\.kuaishou\.com|ppg\.viviv\.com/.test($request.url || "")) {
    const now = Date.now();
    if (!st.cookie && now - (st.diagAt || 0) > 600000) {
      const names = Object.keys(incoming).slice(0, 12).join(",") || "无 Cookie 头";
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
  const headers = { Cookie: cookie, "User-Agent": o.ua || KS_UA, Accept: "application/json", Referer: o.referer || HOST + "/nebula/task/cash?layoutType=4" };
  if (o.origin) headers.Origin = o.origin;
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
  const coin0 = Number(bd.totalCoin || 0);
  lines.push((bd.userName || "账号") + " 金币 " + coin0 +
    (bd.totalCash != null ? " 可提现 " + bd.totalCash + " 元" : bd.balance != null ? " 可提现 " + bd.balance + " 元" : ""));

  // 签到 (先查日历拿连签信息, 再提交; 已签回 102006 幂等)
  let continuous = "";
  const dt = await call(cookie, "/rest/wd/encourage/unionTask/signIn/detail", {
    referer: HOST_ENC + "/kwai/calendar?layoutType=4&source=card",
  });
  if (dt.json && Number(dt.json.result) === 1) {
    continuous = plain(((dt.json.data || {}).specialAreaInfo || {}).subtitle || "");
  }
  const sg = await call(cookie, "/rest/wd/encourage/unionTask/signIn/report", {
    params: { source: "cash" },
    referer: HOST_ENC + "/kwai/calendar?layoutType=4&source=card",
  });
  const sc = sg.json && Number(sg.json.result);
  if (sc === 1) {
    const rr = (sg.json.data || {}).reportRewardResult || {};
    const amt = (rr.awardToast && (rr.awardToast.amount || (rr.awardToast.title && rr.awardToast.title.rewardCount))) || rr.awardAmount || "";
    gain += Number(amt) || 0;
    lines.push("签到成功 +" + (amt || "?") + (continuous ? " (" + continuous + ")" : ""));
  } else if (sc === 102006) lines.push("签到=已签" + (continuous ? " (" + continuous + ")" : ""));
  else lines.push("签到失败 " + why(sg));

  // 任务卡领奖 (+ clickReward 埋点, 让服务端认为真的点过)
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
      if (c.taskCardId) {
        await call(cookie, "/rest/n/nebula/activity/earn/overview/taskCard/report", {
          method: "POST", body: { taskCardId: c.taskCardId, reportEvent: "clickReward" },
        }).catch(() => {});
      }
      await sleep(1500);
    }
  }

  // 开宝箱: 先查状态。进度任务 (appTimerReportInfo) 只能 App 前台攒, 纯 HTTP
  // 填不动, 如实提示; 冷却 <=100s 就等它开掉, 更久不等 (下个 cron 再开)。
  const bi = await call(cookie, "/rest/wd/encourage/unionTask/treasureBox/info");
  let boxReady = true;
  if (bi.json && Number(bi.json.result) === 1) {
    const d = bi.json.data || {};
    const ti = d.appTimerReportInfo || null;
    const need = ti ? Number(ti.stageCompleteAmount || 0) : 0;
    const have = ti ? Number(ti.reportCount || 0) : 0;
    const remain = Number(d.remainSeconds || 0);
    if (ti && have < need) {
      lines.push("宝箱进度 " + have + "/" + need + "，需 App 前台停赚钱页约 " + Math.ceil((need - have) / 60) + " 分钟");
      boxReady = false;
    } else if (remain > 100) {
      lines.push("宝箱冷却中，还剩 " + remain + "s");
      boxReady = false;
    } else if (remain > 0) await sleep((remain + 3) * 1000);
  }
  if (boxReady) {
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
  }

  // 抓鸭子 (ks_catch_duck.js 纯接口): 查免费次数 -> init -> heartbeat -> 上报。
  // 鸭鸭币 1000 = 1 鸭蛋, 与金币分开计, 不并入 gain。
  try {
    const dst = await call(cookie, "/rest/n/encourage/game/luckyDuck/catchDuck/statusRefresh");
    if (dst.json && Number(dst.json.result) === 1) {
      const d = dst.json.data || {};
      const free = Number(d.freeTimes || 0);
      if (free <= 0) {
        lines.push("抓鸭子今日次数已用完 (" + (d.playTimes || 0) + "/" + (d.totalFreeTimes || 3) + ") 鸭鸭币 " + (d.gameCoinsAmount || 0));
      } else {
        let okRounds = 0;
        const gameOpt = { host: HOST_GAME, origin: HOST_GAME, referer: HOST_GAME + "/", ua: "Mozilla/5.0 (iPad; CPU OS 16_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ksNebula/14.10.30.4489" };
        for (let i = 0; i < free; i++) {
          const init = await call(cookie, "/rest/activity/game/common/catch-duck/v2/init", Object.assign({}, gameOpt, {
            method: "POST",
            body: { requestId: String(Date.now()), acId: "growth", gameId: 100, gameVersion: "1.0.3" },
          }));
          const ij = init.json || {};
          if (Number(ij.result) !== 1) { lines.push("抓鸭子 init " + why(init)); break; }
          const dd = ij.data || {};
          const roundId = dd.roundId || dd.round_id;
          const token = dd.reportToken || dd.report_token;
          if (!roundId || !token) { lines.push("抓鸭子 init 未下发 roundId/token"); break; }
          await sleep(900);
          await call(cookie, "/rest/activity/game/common/heartbeat", Object.assign({}, gameOpt, {
            method: "POST", body: { acId: "growth", gameId: 100, gameVersion: "1.0.3" },
          }));
          await sleep(700);
          const rd = await call(cookie, "/rest/activity/game/common/catch-duck/v2/report/duck", Object.assign({}, gameOpt, {
            method: "POST",
            body: { roundId, level: 1, reportToken: token, leftTimeMs: 470000, acId: "growth", gameId: 100, gameVersion: "1.0.3" },
          }));
          await sleep(700);
          const ro = await call(cookie, "/rest/activity/game/common/catch-duck/v2/report/other", Object.assign({}, gameOpt, {
            method: "POST",
            body: { roundId, level: 2, leftTimeMs: 450000, catchOtherGroupNum: 10, acId: "growth", gameId: 100, gameVersion: "1.0.3" },
          }));
          const r1 = rd.json && Number(rd.json.result);
          const r2 = ro.json && Number(ro.json.result);
          if (r1 === 1 || r1 === 0 || r2 === 1) okRounds++;
          else lines.push("抓鸭子第 " + (i + 1) + " 把 duck=" + r1 + " other=" + r2);
          await sleep(1200);
        }
        const dst2 = await call(cookie, "/rest/n/encourage/game/luckyDuck/catchDuck/statusRefresh");
        const d2 = (dst2.json && dst2.json.data) || {};
        lines.push("抓鸭子 " + okRounds + "/" + free + " 把成功，今日 " + (d2.playTimes != null ? d2.playTimes : "?") +
          "/" + (d2.totalFreeTimes || 3) + " 鸭鸭币 " + (d2.gameCoinsAmount != null ? d2.gameCoinsAmount : (d.gameCoinsAmount || 0)));
      }
    }
  } catch (e) { lines.push("抓鸭子异常 " + String(e && e.message || e)); }

  // 饭补 / 睡觉时段提醒 (只读): 实际领取要 App 内看广告/睡眠传感器, 脚本拿不到,
  // 只在时段内或下一段饭补时提醒手动点。
  try {
    const now = Date.now();
    const hm = (t) => { const x = new Date(t); return String(x.getHours()).padStart(2, "0") + ":" + String(x.getMinutes()).padStart(2, "0"); };
    const dish = await call(cookie, "/rest/wd/encourage/unionTask/dish/detail", { host: HOST_ENC });
    const items = dish.json && Number(dish.json.result) === 1 && Array.isArray((dish.json.data || {}).items) ? dish.json.data.items : [];
    let dishLine = "";
    for (const it of items) {
      if (!it || !it.startTime || !it.endTime || it.awarded) continue;
      if (now >= it.startTime && now <= it.endTime) {
        dishLine = "饭补进行中 " + hm(it.startTime) + "-" + hm(it.endTime) + " 可领 " + it.amount + " 金币 (App 内看广告领)";
        break;
      }
      if (!dishLine && now < it.startTime) dishLine = "下一段饭补 " + hm(it.startTime) + " 开始，" + it.amount + " 金币";
    }
    if (dishLine) lines.push(dishLine);
    const hh = new Date().getHours();
    if (hh >= 20 || hh < 5) {
      const relax = await call(cookie, "/rest/wd/encourage/unionTask/relax/detail", { host: HOST_ENC });
      const rd2 = relax.json && Number(relax.json.result) === 1 ? relax.json.data : null;
      if (rd2) lines.push("睡觉赚金币时段内 (" + rd2.startSleepTime + "-" + rd2.startWakeUpTime + ") 已优质睡眠 " + rd2.goodRelaxCount + " 次");
    }
  } catch (e) {}

  // 每日任务清单汇总: HTTP 能做的上面已做; 其余绑 App 原生行为, 只报构成。
  try {
    const tl = await call(cookie, "/rest/n/nebula/activity/earn/overview/tasks");
    if (tl.json && Number(tl.json.result) === 1) {
      const d = tl.json.data || {};
      const tasks = d.dailyTasks || [];
      let appN = 0, shareN = 0;
      for (const t of tasks) {
        const name = plain(t.name || "") + " " + plain(t.desc || "");
        if (/邀|好友|分享|助力|二维码/.test(name)) shareN++;
        else if (/^ksnebula:\/\//i.test(String(t.linkUrl || "")) || /看广告|看视频|直播|短剧|游戏|斗地主|消消乐|搜索|听小说|走路|睡觉|饭补/.test(name)) appN++;
      }
      if (tasks.length) {
        lines.push("每日任务 " + tasks.length + " 项，已完成 " + Number(d.finishTaskCount || 0) +
          "；App 内行为 " + appN + " 个、邀请分享 " + shareN + " 个需手动");
      }
    }
  } catch (e) {}

  // 收尾复查余额, 净增以服务端为准
  const after = await call(cookie, "/rest/n/nebula/activity/earn/overview/basicInfo");
  if (after.json && Number(after.json.result) === 1) {
    const coinNow = Number((after.json.data || {}).totalCoin || 0);
    lines.push("结束金币 " + coinNow + " (净增 " + (coinNow - coin0 >= 0 ? "+" : "") + (coinNow - coin0) + ")");
  }

  notify(gain ? "本次 +" + gain + " 金币" : "运行完成", lines.join("\n"));
}
