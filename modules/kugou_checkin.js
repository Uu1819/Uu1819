// 酷狗概念版任务中心 (Surge/Loon)
// 2026-12-30 移植自 yang7758258/ohhh_QL-Script kugou_concept_daily.js
// (2026-12-01 首发, 明文纯 HTTP, 上游单轮实测 +21793 金币)。
// 替换旧 Alex0510/Eric jsjiami 混淆版 (只领 VIP, 逻辑不可核实, 还远程拉 Env)。
// 本版: 签到 + 任务中心全任务刷金币 (check_risk->submit 循环到上限) +
// 2191 免费领进度/补领 + 抽奖/好礼/提现历史只读 + 自动提现 (2027-01-01 全量移植)。
// 自动提现: 优先 10000 金币档, 有库存档位降级, 每日次数/实名/窗口按服务端 levels;
// openid/nickname 从 App 内手动提现的 withdraw/apply 请求体抓取存本机, 不回显。
// 提现巡检 cron 整点前 2 分钟启动 (argument=onlyWithdraw=1), 对齐整点+80ms 只抢提现。
// 参数(argument): withdraw=0 关自动提现, dry=1 只报不提, prefer=金币数, tasks=0 只签到+提现。
// 注意: 本版不含旧版「天天签到领 VIP」——上游无此接口, 金币可兑换 VIP。
// 凭证 userid/token/mid/dfid 在 gateway.kugou.com/yutc/youth/* 请求 query 里,
// 由本模块 http-request 抓取存本机; token 失效后重开任务中心页自动重抓。
const KG_KEY = "kugou_concept_v1";
const HOST = "https://gateway.kugou.com";
const SALT = "NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt";
const P = {
  userInfo: "/yutc/youth/v1/user/info",
  signState: "/yutc/youth/v1/task/sign_state",
  signon: "/yutc/youth/v1/task/signon",
  infos: "/yutc/youth/v1/system/infos",
  checkRisk: "/yutc/youth/v1/task/check_risk",
  submit: "/yutc/youth/v1/task/submit",
  taskInfo: "/yutc/youth/v1/task/info",
  lotteryInfo: "/yutc/youth/v1/lottery/info",
  giftList: "/yutc/youth/v1/gift/list",
  wdLevels: "/yutc/youth/v1/withdraw/levels",
  wdApply: "/yutc/youth/v1/withdraw/apply",
  wdHistory: "/yutc/youth/v1/withdraw/history",
};
let doneCalled = false;
function done(v) {
  if (doneCalled) return;
  doneCalled = true;
  if (typeof $done !== "function") return;
  if (v !== undefined) $done(v); else $done();
}
function load() {
  try { const o = JSON.parse($persistentStore.read(KG_KEY) || "{}"); return o && typeof o === "object" ? o : {}; }
  catch (e) { return {}; }
}
function save(st) { try { $persistentStore.write(JSON.stringify(st), KG_KEY); } catch (e) {} }
function notify(sub, body) { try { $notification.post("酷狗概念版签到", sub || "", body || ""); } catch (e) {} }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ARG = {};
try { for (const kv of String(typeof $argument !== "undefined" ? $argument || "" : "").split(/[&,]/)) { const i = kv.indexOf("="); if (i > 0) ARG[kv.slice(0, i).trim()] = kv.slice(i + 1).trim(); } } catch (e) {}
const CFG = {
  withdraw: ARG.withdraw !== "0", dry: ARG.dry === "1", tasks: ARG.tasks !== "0",
  onlyWithdraw: ARG.onlyWithdraw === "1", prefer: Number(ARG.prefer || 10000),
  windowMin: Number(ARG.windowMin || 20),
};

