// 中国移动 App「签到领流量/话费」自动签到 (Surge)
// 移植自 yupaiLy/cmcc-auto-checkin 的 cmcc_sign.py 核心流程:
//   抓取: 打开中国移动 App 签到页时, 拦截 appTokenLogin 请求存下票据
//   签到: SSO 登录 (优先 jwt 续期, 失效回落票据) -> 查状态 -> 签到 -> 领累计/连签奖励
// 同一文件两个入口: 有 $request 时为抓取, 否则为 cron 签到。

const BASE = "https://wx.10086.cn";
const ACTIVITY_ID = "1021122301";
const CHANNEL_ID = "P00000109876";
const ACT_URL = `${BASE}/qwhdhub/qwhdmark/${ACTIVITY_ID}?channelId=${CHANNEL_ID}`;
const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) " +
  "AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148/wkwebview " +
  "leadeon/12.5.2/CMCCIT";
const KEY_CRED = "cmcc_cred";
const KEY_JWT = "cmcc_jwt";
const KEY_COOKIE = "cmcc_cookie";

function notify(title, body) {
  $notification.post(title, "", body);
}

function http(method, url, headers, body) {
  return new Promise((resolve, reject) => {
    const opts = {
      url,
      headers: Object.assign(
        { "User-Agent": UA, "Accept-Language": "zh-CN,zh-Hans;q=0.9" },
        headers || {}
      ),
      timeout: 30,
    };
    if (body !== undefined) opts.body = body;
    $httpClient[method](opts, (error, response, data) => {
      if (error) return reject(new Error(String(error)));
      resolve({ status: response.status, headers: response.headers || {}, body: data || "" });
    });
  });
}

function parseJSON(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

// ---------------- 抓取票据 ----------------
function capture() {
  try {
    // 备用抓取: App 会话缓存时不走 appTokenLogin, 直接存签到页请求的会话 Cookie
    if (/\/qwhdhub\/api\/mark\//.test($request.url)) {
      const h = $request.headers || {};
      const cookie = h.Cookie || h.cookie || "";
      const m = cookie.match(/([A-Za-z0-9_]*SESSION_TOKEN)=([^;\s]+)/);
      if (m) {
        const val = `${m[1]}=${m[2]}`;
        const old = $persistentStore.read(KEY_COOKIE);
        $persistentStore.write(val, KEY_COOKIE);
        if (old !== val) notify("中国移动签到", "获取会话 Cookie: 成功 (备用抓取)");
      }
      $done({});
      return;
    }
    const data = parseJSON($request.body || "");
    // token 为空是 jwt 续期请求 (含本脚本自己的), 不覆盖已存票据
    if (data && data.token) {
      const cred = {
        token: data.token,
        provinceCode: data.provinceCode || "",
        cityCode: data.cityCode || "",
        userCheckId: data.userCheckId || "",
        carrierOperator: data.carrierOperator || "002",
        appVersionCode: data.appVersionCode || "12.5.2",
      };
      const old = parseJSON($persistentStore.read(KEY_CRED) || "");
      $persistentStore.write(JSON.stringify(cred), KEY_CRED);
      if (!old || old.token !== cred.token) {
        notify("中国移动签到", "获取票据: 成功, 之后每天自动签到");
      }
    }
  } catch (e) {
    console.log("cmcc capture error: " + e);
  }
  $done({});
}

// ---------------- 签到 ----------------
function apiHeaders(referer, cookie) {
  return {
    Accept: "*/*",
    "Content-Type": "application/json;charset=UTF-8",
    Origin: BASE,
    Referer: referer,
    "login-check": "1",
    "X-Requested-With": "XMLHttpRequest",
    Cookie: cookie,
  };
}

function extractSessionCookie(headers) {
  let raw = headers["Set-Cookie"] || headers["set-cookie"] || "";
  if (Array.isArray(raw)) raw = raw.join("\n");
  const m = raw.match(/([A-Za-z0-9_]*SESSION_TOKEN)=([^;,\s]+)/);
  return m ? `${m[1]}=${m[2]}` : "";
}

async function exchangeSession(cred) {
  // ① 登录中转页, 提取一次性 sid
  const loginPage = await http(
    "get",
    `${BASE}/qwhdsso/login?dlwmh=true&actUrl=${encodeURIComponent(ACT_URL)}`
  );
  const m = loginPage.body.match(/loginPath\s*=\s*'([^']+)'/);
  if (!m) throw new Error("登录页未返回 sid, SSO 入口可能已变更");
  const loginUrl = BASE + "/qwhdsso" + m[1];

  const baseBody = {
    provinceCode: cred.provinceCode,
    cityCode: cred.cityCode,
    userCheckId: cred.userCheckId,
    carrierOperator: cred.carrierOperator,
    appVersionCode: cred.appVersionCode,
    took: 120 + Math.floor(Math.random() * 780),
  };
  const postLogin = async (extra) => {
    const r = await http(
      "post",
      loginUrl,
      { "Content-Type": "application/json;charset=UTF-8" },
      JSON.stringify(Object.assign({}, baseBody, extra))
    );
    return parseJSON(r.body) || {};
  };

  // ② 优先用缓存 jwt 续期, 失效回落票据引导
  let resp = null;
  const cachedJwt = $persistentStore.read(KEY_JWT);
  if (cachedJwt) {
    const cand = await postLogin({ jwtToken: cachedJwt, token: "" });
    if (cand.code === "SUCCESS") resp = cand;
  }
  if (!resp) {
    resp = await postLogin({ jwtToken: null, token: cred.token });
    if (resp.code !== "SUCCESS") {
      throw new Error(
        `appTokenLogin 失败: ${resp.code} ${resp.msg || ""} —— 票据可能已过期, 请打开中国移动 App 签到页重新抓取`
      );
    }
  }
  const data = resp.data || {};
  if (data.jwt) $persistentStore.write(data.jwt, KEY_JWT);
  if (!data.url || !data.url.startsWith(BASE + "/")) {
    throw new Error("登录响应未返回活动页地址");
  }

  // ③ 访问带 token 的活动页, 取会话 cookie
  const page = await http("get", data.url);
  const cookie = extractSessionCookie(page.headers);
  if (!cookie) throw new Error("未取得活动会话令牌, 会话兑换失败");
  return { referer: data.url, cookie };
}

