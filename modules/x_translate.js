/*
 * X (Twitter) 时间线自动翻译 - Surge / Quantumult X / Loon 通用脚本
 *
 * 原理: 拦截 api.x.com / api.twitter.com 的 GraphQL 响应, 递归找出所有
 * 推文正文 (legacy.full_text / note_tweet), 把非中文推文批量送 Google
 * 翻译 (gtx 免费接口), 译文以「🌐 译文」形式追加在原文下方。
 * 追加而非替换: 原文的实体索引 (链接/提及/媒体) 不受影响。
 *
 * 特性:
 * - 译文缓存 (持久化存储), 同一推文只翻译一次
 * - 中文推文自动跳过; 日文/韩文/英文等照常翻译
 * - 失败开放: 翻译接口超时/限流/报错时原样返回, 不影响刷推
 * - 整体等待上限约 7 秒, 超时只应用已完成的部分
 *
 * 注意: 推文文本会发送到 Google 翻译接口; 接口为免费非官方通道,
 * 出口 IP 被限流时翻译会间歇性不出现, 属正常现象。
 */

const TARGET_LANG = "zh-CN";
const DEADLINE_MS = 7000; // 等待翻译的上限, 超过就先返回已完成部分
const MAX_TEXTS = 40; // 单次响应最多翻译的推文数
const CACHE_KEY = "x_translate_cache_v1";
const CACHE_MAX = 600;

// ---------- 平台适配 ----------
const isQX = typeof $task !== "undefined";
const store = {
  read(k) {
    try {
      return isQX ? $prefs.valueForKey(k) : $persistentStore.read(k);
    } catch (e) {
      return null;
    }
  },
  write(v, k) {
    try {
      return isQX ? $prefs.setValueForKey(v, k) : $persistentStore.write(v, k);
    } catch (e) {
      return false;
    }
  },
};

function httpGet(url) {
  return new Promise((resolve, reject) => {
    if (isQX) {
      $task.fetch({ url, method: "GET", timeout: 6000 }).then(
        (r) => resolve(r.body),
        reject
      );
    } else {
      $httpClient.get({ url, timeout: 6 }, (err, resp, body) => {
        if (err) reject(err);
        else resolve(body);
      });
    }
  });
}

// ---------- 工具 ----------
function hashText(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

// 是否需要翻译: 中文为主跳过; 含假名/谚文必译; 无字母跳过
function needsTranslate(text) {
  const t = text.replace(/https?:\/\/t\.co\/\S+/g, "").trim();
  if (t.length < 2) return false;
  let cjk = 0,
    kana = 0,
    hangul = 0,
    latin = 0;
  for (const ch of t) {
    const c = ch.codePointAt(0);
    if (c >= 0x4e00 && c <= 0x9fff) cjk++;
    else if (c >= 0x3040 && c <= 0x30ff) kana++;
    else if (c >= 0xac00 && c <= 0xd7af) hangul++;
    else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) latin++;
  }
  if (kana > 0 || hangul > 0) return true;
  if (cjk === 0) return latin > 0;
  return cjk / (cjk + latin) < 0.25;
}