// ---- 纯 JS MD5 (RFC 1321) ----
function md5(input) {
  const S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
    5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
    4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
    6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  const K = [];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  const utf8 = unescape(encodeURIComponent(String(input)));
  const bytes = [];
  for (let i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i) & 0xff);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) bytes.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 0xff);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const rotl = (x, c) => (x << c) | (x >>> (32 - c));
  for (let off = 0; off < bytes.length; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i++) {
      M[i] = bytes[off + i * 4] | (bytes[off + i * 4 + 1] << 8) |
        (bytes[off + i * 4 + 2] << 16) | (bytes[off + i * 4 + 3] << 24);
    }
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) | 0;
      A = D; D = C; C = B;
      B = (B + rotl(F, S[i])) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  return [a0, b0, c0, d0].map((n) => {
    let s = "";
    for (let i = 0; i < 4; i++) s += ("0" + ((n >>> (8 * i)) & 0xff).toString(16)).slice(-2);
    return s;
  }).join("");
}


// ---- 抓取: query 里的 userid/token/mid/dfid + 提现请求体的 openid/nickname ----
function capture() {
  const url = String($request.url || "");
  const q = {};
  const qs = url.split("?")[1] || "";
  for (const pair of qs.split("&")) {
    const eq = pair.indexOf("=");
    if (eq > 0) { try { q[pair.slice(0, eq)] = decodeURIComponent(pair.slice(eq + 1)); } catch (e) {} }
  }
  const st = load();
  let changed = false, gotOpenid = false;
  if (/^\d+$/.test(q.userid || "") && q.token && q.mid && q.dfid &&
      !(st.userid === q.userid && st.token === q.token && st.mid === q.mid && st.dfid === q.dfid)) {
    st.userid = q.userid; st.token = q.token; st.mid = q.mid; st.dfid = q.dfid;
    st.capturedAt = Date.now(); changed = true;
  }
  // openid: 提现 apply 请求体 (或 query) 里, 只存本机不回显
  let oid = q.openid || "", nick = q.nickname || "";
  try {
    const b = typeof $request.body === "string" ? JSON.parse($request.body) : $request.body;
    if (b && typeof b === "object") { oid = oid || b.openid || ""; nick = nick || b.nickname || ""; }
  } catch (e) {}
  if (oid && st.openid !== oid) { st.openid = oid; changed = true; gotOpenid = true; }
  if (nick && st.nickname !== nick) { st.nickname = nick; changed = true; }
  if (!changed) return;
  save(st);
  if (gotOpenid) notify("提现 openid 已获取", "自动提现已就绪 (openid 只存本机)");
  else notify("CK 已获取", "userid " + String(st.userid).slice(0, 4) + "***" + String(st.userid).slice(-3) + "，任务中心签到/刷金币已就绪");
}

// ---- 签名请求: md5(SALT + sort(k=v) + body + SALT) ----
function req(acc, method, path, extra, body) {
  const params = {
    srcappid: "2919", clientver: "12530", clienttime: String(Date.now()),
    mid: acc.mid, uuid: acc.mid, dfid: acc.dfid, appid: "3114",
    userid: acc.userid, token: acc.token, from: "client",
  };
  if (extra) for (const k of Object.keys(extra)) params[k] = extra[k];
  const bodyStr = body ? JSON.stringify(body) : "";
  const keys = Object.keys(params).sort();
  params.signature = md5(SALT + keys.map((k) => k + "=" + params[k]).join("") + bodyStr + SALT);
  const url = HOST + path + "?" + Object.keys(params).map((k) => k + "=" + encodeURIComponent(params[k])).join("&");
  const headers = {
    "User-Agent": "IPhone-12530-WebACKGetData",
    "KG-THash": "000000010dc79eac", "KG-Rec": "1", "KG-RC": "1", "KG-RFB": "0",
    "KG-FAKE": acc.userid, "UNI-UserAgent": "iOS27.2-Phone12530-1008-0-WiFi", Accept: "*/*",
  };
  if (body) headers["Content-Type"] = "application/json";
  return new Promise((resolve) => {
    const opt = { url, headers, timeout: 15 };
    if (body) opt.body = bodyStr;
    const cb = (err, resp, data) => {
      if (err) return resolve({ http: 0, json: null, err: String(err) });
      let json = null;
      try { json = JSON.parse(data); } catch (e) {}
      resolve({ http: resp ? resp.status : 0, json, err: "" });
    };
    if (method === "POST") $httpClient.post(opt, cb); else $httpClient.get(opt, cb);
  });
}
const get = (a, p, e) => req(a, "GET", p, e, null);
const post = (a, p, b) => req(a, "POST", p, null, b);
const dataOf = (r) => (r && r.json && r.json.data) || null;
const okOf = (r) => !!(r && r.json && (r.json.errcode === 0 || r.json.status === 1));
const errOf = (r) => {
  if (!r || r.http === 0) return (r && r.err) || "无响应";
  const j = r.json || {};
  return j.error || j.errmsg || j.msg || ("errcode=" + j.errcode + " http=" + r.http);
};

