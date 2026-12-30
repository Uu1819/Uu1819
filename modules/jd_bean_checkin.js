// 京东京豆签到 (Surge/Loon)
// 接口 signBeanAct 本身未下线、无需 h5st (993052100-sketch/jd-qinglong 2026-10 实测可用)。
// 2026-12-30 排查: 旧版移植时丢了 body 与 clientVersion/uuid 等参数, 且 UA 是安卓
// okhttp 却传 client=apple, 指纹不一致被风控软限流, 任何时间都回「当前签到人数较多」
// (VH304/TI120 类), 不是真限流。现按实测口径: 先 signBeanIndex 查状态, 再
// signBeanAct 提交, body={flag:cp_sign,version:2,channel:签到领京豆} 表单提交;
// 被限流时再试旧 fp body 的 GET 口径兜底。京东快递接口 2026-12-29 返回 404, 已移除。
// 凭证: 京东 App 请求 Cookie 中的 pt_pin / pt_key, 由本模块 http-request 抓取后
// 存入持久化存储 (仅本机), cron 每天 06:10 带 Cookie 调用签到接口。不打印凭证。
const JD_KEY = "jd_bean_v1";
const JD_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1";

let jdDoneCalled = false;
function jdDone(v) {
  if (jdDoneCalled) return;
  jdDoneCalled = true;
  if (typeof $done !== "function") return;
  if (v !== undefined) $done(v);
  else $done();
}

function jdLoad() {
  try {
    const raw = $persistentStore.read(JD_KEY);
    const o = raw ? JSON.parse(raw) : {};
    return (o && typeof o === "object") ? o : {};
  } catch (e) {
    return {};
  }
}

function jdSave(st) {
  try {
    $persistentStore.write(JSON.stringify({
      pt_pin: st.pt_pin || "",
      pt_key: st.pt_key || "",
      capturedAt: st.capturedAt || 0
    }), JD_KEY);
  } catch (e) {}
}

function jdNotify(sub, body) {
  try { $notification.post("京东京豆签到", sub || "", body || ""); } catch (e) {}
}

function jdHdr(headers, name) {
  const h = headers || {};
  const target = String(name).toLowerCase();
  for (const k of Object.keys(h)) {
    if (String(k).toLowerCase() === target) return String(h[k] == null ? "" : h[k]);
  }
  return "";
}

function jdCookieVal(cookie, name) {
  const parts = String(cookie || "").split(";");
  for (const p of parts) {
    const i = p.indexOf("=");
    if (i < 0) continue;
    if (p.slice(0, i).trim() === name) return p.slice(i + 1).trim();
  }
  return "";
}

function jdMaskPin(pin) {
  let s = String(pin || "");
  try { s = decodeURIComponent(s); } catch (e) {}
  if (s.length <= 4) return s;
  return s.slice(0, 3) + "***" + s.slice(-2);
}

// ---- 凭证抓取 (http-request) ----
function jdCapture() {
  const cookie = jdHdr($request.headers, "Cookie");
  const pt_pin = jdCookieVal(cookie, "pt_pin");
  const pt_key = jdCookieVal(cookie, "pt_key");
  if (pt_pin && pt_key) {
    const old = jdLoad();
    const changed = old.pt_pin !== pt_pin || old.pt_key !== pt_key;
    if (changed) {
      jdSave({ pt_pin, pt_key, capturedAt: Date.now() });
      jdNotify("CK 已获取", jdMaskPin(pt_pin) + "，每天 06:10 自动签到");
      console.log("[京东京豆] CK 已更新 " + jdMaskPin(pt_pin));
    }
  }
  jdDone({});
}

// ---- 请求 ----
function jdFetch(opts) {
  return new Promise((resolve, reject) => {
    const method = (opts.method || "GET").toLowerCase();
    $httpClient[method](
      { url: opts.url, headers: opts.headers || {}, body: opts.body },
      (err, resp, data) => {
        if (err) reject(err);
        else resolve({ status: resp ? resp.status : 0, headers: resp ? resp.headers : {}, body: data || "" });
      }
    );
  });
}

function jdJson(text) {
  try { return JSON.parse(text || ""); } catch (e) { return null; }
}

// 从签到返回里提取奖励文案 (字段随活动变化, 防御式解析, 取不到不编造)
function jdAwardText(data) {
  if (!data || typeof data !== "object") return "";
  const out = [];
  const keys = ["newUserAward", "dailyAward", "continuityAward", "totalAward"];
  for (const k of keys) {
    const a = data[k];
    if (!a || typeof a !== "object") continue;
    let t = a.title || "";
    const bean = a.beanAward && (a.beanAward.beanCount != null ? a.beanAward.beanCount : a.beanAward.count);
    if (bean != null && String(t).indexOf(String(bean)) < 0) t = (t ? t + " " : "") + bean + "京豆";
    if (t) out.push(String(t));
  }
  return out.join("；");
}

// ---- 京豆签到 ----
function jdUuid() {
  let s = "";
  const hex = "0123456789abcdef";
  for (let i = 0; i < 16; i++) s += hex[Math.floor(Math.random() * 16)];
  return s;
}

