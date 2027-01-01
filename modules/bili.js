// B站签到 (镜像版)
// 原脚本: zhangxuanyu2019/adblock-all bili.js, 由 scripts/sync_bili.py 每小时同步。
// 本地补丁: 去掉抓取时的调试日志 (Cookie 长度/字段有无)。请勿手改。
const KEY = "bili_cookie";
const COIN_TARGET = 1;
const COIN_KEEP = 10;
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const isQX = typeof $task !== "undefined";
const read = k => isQX ? $prefs.valueForKey(k) : $persistentStore.read(k);
const write = (v, k) => isQX ? $prefs.setValueForKey(v, k) : $persistentStore.write(v, k);
const notify = (t, s, b) => isQX ? $notify(t, s, b) : $notification.post(t, s, b);
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
if (typeof $request !== "undefined") {
  const h = $request.headers;
  const c = Object.keys(h).filter(k => k.toLowerCase() === "cookie").map(k => h[k]).join("; ");
  const hasSess = c.includes("SESSDATA=");
  const hasCsrf = c.includes("bili_jct=");
  if (hasSess && hasCsrf) { write(c, KEY); notify("B站", "", "Cookie 获取成功"); }
  else notify("B站", "未抓到登录信息", `SESSDATA:${hasSess} bili_jct:${hasCsrf}`);
  $done({});
} else {
  main().catch(e => notify("B站签到", "出错", String(e.message || e.error || e))).finally(() => $done());
}
function send(opt) {
  if (isQX) {
    opt.method = opt.body ? "POST" : "GET";
    return $task.fetch(opt).then(r => ({ status: r.statusCode, data: r.body }));
  }
  opt["auto-cookie"] = false;
  return new Promise((resolve, reject) => {
    $httpClient[opt.body ? "post" : "get"](opt, (err, resp, data) =>
      err ? reject(new Error(err)) : resolve({ status: resp.status, data }));
  });
}
async function main() {
  const cookie = read(KEY);
  if (!cookie) throw new Error("请先获取 Cookie");
  const csrf = cookie.match(/bili_jct=([^;]+)/)[1];
  const req = async (url, body) => {
    const r = await send({ url, body, headers: { Cookie: cookie, "User-Agent": UA, Referer: "https://www.bilibili.com/", Origin: "https://www.bilibili.com", "Content-Type": "application/x-www-form-urlencoded" } });
    try { return JSON.parse(r.data); }
    catch (e) { const path = url.split(".com")[1].split("?")[0]; throw new Error(`${path} 返回异常，状态码 ${r.status}`); }
  };
  const API = "https://api.bilibili.com";
  const show = j => j.code === 0 ? "成功" : (j.message || j.code);
  const nav = await req(`${API}/x/web-interface/nav`);
  if (!nav.data || !nav.data.isLogin) throw new Error("Cookie 失效");
  const pop = await req(`${API}/x/web-interface/popular?ps=30`);
  if (pop.code !== 0) throw new Error(`热门列表：${show(pop)}`);
  const list = pop.data.list;
  const bvid = list[0].bvid;
  const watch = await req(`${API}/x/click-interface/web/heartbeat`, `bvid=${bvid}&played_time=30&csrf=${csrf}`);
  const share = await req(`${API}/x/web-interface/share/add`, `bvid=${bvid}&csrf=${csrf}`);
  const today = await req(`${API}/x/web-interface/coin/today/exp`);
  if (today.code !== 0) throw new Error(`查询今日投币：${show(today)}`);
  const need = Math.max(0, Math.min(COIN_TARGET - Math.floor(today.data / 10), Math.floor(nav.data.money - COIN_KEEP)));
  let done = 0, err = "";
  for (const v of list) {
    if (done >= need) break;
    const r = await req(`${API}/x/web-interface/coin/add`, `bvid=${v.bvid}&multiply=1&select_like=0&csrf=${csrf}`);
    if (r.code === 0) done++;
    else if (r.code !== 34005) { err = show(r); break; }
    await sleep(2000);
  }
  await sleep(5000);
  const reward = (await req(`${API}/x/member/web/exp/reward`)).data;
  const coinExp = (await req(`${API}/x/web-interface/coin/today/exp`)).data;
  const lv = (await req(`${API}/x/web-interface/nav`)).data.level_info;
  const loginExp = reward.login ? 5 : 0;
  const watchExp = reward.watch ? 5 : 0;
  const shareExp = reward.share ? 5 : 0;
  const total = loginExp + watchExp + shareExp + coinExp;
  const next = lv.current_level >= 6 ? "已满级" : `距下一级还差 ${lv.next_exp - lv.current_exp}`;
  notify("B站签到", `${nav.data.uname}  今日经验 +${total}`,
    `登录 +${loginExp}｜观看 +${watchExp}（${show(watch)}）\n` +
    `分享 +${shareExp}（${show(share)}）\n` +
    `投币 +${coinExp}（本次投 ${done} 个）${err}\n` +
    `总经验 ${lv.current_exp}（Lv${lv.current_level}），${next}`);
}
