// 达美乐分享+抽奖 (Surge/Loon)
// 移植自 666fy666/WebMoniter dml_checkin.py (活动 bulgogi)
// 多账号: 每微信号各抓一个 openid 去重存列表, cron 逐个跑
// 抓取: 微信打开达美乐公众号有奖游戏, 手动分享/玩一次, 捕获 openid 与活动 ID
// 活动约两月一换, 换期后手动玩一次重抓即可更新活动/分数
const KEY = "dml_state_v1";
const DEFAULT_ACTIVITY = "bulgogi";
const DEFAULT_SCORE = "d8XtWSEx0zRy%2BxdeJriXZeoTek6ZVZdadlxdTFiN9yrxt%2BSIax0%2BRccbkObBZsisYFTquPg%2FG2cnGPBlGV2f32C6D5q3FFhgvcfJP9cKg%2BXs6l7J%2BEcahicPml%2BZWp3P4o1pOQvNdDUTQgtO6NGY0iijZ%2FLAmITy5EJU8dAc1EnbvhOYG36Qg1Ji4GDRoxAfRgmELvpLM6JSFlCEKG2C2s%2BJCevOJo7kwsLJCvwbVgeewhKSAyCZYnJQ4anmPgvrv6iUIiFQP%2Bj6%2B5p1VETe5xfawQ4FQ4w0mttXP0%2BhX39n1dzDrfcSkYkUaWPkIFlHAX7QPT3IgG6MhIKCvB%2BUcw%3D%3D";
const DEFAULT_TEMPID = "16408240716151126162";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.49 NetType/WIFI Language/zh_CN";

function load() { try { return JSON.parse($persistentStore.read(KEY) || "{}"); } catch (e) { return {}; } }
function save(s) { $persistentStore.write(JSON.stringify(s), KEY); }
function notify(b) { $notification.post("达美乐抽奖", "", b); }
function field(body, name) {
  const m = String(body || "").match(new RegExp("(?:^|&)" + name + "=([^&]*)"));
  return m ? m[1] : "";
}

function accounts(st){ if(!Array.isArray(st.accounts))st.accounts=[]; if(st.openid&&!st.accounts.some(a=>a.openid===st.openid))st.accounts.push({openid:st.openid,activity:st.activity,score:st.score,tempId:st.tempId}); delete st.openid; return st.accounts; }
function mask(id){ return "…"+String(id).slice(-4); }
if (typeof $request !== "undefined") {
  const url = $request.url || "";
  const body = $request.body || "";
  const act = (url.match(/game\.dominos\.com\.cn\/([^\/]+)\/game\//) || [])[1] || "";
  const openid = field(body, "openid");
  if (openid) {
    const st = load(); const list = accounts(st);
    let acc = list.find(a => a.openid === openid); const isNew = !acc;
    if (!acc) { acc = { openid }; list.push(acc); }
    const actChanged = act && acc.activity !== act;
    if (act) acc.activity = act;
    const score = field(body, "score"); const tempId = field(body, "tempId");
    if (score) acc.score = score;
    if (tempId) acc.tempId = tempId;
    st.updatedAt = Date.now(); save(st);
    if (isNew) notify("openid 已获取 " + mask(openid) + "，共 " + list.length + " 个账号，活动 " + (acc.activity || DEFAULT_ACTIVITY));
    else if (actChanged) notify("活动已更新 " + mask(openid) + "：" + act);
  }
  $done({});
} else {
  (async () => {
    const st = load(); const list = accounts(st);
    if (!list.length) { notify("还没抓到 openid：微信打开达美乐有奖游戏手动分享/玩一次"); $done(); return; }
    save(st);
    const headers = { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", "Referer": "https://servicewechat.com/wx887bf6ad752ca2f2/63/page-frame.html" };
    const post = (act, path, body) => new Promise(res => {
      $httpClient.post({ url: "https://game.dominos.com.cn/" + act + "/game/" + path, headers, body }, (err, resp, data) => {
        if (err) return res(null);
        try { res(JSON.parse(data)); } catch (e) { res(null); }
      });
    });
    const out = [];
    for (let idx = 0; idx < list.length; idx++) {
    const acc = list[idx]; const act = acc.activity || DEFAULT_ACTIVITY;
    const msgs = [];
    const share = await post(act, "sharingDone", "openid=" + acc.openid + "&from=1&target=0");
    if (!share) msgs.push("分享请求失败");
    else if (share.errorMessage === "今日分享已用完，请明日再来") msgs.push("分享已达上限");
    else if (share.statusCode === 0) msgs.push("分享成功");
    else msgs.push("分享失败: " + (share.errorMessage || share.statusCode));
    const gameBody = "openid=" + acc.openid + "&score=" + (acc.score || DEFAULT_SCORE) + "&tempId=" + (acc.tempId || DEFAULT_TEMPID);
    let done = false;
    for (let i = 0; i < 3 && !done; i++) {
      const g = await post(act, "gameDone", gameBody);
      if (!g) continue;
      done = true;
      if (g.statusCode === 0) {
        const prize = (g.content && g.content.name) || "";
        msgs.push(prize ? "抽奖: " + prize : "抽奖完成");
      } else msgs.push("抽奖失败: " + (g.errorMessage || g.statusCode) + "（活动可能已换期，手动玩一次重抓）");
    }
    if (!done) msgs.push("抽奖请求失败");
    out.push("账号" + (idx + 1) + " " + mask(acc.openid) + ": " + msgs.join("；"));
    }
    notify(out.join("\n"));
    $done();
  })();
}