async function userInfo(acc) {
  const r = await get(acc, P.userInfo, { spec: "31", h5: "1" });
  const d = dataOf(r);
  return {
    ok: okOf(r), err: errOf(r),
    balance: d && d.account ? Number(d.account.balance_coins || 0) : 0,
    cash: d && d.account ? Number(d.account.cash || 0) : 0,
    rate: (d && Number(d.coin_rmb_rate)) || 10000,
  };
}

async function applyWithdraw(acc, level, rate) {
  const coins = Number(level.coins || 0);
  const body = {
    openid: acc.openid, nickname: acc.nickname || "授权微信提现",
    total_fee: Math.round(coins / (rate || 10000) * 100), coins, channel: 3,
  };
  if (level.level_id) body.level_id = Number(level.level_id);
  if (level.type === 1) body.coin_level = -1;
  const r = await Promise.race([
    post(acc, P.wdApply, body),
    sleep(8000).then(() => ({ http: 0, json: null, err: "apply timeout" })),
  ]);
  return { ok: okOf(r), err: errOf(r) };
}
// 提现巡检整点对齐: 距下一窗口 (0/8/12/16/20) <=130s 时等到整点+80ms
async function alignWindow() {
  const now = new Date();
  for (const h of [0, 8, 12, 16, 20, 24]) {
    const t = new Date(now); t.setHours(h, 0, 0, 0);
    const wait = t - now;
    if (wait > 0) { if (wait <= 130000) await sleep(wait + 80); return; }
  }
}
async function doWithdraw(acc, bal, rate, lines) {
  const lv = await get(acc, P.wdLevels, { appver: "1000" });
  if (!okOf(lv)) { lines.push("提现档位读取失败: " + errOf(lv)); return; }
  const d = dataOf(lv) || {};
  const maxApply = Number(d.max_apply_count || 0), dayApply = Number(d.day_apply_count || 0);
  const times = (d.times || []).map((x) => Number(x.hour)).filter((h) => !isNaN(h));
  const sd = new Date((Number(d.server_time || 0) || Math.floor(Date.now() / 1000)) * 1000);
  const inWindow = !times.length || times.indexOf(sd.getHours()) > -1;
  const early = sd.getMinutes() <= CFG.windowMin;
  const stock = (d.list || []).filter((x) => x.can_apply && !x.no_stock && x.level_id)
    .sort((a, b) => (Number(a.coins) === CFG.prefer ? 0 : 1) - (Number(b.coins) === CFG.prefer ? 0 : 1)
      || Number(b.coins) - Number(a.coins));
  const afford = stock.filter((x) => bal >= Number(x.coins));
  if (!stock.length) { lines.push("提现暂无库存 (窗口 " + times.join("/") + " 点)"); return; }
  if (!CFG.withdraw) { if (afford.length) lines.push("可提现 " + afford[0].coins + " 金币 (自动提现已关)"); return; }
  if (!afford.length) { lines.push("提现余额不足: 最低档 " + stock[stock.length - 1].coins + " 金币"); return; }
  if (maxApply > 0 && dayApply >= maxApply) { lines.push("提现今日次数已用尽 (" + dayApply + "/" + maxApply + ")"); return; }
  if (inWindow && !early && !CFG.onlyWithdraw) { lines.push("提现本窗口已过前 " + CFG.windowMin + " 分钟, 下一窗口再试"); return; }
  // 非窗口有库存也试 (上游 withdrawAnytime: 服务端补货不固定, 成败服务端定)
  if (!acc.openid) { lines.push("提现缺 openid: App 内手动提现一次抓取后自动提"); return; }
  if (CFG.dry) { lines.push("提现 dry: 可提 " + afford[0].coins + " 金币, 未提交"); return; }
  for (const tier of afford) {
    const w = await applyWithdraw(acc, tier, rate);
    if (w.ok) {
      lines.push("提现 " + tier.coins + " 金币 ≈¥" + (tier.coins / rate).toFixed(2) + " 已提交" +
        (Number(tier.coins) === CFG.prefer ? " (优先档)" : ""));
      return;
    }
    const msg = String(w.err);
    if (/实名/.test(msg)) { lines.push("提现待实名认证 (App 内完成后下一窗口自动出金)"); return; }
    if (/库存|已抢|售罄|no_stock/.test(msg)) continue; // 换下一档
    lines.push("提现失败: " + msg.slice(0, 40)); return;
  }
  lines.push("提现各档库存已被抢完, 下一窗口再试");
}

