// 鸿星尔克官方会员中心小程序自动签到 (Surge)
// 抓取: 打开微信鸿星尔克小程序时, 从 hope.demogic.com 请求中保存有效 memberId
// 签到: 每天用当前北京时间、随机数和 memberId 现算 MD5 sign 后提交
// 同一文件两个入口: 有 $request 时为抓取, 否则为 cron 签到。
// 接口模型参考 yuhuohua/jb 的 hxek.js 与 smallfawn/QLScriptPublic 的 wxapp/hxek.js。

const APP_ID = "wxa1f1fa3785a47c7d";
const ENTERPRISE_ID = "ff8080817d9fbda8017dc20674f47fb6";
const SECRET = "damogic8888";
const SIGN_URL = "https://hope.demogic.com/gic-wx-app/member_sign.json";
const KEY_MEMBER_ID = "erke_member_id";
const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) " +
  "AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 " +
  "MicroMessenger/8.0.64(0x1800402c) NetType/WIFI Language/zh_CN MiniProgramEnv/iOS";

function notify(title, body) {
  $notification.post(title, "", body);
}

function validMemberId(value) {
  const memberId = String(value == null ? "" : value).trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(memberId)) return "";
  if (/^-?0+$/.test(memberId)) return "";
  return memberId;
}

function memberIdFromForm(text) {
  const match = String(text || "").match(/(?:^|[?&])memberId=([^&]+)/);
  if (!match) return "";
  try {
    return validMemberId(decodeURIComponent(match[1].replace(/\+/g, " ")));
  } catch (e) {
    return validMemberId(match[1]);
  }
}

function memberIdFromJSON(text) {
  try {
    const data = JSON.parse(text || "");
    if (!data || typeof data !== "object") return "";
    return validMemberId(data.memberId || data.member_id);
  } catch (e) {
    return "";
  }
}

function capture() {
  try {
    const body = $request.body || "";
    const memberId =
      memberIdFromForm(body) ||
      memberIdFromJSON(body) ||
      memberIdFromForm($request.url || "");

    // 登录前的请求常带 memberId=-1, 绝不能覆盖已经抓到的真实会员 ID。
    if (memberId && $persistentStore.read(KEY_MEMBER_ID) !== memberId) {
      $persistentStore.write(memberId, KEY_MEMBER_ID);
      notify(
        "鸿星尔克签到",
        `获取 memberId 成功（尾号 ${memberId.slice(-4)}），之后每天 08:20 自动签到`
      );
    }
  } catch (e) {
    console.log("erke capture error: " + e);
  }
  $done({});
}

function beijingTimestamp() {
  return new Date(Date.now() + 8 * 3600 * 1000)
    .toISOString()
    .replace("T", " ")
    .slice(0, 19);
}

function formEncode(fields) {
  return Object.keys(fields)
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(fields[key])}`)
    .join("&");
}

function checkin() {
  const memberId = validMemberId($persistentStore.read(KEY_MEMBER_ID));
  if (!memberId) {
    notify(
      "鸿星尔克签到失败",
      "尚未抓到有效 memberId，请打开微信鸿星尔克官方会员中心小程序一次"
    );
    $done({});
    return;
  }

  const timestamp = beijingTimestamp();
  const random = String(Math.floor(1000000 + Math.random() * 9000000));
  const transId = APP_ID + timestamp;
  const sign = md5(
    `timestamp=${timestamp}transId=${transId}secret=${SECRET}` +
      `random=${random}memberId=${memberId}`
  );

  const body = formEncode({
    memberId,
    cliqueId: "-1",
    cliqueMemberId: "-1",
    useClique: "0",
    enterpriseId: ENTERPRISE_ID,
    random,
    sign,
    timestamp,
    transId,
    gicWxaVersion: "3.9.74",
    launchOptions: JSON.stringify({
      path: "pages/authorize/authorize",
      query: {},
      scene: 1256,
      referrerInfo: {},
      apiCategory: "default",
    }),
  });

  $httpClient.post(
    {
      url: SIGN_URL,
      timeout: 30,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "*/*",
        "Accept-Language": "zh-CN,zh-Hans;q=0.9",
        "User-Agent": UA,
        Referer: `https://servicewechat.com/${APP_ID}/89/page-frame.html`,
        channelEntrance: "wx_app",
        xweb_xhr: "1",
        sign: ENTERPRISE_ID,
      },
      body,
    },
    (error, response, data) => {
      try {
        if (error) throw new Error(String(error));

        let result;
        try {
          result = JSON.parse(data || "");
        } catch (e) {
          throw new Error(`响应不是 JSON（HTTP ${response && response.status}）`);
        }

        const errcode = Number(result.errcode);
        const message =
          result.errmsg ||
          result.msg ||
          (result.response && result.response.errmsg) ||
          "";

        if (errcode === 0) {
          const memberSign = (result.response && result.response.memberSign) || {};
          const lines = ["签到成功"];
          if (memberSign.integralCount !== undefined) {
            lines.push(`获得积分：${memberSign.integralCount}`);
          }
          if (memberSign.continuousCount !== undefined) {
            lines.push(`连续签到：${memberSign.continuousCount} 天`);
          }
          if (result.response && result.response.points !== undefined) {
            lines.push(`当前积分：${result.response.points}`);
          }
          notify("鸿星尔克签到", lines.join("\n"));
        } else if (/已签|已经签|签到过|重复|已完成|already/i.test(message)) {
          notify("鸿星尔克签到", `今日已签到${message ? `（${message}）` : ""}`);
        } else if (errcode === 900001) {
          notify(
            "鸿星尔克签到",
            "今日可能已签到或状态异常（900001），请在小程序里确认"
          );
        } else {
          notify(
            "鸿星尔克签到失败",
            `errcode=${result.errcode == null ? "?" : result.errcode}` +
              `${message ? `：${String(message).slice(0, 160)}` : ""}`
          );
        }
      } catch (e) {
        notify("鸿星尔克签到失败", e.message || String(e));
      } finally {
        $done({});
      }
    }
  );
}

// 标准 MD5 实现。Surge 脚本环境没有现成的 crypto/md5 API。
function md5(input) {
  const bytes = [];
  const utf8 = unescape(encodeURIComponent(String(input)));
  for (let i = 0; i < utf8.length; i++) bytes.push(utf8.charCodeAt(i) & 0xff);

  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) {
    bytes.push(Math.floor(bitLength / Math.pow(2, i * 8)) & 0xff);
  }

  const shifts = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const constants = [];
  for (let i = 0; i < 64; i++) {
    constants.push(Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296));
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const leftRotate = (value, bits) =>
    (value << bits) | (value >>> (32 - bits));

  for (let offset = 0; offset < bytes.length; offset += 64) {
    const words = [];
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      words.push(
        bytes[j] |
          (bytes[j + 1] << 8) |
          (bytes[j + 2] << 16) |
          (bytes[j + 3] << 24)
      );
    }

    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let i = 0; i < 64; i++) {
      let f;
      let g;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }

      const next = d;
      d = c;
      c = b;
      b = (b + leftRotate((a + f + constants[i] + words[g]) | 0, shifts[i])) | 0;
      a = next;
    }

    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }

  return [a0, b0, c0, d0]
    .map((word) => {
      let hex = "";
      for (let i = 0; i < 4; i++) {
        hex += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, "0");
      }
      return hex;
    })
    .join("");
}

if (typeof $request !== "undefined") {
  capture();
} else {
  checkin();
}