function jdIsThrottled(j) {
  const ec = String((j && j.errorCode) || "");
  const msg = String((j && j.errorMessage) || "");
  return ec === "VH304" || ec === "TI120" || /人数较多|稍晚|频繁|限流|火爆/.test(msg);
}

function jdErrText(j) {
  const msg = (j && (j.errorMessage || j.message || j.echo)) || "未知错误";
  const ec = j && j.errorCode ? "(" + j.errorCode + ")" : "";
  return msg + ec;
}

// 实测口径 (2026-10): 表单 body + 完整 client 参数
async function jdApi(cookie, functionId, bodyObj) {
  const ts = String(Date.now());
  const url = "https://api.m.jd.com/client.action?functionId=" + functionId +
    "&appid=ld&client=android&clientVersion=11.0.0&networkType=wifi&osVersion=31" +
    "&uuid=" + jdUuid() + "&timestamp=" + ts;
  const res = await jdFetch({
    method: "POST",
    url: url,
    headers: {
      "User-Agent": JD_UA,
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      "Accept": "*/*",
      "Referer": "https://h5.m.jd.com/",
      "Origin": "https://h5.m.jd.com",
      "Cookie": cookie
    },
    body: "body=" + encodeURIComponent(JSON.stringify(bodyObj)) + "&build=167728"
  });
  if (res.status !== 200) return { _http: res.status };
  return jdJson(res.body) || { _raw: true };
}

// 旧口径兜底: fp body 走 GET, client=apple + uuid/openudid
async function jdSignBeanLegacy(cookie) {
  const body = { fp: "-1", shshshfp: "-1", shshshfpa: "-1", referUrl: "-1", userAgent: "-1", jda: "-1", rnVersion: "3.9" };
  const uuid = jdUuid() + jdUuid();
  const url = "https://api.m.jd.com/client.action?functionId=signBeanAct&body=" +
    encodeURIComponent(JSON.stringify(body)) +
    "&appid=ld&client=apple&clientVersion=10.2.0&networkType=wifi&uuid=" + uuid + "&openudid=" + uuid;
  const res = await jdFetch({ method: "GET", url: url, headers: { "User-Agent": JD_UA, "Cookie": cookie } });
  if (res.status !== 200) return { _http: res.status };
  return jdJson(res.body) || { _raw: true };
}

function jdResultText(j) {
  if (!j) return null;
  if (j._http) return "京豆签到失败: HTTP " + j._http;
  if (j._raw) return "京豆签到失败: 返回非 JSON";
  if (j.errorMessage || j.errorCode) return null; // 交给上层判限流/失效
  const data = j.data || {};
  const award = jdAwardText(data);
  if (String(data.status) === "1" || j.success || String(j.code) === "0") {
    const num = data.beanNum != null ? data.beanNum + "京豆" : "";
    const t = award || num || data.message || "";
    return t ? "签到成功: " + t : "签到成功";
  }
  return award ? "今天已签到: " + award : "今天已签到";
}

async function jdSignBean(cookie) {
  const bodyObj = { flag: "cp_sign", version: 2, channel: "签到领京豆" };
  await jdApi(cookie, "signBeanIndex", bodyObj).catch(() => null); // 先查状态, 与实测流程一致
  await new Promise(r => setTimeout(r, 2000 + Math.floor(Math.random() * 2000)));
  let j = await jdApi(cookie, "signBeanAct", bodyObj);
  let text = jdResultText(j);
  if (text) return text;
  if (jdIsThrottled(j)) {
    // 软限流: 等一会儿换旧口径再试一次, 不再同口径硬重试
    await new Promise(r => setTimeout(r, 30000));
    j = await jdSignBeanLegacy(cookie);
    text = jdResultText(j);
    if (text) return text;
    if (jdIsThrottled(j)) {
      return "京豆签到被风控软限流，今天没签上（" + jdErrText(j) + "），CK 没问题；若天天如此多半是账号/IP 被风控，手动在 App 签几天再看";
    }
  }
  if (j && (j.errorMessage || j.errorCode)) {
    return "CK 可能已失效，请打开京东 App 重新抓取（" + jdErrText(j) + "）";
  }
  return "京豆签到失败: " + jdErrText(j);
}

async function jdRun() {
  const st = jdLoad();
  if (!st.pt_pin || !st.pt_key) {
    jdNotify("还没存 CK", "打开京东 App 一次完成抓取，再等每天 06:10 自动签到");
    jdDone();
    return;
  }
  const cookie = "pt_key=" + st.pt_key + "; pt_pin=" + st.pt_pin + ";";
  const lines = [];
  try {
    lines.push(await jdSignBean(cookie));
  } catch (e) {
    lines.push("京豆签到失败: " + (e && e.message ? e.message : e));
  }
  const body = lines.join("\n");
  console.log("[京东京豆] " + jdMaskPin(st.pt_pin) + "\n" + body);
  jdNotify(jdMaskPin(st.pt_pin), body);
  jdDone();
}

if (typeof $request !== "undefined" && $request && $request.headers) {
  jdCapture();
} else {
  jdRun().catch(e => {
    jdNotify("运行异常", String(e && e.message ? e.message : e));
    jdDone();
  });
}
