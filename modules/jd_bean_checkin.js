// 京东京豆签到 (Surge/Loon)
// 移植自 vivio325/Sign sign.py 的 signBeanAct (京豆签到 + 京东快递积分签到)。
// 凭证: 京东 App 请求 Cookie 中的 pt_pin / pt_key, 由本模块 http-request 抓取后
// 存入持久化存储 (仅本机), cron 每天 08:10 带 Cookie 调用签到接口。
// 上游用钉钉通知, 这里改为系统通知; 上游日志会打印 pt_key, 这里不打印凭证。
const JD_KEY = "jd_bean_v1";
const JD_UA = "okhttp/3.12.1;jdmall;android;version/10.3.4;build/92451;";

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
      jdNotify("CK 已获取", jdMaskPin(pt_pin) + "，每天 08:10 自动签到");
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

// ---- 京豆签到: POST api.m.jd.com/client.action?functionId=signBeanAct&appid=ld&client=apple ----
async function jdSignBean(cookie) {
  const res = await jdFetch({
    method: "POST",
    url: "https://api.m.jd.com/client.action?functionId=signBeanAct&appid=ld&client=apple",
    headers: { "User-Agent": JD_UA, "Cookie": cookie }
  });
  if (res.status !== 200) return "京豆签到失败: HTTP " + res.status;
  const j = jdJson(res.body);
  if (!j) return "京豆签到失败: 返回非 JSON";
  if (j.errorMessage) return "CK 已失效，请打开京东 App 重新抓取（" + j.errorMessage + "）";
  const data = j.data || {};
  const award = jdAwardText(data);
  if (String(data.status) === "1") {
    return award ? "签到成功: " + award : "签到成功";
  }
  // 上游逻辑: status 非 1 视为今天已签到
  return award ? "今天已签到: " + award : "今天已签到";
}

// ---- 京东快递积分签到: POST lop-proxy.jd.com/jiFenApi/signInAndGetReward (上游忽略返回) ----
async function jdExpressSign(cookie) {
  const res = await jdFetch({
    method: "POST",
    url: "https://lop-proxy.jd.com/jiFenApi/signInAndGetReward",
    headers: {
      "User-Agent": JD_UA,
      "Cookie": cookie,
      "Content-Type": "application/json",
      "AppParams": "{\"appid\":158,\"ticket_type\":\"m\"}",
      "uuid": String(Math.floor(Date.now() / 1000 * 1e13)),
      "LOP-DN": "jingcai.jd.com"
    },
    body: JSON.stringify([{ userNo: "$cooMrdGatewayUid$" }])
  });
  if (res.status !== 200) return "京东快递签到失败: HTTP " + res.status;
  const j = jdJson(res.body);
  if (j && (j.msg || j.message)) return "京东快递: " + (j.msg || j.message);
  return "京东快递签到已提交";
}

async function jdRun() {
  const st = jdLoad();
  if (!st.pt_pin || !st.pt_key) {
    jdNotify("还没存 CK", "打开京东 App 一次完成抓取，再等每天 08:10 自动签到");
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
  try {
    lines.push(await jdExpressSign(cookie));
  } catch (e) {
    lines.push("京东快递签到失败: " + (e && e.message ? e.message : e));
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