async function run() {
  const acc = load();
  if (!acc.userid || !acc.token) {
    notify("还没存请求", "打开酷狗概念版任务中心/赚钱页一次抓 CK");
    return done();
  }
  const lines = [];
  const u0 = await userInfo(acc);
  if (!u0.ok) {
    notify("登录态失效", u0.err + "\n重开酷狗概念版任务中心页重抓 CK");
    return done();
  }
  if (CFG.onlyWithdraw) {
    await alignWindow();
    const u = await userInfo(acc);
    await doWithdraw(acc, u.ok ? u.balance : u0.balance, u0.rate, lines);
    notify("提现巡检", lines.join("\n"));
    return done();
  }
  // 签到 (裸签; 广告加倍票据由广告 SDK 签发, 协议侧无法构造)
  const ss = await get(acc, P.signState, {});
  const today = ((dataOf(ss) || {}).list || []).find((x) => Number(x.today) === 1);
  if (!okOf(ss)) lines.push("签到状态读取失败: " + errOf(ss));
  else if (!today) lines.push("签到: 未返回今日条目");
  else if (Number(today.state) === 1) lines.push("签到 今日已完成 (" + today.award_coins + " 金币)");
  else {
    const sg = await post(acc, P.signon, { code: String(today.code), source: "1" });
    const aw = (dataOf(sg) || {}).awards;
    lines.push(okOf(sg) ? "签到 +" + (aw ? Number(aw.coins || 0) : 0) + " 金币"
      : "签到未成功: " + String(errOf(sg)).slice(0, 40));
    await sleep(600);
  }
  // 全任务
  let doneTasks = 0, taskCoins = 0;
  const skipped = [];
  const ti = CFG.tasks ? await get(acc, P.infos, {
    with_top_cards: "1", spec: "15", channel: "12530", source: "1",
    appver: "1000", retain_task_count: "0", pagename: "netearn",
  }) : { json: { errcode: 0, data: { tasks: [] } } };
  if (!okOf(ti)) lines.push("任务列表失败: " + errOf(ti));
  else {
    for (const t of ((dataOf(ti) || {}).tasks || [])) {
      const p = t.profile || {}, s = t.state || {};
      const taskid = String(p.taskid), name = p.name || taskid;
      const max = Number(s.max_done_count || 1), doneN = Number(s.done_count || 0);
      if ((max > 0 && doneN >= max) || p.open === 0) continue;
      if (taskid === "2191") { // 免费领: 只补领进度已满的, 差广告的报数
        let need = 0, claimed = 0, coins = 0;
        for (const a of (s.award_2191_list || [])) {
          if (Number(a.finish || 0) === 1 || Number(a.award_status || 0) > 0) continue;
          const left = Math.max(0, Number(a.req_view_ad_count || 0) - Number(a.finish_view_ad_count || 0))
            + Math.max(0, Number(a.req_download_ad_count || 0) - Number(a.finish_download_ad_count || 0))
            + Math.max(0, Number(a.req_video_ad_count || 0) - Number(a.finish_video_ad_count || 0));
          if (left > 0) { need += left; continue; }
          for (const b of [{ award_id: a.id }, { gift_id: a.id }, {}]) {
            const cr = await get(acc, P.checkRisk, { taskid: "2191" });
            const tk = (cr.json || {}).tk;
            if (!tk) break;
            const r = await post(acc, P.submit, Object.assign({ actionType: "1", taskid: "2191", tk }, b));
            if (okOf(r)) { claimed++; coins += Number(a.award_coins || 0); break; }
            await sleep(300);
          }
        }
        if (claimed) { doneTasks += claimed; taskCoins += coins; lines.push("免费领补领 x" + claimed + " +" + coins + " 金币"); }
        if (need) skipped.push("惊喜好礼还差 " + need + " 次广告");
        continue;
      }
      if (taskid === "1194") continue; // 下载试玩: 外部任务, 需真实下载回调参数, 通用 submit 必回「外部任务参数错误」(上游同样无特殊处理), 静默跳过不报待完成
      if (taskid === "1105") { // 定时金币: 未到点不空打
        const info = await get(acc, P.taskInfo, { taskid: "1105" });
        const st = (dataOf(info) || {}).state || {};
        if (st.next_award_time && st.server_time && Number(st.next_award_time) > Number(st.server_time)) {
          skipped.push("定时金币还差 " + (Number(st.next_award_time) - Number(st.server_time)) + " 秒");
          continue;
        }
      }
      let got = 0, gotCoins = 0, lastErr = "";
      const remain = max > 0 ? max - doneN : 1;
      for (let i = 0; i < remain; i++) {
        const cr = await get(acc, P.checkRisk, { taskid });
        const tk = (cr.json || {}).tk;
        if (!tk) { lastErr = "check_risk 无 tk"; break; }
        const sub = await post(acc, P.submit, { actionType: "1", taskid, tk });
        if (!okOf(sub)) { lastErr = errOf(sub); break; }
        const d = dataOf(sub) || {};
        got++; gotCoins += Number((d.awards || {}).coins || (d.state || {}).coins || 0);
        await sleep(300);
      }
      if (got > 0) { doneTasks += got; taskCoins += gotCoins; }
      else if (!/外部任务/.test(lastErr)) skipped.push(name + ": " + String(lastErr).slice(0, 30)); // 外部任务需真实行为回调, 不算待完成噪音
      await sleep(600);
    }
  }
  lines.push("任务 " + doneTasks + " 次 +" + taskCoins + " 金币");
  if (skipped.length) lines.push("待完成 " + skipped.length + " 项: " + skipped.slice(0, 3).join("、") + (skipped.length > 3 ? " …" : ""));
  // 抽奖/好礼/提现历史只读巡检 (上游同为只读, 无提交接口)
  const lot = await get(acc, P.lotteryInfo, {});
  if (okOf(lot)) {
    const d = dataOf(lot) || {};
    const chance = d.chance !== undefined ? d.chance : (d.times !== undefined ? d.times : d.left_times);
    if (chance !== undefined && chance !== null) lines.push("抽奖机会 " + chance);
  }
  const gifts = await get(acc, P.giftList, {});
  if (okOf(gifts)) lines.push("好礼列表 " + (((dataOf(gifts) || {}).list || []).length) + " 项");
  // 结算 + 自动提现
  await sleep(800);
  const u1 = await userInfo(acc);
  const bal = u1.ok ? u1.balance : u0.balance;
  lines.push("金币 " + u0.balance + " → " + bal + " (" + (bal - u0.balance >= 0 ? "+" : "") + (bal - u0.balance) + ") ≈¥" + (bal / u0.rate).toFixed(2) + " 现金¥" + (u1.ok ? u1.cash : u0.cash));
  await doWithdraw(acc, bal, u0.rate, lines);
  const hist = await get(acc, P.wdHistory, { appver: "1000" });
  if (okOf(hist)) {
    const hl = (dataOf(hist) || {}).list || (dataOf(hist) || {}).history || [];
    if (hl.length) lines.push("提现历史 " + hl.length + " 条");
  }
  notify("运行完成", lines.join("\n"));
  done();
}

if (typeof $request !== "undefined" && $request && $request.url) {
  capture();
  done({});
} else {
  run().catch((e) => { notify("异常", String(e && e.message || e)); done(); });
}
