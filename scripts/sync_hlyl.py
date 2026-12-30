#!/usr/bin/env python3
"""活力伊利签到: 每小时拉 ZenmoFeiShi 上游 hlyl.js 套 Surge/Loon 适配层。失败保留旧文件。"""
import sys, urllib.request
URL="https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/hlyl.js"
SHIM='''// 活力伊利签到 (Surge/Loon 适配版)
// 原脚本: ZenmoFeiShi/Qx hlyl.js, 业务逻辑原样保留,
// 仅加适配层把 QX API ($prefs/$notify/$task.fetch) 映射到 Surge/Loon。
// 由 scripts/sync_hlyl.py 随上游自动更新, 请勿手改。
const $prefs = {
  valueForKey: k => $persistentStore.read(k),
  setValueForKey: (v, k) => $persistentStore.write(v, k),
  removeValueForKey: k => $persistentStore.write(null, k)
};
const $notify = (t, s, b) => $notification.post(t, s || "", b || "");
const $task = {
  fetch: o => new Promise((resolve, reject) => {
    const method = (o.method || "GET").toLowerCase();
    $httpClient[method]({url: o.url, headers: o.headers || {}, body: o.body}, (err, resp, data) => {
      if (err) reject(err);
      else resolve({statusCode: resp.status, headers: resp.headers, body: data});
    });
  })
};

'''
EXTRA='''
// ---- 合并 yang7758258 yili_daily.js 的 0 元抽奖 (签到仍用 ZenmoFeiShi 版) ----
const HLYL_LOTTERY_ACT = "2115990186556080130";
function hlylB64(s) {
    try { return decodeURIComponent(escape(atob(s))); }
    catch (e) { try { return atob(s); } catch (e2) { return ""; } }
}
function hlylParseEnvelope(text) {
    let t = String(text || "").trim();
    if (!t) return null;
    if (t.charAt(0) !== "{") {
        const dec = hlylB64(t).trim();
        if (dec.charAt(0) === "{") t = dec;
    }
    try { return JSON.parse(t); } catch (e) { return null; }
}
async function hlylLotteryFetch(st, path) {
    const q = path.indexOf("?");
    const p = q === -1 ? path : path.slice(0, q);
    const qs = q === -1 ? "" : path.slice(q);
    const segs = p.split("/").filter(Boolean);
    const cands = [path];
    if (segs.length > 1) {
        cands.push("/" + segs.slice(0, -1).join("/") + "//" + segs[segs.length - 1] + qs);
        cands.push("/" + segs[0] + "//" + segs.slice(1).join("/") + qs);
    }
    let last = null;
    for (let i = 0; i < cands.length; i++) {
        const res = await $task.fetch({
            url: HLYL_API + cands[i], method: "GET",
            headers: {
                "content-type": "application/json",
                "tenant-id": String(st.tenantId || HLYL_TENANT),
                "access-token": String(st.token || ""),
                "scene": "1256", "xweb_xhr": "1",
                "User-Agent": st.ua || HLYL_DEFAULT_UA,
                "Referer": "https://servicewechat.com/" + HLYL_APPID + "/928/page-frame.html"
            }
        });
        if (Number(res.statusCode) === 403) { last = new Error("WAF 403"); continue; }
        const j = hlylParseEnvelope(res.body);
        if (j) return j;
        last = new Error("HTTP " + res.statusCode);
    }
    throw last || new Error("抽奖请求失败");
}
async function hlylLottery(st) {
    try {
        const dj = await hlylLotteryFetch(st, "/upgrade/lottery/detail?activityId=" + HLYL_LOTTERY_ACT);
        if (!dj || dj.status !== true) {
            return "抽奖：活动读取失败" + ((dj && dj.error && dj.error.msg) ? "（" + dj.error.msg + "）" : "");
        }
        const d = dj.data || {};
        const left = Number(d.luckyDrawNumber || 0);
        if (left <= 0) return "抽奖：今日无次数";
        const awardMap = {};
        (d.awardsVo || []).forEach(function (a) { if (a) awardMap[String(a.id)] = a.name; });
        const limit = Math.min(left, 5);
        const prizes = [];
        let note = "";
        for (let i = 0; i < limit; i++) {
            if (i > 0) await hlylSleep(1200 + Math.floor(Math.random() * 1200));
            const rj = await hlylLotteryFetch(st, "/upgrade/lottery/luckDraw?activityId=" + HLYL_LOTTERY_ACT + "&yidunSdkToken=");
            if (rj && rj.status === true) {
                const pz = rj.data || {};
                prizes.push(pz.name || pz.prizeName || awardMap[String(pz.id || "")] || ("奖品" + (pz.id || "?")));
            } else {
                const e = (rj && rj.error) || {};
                note = e.code === 409 || e.code === 410 ? "次数已用完"
                    : e.code === 429 ? "风控限流"
                    : String(e.msg || "抽奖失败");
                break;
            }
        }
        let s = "抽奖：" + (prizes.length ? prizes.length + " 次 " + prizes.join(" / ") : "0 次");
        if (note) s += "（" + note + "）";
        return s;
    } catch (e) {
        return "抽奖：" + hlylSafeText(e, st.token);
    }
}

'''
src=urllib.request.urlopen(URL,timeout=60).read().decode()
if 'hlyl' not in src.lower() or '$prefs' not in src: sys.exit('upstream looks wrong')
body=src[src.index('*/')+2:].lstrip('\n')
anchor='hlylNotify(sub, lines.join("\\n"));'
if anchor not in body or 'typeof $response' not in body:
    sys.exit('upstream structure changed, lottery merge anchor missing')
body=body.replace(anchor,
    'try { const lot = await hlylLottery(st); if (lot) lines.push(lot); } catch (e) {}\n        '+anchor, 1)
body=body.replace('\nif (typeof $response', '\n'+EXTRA+'if (typeof $response', 1)
open('modules/hlyl_checkin.js','w').write(SHIM+body)
print('hlyl synced')