async function apiPost(path, referer, cookie, body) {
  const r = await http(
    "post",
    BASE + path,
    apiHeaders(referer, cookie),
    JSON.stringify(body || {})
  );
  return parseJSON(r.body) || {};
}

async function queryStatus(referer, cookie) {
  const resp = await apiPost("/qwhdhub/api/mark/mark31/markstatus", referer, cookie, {});
  if (resp.code !== "SUCCESS") {
    throw new Error(`markstatus 失败: ${resp.code} ${resp.msg || ""}`);
  }
  return resp.data || {};
}

function parsePrize(result) {
  const prize = (result.data || {}).markPrize;
  if (!prize) return "";
  const parts = [prize.name || ""];
  if (prize.prizeValue) {
    parts.push(`${prize.prizeValue}${prize.prizeCategory === "FLOW" ? "MB" : "元"}`);
  }
  return parts.filter(Boolean).join(" ");
}

async function claimAwards(referer, cookie, statusData) {
  const names = {};
  const pools = [
    statusData.taskAwardChance || [],
    statusData.accumulateTaskInfo || [],
    statusData.myTaskInfo || [],
  ];
  for (const pool of pools) {
    for (const t of pool) {
      if (!t.id || names[t.id]) continue;
      const name =
        (t.prize && t.prize.name) || t.lotteryText || t.prizeAlertText || "";
      if (name) names[t.id] = name;
    }
  }
  const lines = [];
  for (const task of statusData.taskAwardChance || []) {
    if (!task.id) continue;
    const label =
      `任务${task.id}` +
      (task.taskType === "accumulate" && task.num ? `（累计${task.num}签` : "（") +
      (names[task.id] ? `${task.taskType === "accumulate" && task.num ? "·" : ""}${names[task.id]}` : "") +
      (task.taskType === "accumulate" && task.num || names[task.id] ? "）" : "");
    const resp = await apiPost(
      `/qwhdhub/api/mark/mark31/taskAward/${task.id}`,
      referer,
      cookie,
      {}
    );
    const data = resp.data || {};
    if (data.prizeName) {
      const unit = { FLOW: "MB", FEE: "元" }[data.prizeCategory] || "";
      const amount = data.prizeValue ? `（${data.prizeValue}${unit}）` : "";
      lines.push(`[领奖] ${label} 领到: ${data.prizeName}${amount}`);
    } else {
      lines.push(`[领奖] ${label}: ${resp.status || resp.code || "?"} ${resp.msg || ""}`);
    }
  }
  return lines;
}