// 送翻译前的清洗: 去 t.co 链接, 换行压成空格 (批量拼接靠换行分隔)
function cleanForTranslate(text) {
  return text
    .replace(/https?:\/\/t\.co\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Google gtx 接口: 输入一段文本, 返回译文 (失败抛错)
async function gtxTranslate(text) {
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" +
    TARGET_LANG +
    "&dt=t&q=" +
    encodeURIComponent(text);
  const body = await httpGet(url);
  const data = JSON.parse(body);
  if (!Array.isArray(data) || !Array.isArray(data[0])) throw new Error("bad gtx resp");
  return data[0].map((seg) => (seg && seg[0]) || "").join("");
}

// 批量翻译: 多条文本以换行拼接一次请求, 拆分条数对不上时逐条兜底
async function translateBatch(texts) {
  const results = new Array(texts.length).fill(null);
  // 分块: 按 URL 编码后长度计 (日文等字符编码后膨胀约 9 倍), 每块 <= 3000 且 <= 15 条
  const chunks = [];
  let cur = [],
    curLen = 0;
  texts.forEach((t, i) => {
    const encLen = encodeURIComponent(t).length + 3;
    if (cur.length && (cur.length >= 15 || curLen + encLen > 3000)) {
      chunks.push(cur);
      cur = [];
      curLen = 0;
    }
    cur.push(i);
    curLen += encLen;
  });
  if (cur.length) chunks.push(cur);

  for (const chunk of chunks) {
    let out;
    try {
      const joined = chunk.map((i) => texts[i]).join("\n");
      out = await gtxTranslate(joined);
    } catch (e) {
      continue; // 接口限流/网络错误: 直接放弃本块, 不逐条重试加重限流
    }
    const parts = out.split("\n");
    if (parts.length === chunk.length) {
      chunk.forEach((idx, j) => (results[idx] = parts[j].trim()));
    } else {
      // 拆分条数对不上: 逐条兜底 (并发 5)
      let p = 0;
      const workers = Array.from({ length: Math.min(5, chunk.length) }, async () => {
        while (p < chunk.length) {
          const idx = chunk[p++];
          try {
            results[idx] = (await gtxTranslate(texts[idx])).trim();
          } catch (e2) {
            results[idx] = null;
          }
        }
      });
      await Promise.all(workers);
    }
  }
  return results;
}

// ---------- 主逻辑 ----------
async function main() {
  const body = $response.body;
  if (!body || body.indexOf("full_text") === -1) return null;

  let json;
  try {
    json = JSON.parse(body);
  } catch (e) {
    return null;
  }

  // 递归收集推文正文载体: {obj, key} 其中 obj[key] 是正文字符串
  const carriers = [];
  const seen = new Set();
  const carrierObjs = new Set(); // 同一正文对象只收一次 (legacy 会被父子两层命中)
  function addCarrier(obj, key, legacy) {
    if (carrierObjs.has(obj)) return;
    carrierObjs.add(obj);
    carriers.push({ obj, key, legacy });
  }
  (function walk(node) {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node.legacy && typeof node.legacy.full_text === "string") {
      addCarrier(node.legacy, "full_text", true);
    } else if (typeof node.full_text === "string" && node.id_str) {
      addCarrier(node, "full_text", true);
    }
    const nt =
      node.note_tweet &&
      node.note_tweet.note_tweet_results &&
      node.note_tweet.note_tweet_results.result;
    if (nt && typeof nt.text === "string") {
      addCarrier(nt, "text", false);
    }
    Object.values(node).forEach(walk);
  })(json);

  if (!carriers.length) return null;

  // 汇总待翻译文本 (去重)
  const cache = (() => {
    try {
      return JSON.parse(store.read(CACHE_KEY) || "{}");
    } catch (e) {
      return {};
    }
  })();

  const pending = new Map(); // cleanedText -> [carrier...]
  const applyList = []; // {carrier, translation}
  for (const c of carriers) {
    const raw = c.obj[c.key];
    if (raw.indexOf("\n\n🌐 ") !== -1) continue; // 已翻译过 (防重复追加)
    if (!needsTranslate(raw)) continue;
    const cleaned = cleanForTranslate(raw);
    if (cleaned.length < 2) continue;
    const hit = cache[hashText(cleaned)];
    if (hit) {
      applyList.push({ carrier: c, translation: hit });
    } else {
      if (!pending.has(cleaned)) pending.set(cleaned, []);
      pending.get(cleaned).push(c);
    }
  }

  const pendingTexts = [...pending.keys()].slice(0, MAX_TEXTS);
  if (pendingTexts.length) {
    const work = translateBatch(pendingTexts).then((results) => {
      results.forEach((tr, i) => {
        if (!tr) return;
        const cleaned = pendingTexts[i];
        if (tr === cleaned) return; // 译文与原文相同 (本就是中文等)
        cache[hashText(cleaned)] = tr;
        pending.get(cleaned).forEach((c) => applyList.push({ carrier: c, translation: tr }));
      });
    });
    const deadline = new Promise((r) => setTimeout(r, DEADLINE_MS));
    await Promise.race([work, deadline]);

    // 写回缓存 (超限裁剪旧条目)
    try {
      const keys = Object.keys(cache);
      if (keys.length > CACHE_MAX) {
        keys.slice(0, keys.length - CACHE_MAX).forEach((k) => delete cache[k]);
      }
      store.write(JSON.stringify(cache), CACHE_KEY);
    } catch (e) {}
  }

  if (!applyList.length) return null;

  for (const { carrier, translation } of applyList) {
    const raw = carrier.obj[carrier.key];
    const merged = raw + "\n\n🌐 " + translation;
    carrier.obj[carrier.key] = merged;
    // 扩展 display_text_range 让追加的译文能显示 (仅当原本完整显示时)
    const range = carrier.obj.display_text_range;
    if (carrier.legacy && Array.isArray(range) && range.length === 2) {
      const utf16Len = raw.length;
      const cpLen = [...raw].length;
      if (range[1] >= utf16Len) range[1] = merged.length;
      else if (range[1] >= cpLen) range[1] = [...merged].length;
    }
  }

  return JSON.stringify(json);
}

main()
  .then((newBody) => $done(newBody ? { body: newBody } : {}))
  .catch(() => $done({}));