async function checkin() {
  const cred = parseJSON($persistentStore.read(KEY_CRED) || "");
  const savedCookie = $persistentStore.read(KEY_COOKIE);
  if ((!cred || !cred.token) && !savedCookie) {
    notify("中国移动签到", "尚未抓取票据, 请打开中国移动 App 进入「签到领流量」页面一次");
    return;
  }
  const now = new Date();
  const today =
    `${now.getFullYear()}` +
    `${String(now.getMonth() + 1).padStart(2, "0")}` +
    `${String(now.getDate()).padStart(2, "0")}`;

  // 会话异常时重建重试一次 (与原脚本一致)
  let session, statusData;
  // 先试备用抓取的会话 Cookie, 失效再走票据兑换
  if (savedCookie) {
    try {
      session = { referer: ACT_URL, cookie: savedCookie };
      statusData = await queryStatus(session.referer, session.cookie);
    } catch (e) {
      session = null;
    }
  }
  if (!session) {
    if (!cred || !cred.token) throw new Error("会话 Cookie 已失效且无票据, 请打开签到页重新抓取");
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        session = await exchangeSession(cred);
        statusData = await queryStatus(session.referer, session.cookie);
        break;
      } catch (e) {
        if (attempt === 2) throw e;
      }
    }
  }
  const { referer, cookie } = session;

  let acc = (statusData.userinfo || {}).accumulateTimes ?? "?";
  const signedToday = (statusData.markstatus || []).some(
    (d) => d.date === today && d.status === "1"
  );
  const lines = [];
  if (signedToday) {
    lines.push(`今日已签到（累计 ${acc} 天）`);
  } else {
    const result = await apiPost("/qwhdhub/api/mark/mark31/domark", referer, cookie, {
      date: today,
    });
    if (
      result.code === "SUCCESS" ||
      (result.msg || "").includes("已签") ||
      result.status === "HAVE_MARKED"
    ) {
      try {
        const fresh = await queryStatus(referer, cookie);
        acc = (fresh.userinfo || {}).accumulateTimes ?? acc;
        statusData = fresh;
      } catch (e) {}
      if (result.status === "HAVE_MARKED") {
        lines.push(`今日已签到过（服务端幂等），累计 ${acc} 天`);
      } else {
        lines.push(`签到成功！累计 ${acc} 天`);
        const prize = parsePrize(result);
        if (prize) lines.push(`获得奖品: ${prize}`);
        else if (result.status === "PRIZE_NO_CONFIG")
          lines.push("今日无单日奖品（累计/连签奖励见领奖结果）");
      }
    } else {
      throw new Error(`签到失败: ${result.code} / ${result.status || ""} / ${result.msg || ""}`);
    }
  }

  try {
    const latest = await queryStatus(referer, cookie);
    if ((latest.taskAwardChance || []).length) {
      lines.push(...(await claimAwards(referer, cookie, latest)));
    }
  } catch (e) {
    lines.push(`[领奖] 尝试失败: ${e.message}`);
  }

  notify("中国移动签到", lines.join("\n"));
}

if (typeof $request !== "undefined") {
  capture();
} else {
  // 随机延迟 0~45 秒防风控 (原脚本 --delay 的等价做法)
  setTimeout(() => {
    checkin()
      .catch((e) => notify("中国移动签到失败", e.message || String(e)))
      .finally(() => $done({}));
  }, Math.floor(Math.random() * 45000));
}
