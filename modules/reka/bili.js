// B站签到 Reka 原生版：直播签到 + 每日任务（分享/投币可选）+ 扫码登录
// 接口与流程移植自 BOBOLAOSHIV587 版 Surge 脚本（modules/bili.js），无 rule 脚本。
const API = { main: 'https://api.bilibili.com', live: 'https://api.live.bilibili.com', pass: 'https://passport.bilibili.com' };
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const QR_PAGE = 'https://bobolaoshiv587.github.io/Module-Hub/bili-qr/qr.html';

const pad = n => String(n).padStart(2, '0');
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const csrfOf = ck => (/(?:^|;\s*)bili_jct=([^;]+)/.exec(ck || '') || [])[1] || '';

async function req(url, { cookie, method = 'GET', body, referer } = {}) {
  const headers = { 'User-Agent': UA, Referer: referer || 'https://www.bilibili.com/', Origin: 'https://www.bilibili.com' };
  if (cookie) headers.Cookie = cookie;
  if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  const r = await reka.fetch(url, { method, headers, body, timeout: 15 });
  let json = null;
  try { json = await r.json(); } catch (e) {}
  return { status: r.status, headers: r.headers, json };
}

function getCookie(args) {
  const manual = (args.cookie || '').trim();
  if (manual && manual !== '-') return { cookie: manual, src: '模块参数' };
  const saved = reka.store.getJSON('ck', null);
  if (saved && saved.cookie) return { cookie: saved.cookie, src: '扫码登录' };
  return null;
}

async function checkin(ctx, manual) {
  const args = ctx.args || {};
  const lines = [];
  let failed = false;
  const got = getCookie(args);
  if (!got) {
    reka.notify({ title: 'B站签到', subtitle: '需要登录', body: '未找到登录态，请在模块里手动运行「B站扫码登录」，或在参数填 Cookie。' });
    reka.store.setJSON('hist', { date: ymd(), at: Date.now(), result: 'no_cookie', lines: ['未登录'] });
    return;
  }
  const cookie = got.cookie;
  const nav = await req(`${API.main}/x/web-interface/nav`, { cookie });
  if (!nav.json || nav.json.code !== 0 || !nav.json.data || !nav.json.data.isLogin) {
    reka.notify({ title: 'B站签到', subtitle: '需要重新登录', body: '登录态已失效，请手动运行「B站扫码登录」重新扫码。' });
    reka.store.setJSON('hist', { date: ymd(), at: Date.now(), result: 'auth_failed', lines: ['登录态失效'] });
    return;
  }
  const u = nav.json.data;
  lines.push(`账号：${u.uname || '未知'}（UID ${u.mid}，Lv${(u.level_info || {}).current_level || 0}）`);

  // 直播签到
  try {
    const info = await req(`${API.live}/xlive/web-ucenter/v1/sign/WebGetSignInfo`, { cookie, referer: 'https://link.bilibili.com/p/center/index' });
    const d = (info.json && info.json.data) || {};
    if (info.json && info.json.code === 0 && d.status === 1) {
      lines.push(`直播签到：今日已签（本月 ${d.hadSignDays}/${d.allDays}）`);
    } else {
      const sign = await req(`${API.live}/xlive/web-ucenter/v1/sign/DoSign`, { cookie, referer: 'https://link.bilibili.com/p/center/index' });
      const j = sign.json || {};
      if (j.code === 0) lines.push(`直播签到：成功（本月 ${(j.data || {}).hadSignDays}/${(j.data || {}).allDays}${(j.data || {}).text ? '，' + j.data.text : ''}）`);
      else if (j.code === 1011040) lines.push('直播签到：今日已签到');
      else if (/下线|已结束|不可用|不支持/.test(j.message || '')) lines.push('直播签到：B站已下线该活动，已跳过');
      else { lines.push(`直播签到：失败${j.message ? '（' + j.message + '）' : ''}`); failed = true; }
    }
  } catch (e) { lines.push('直播签到：失败（网络错误）'); failed = true; }

  // 每日任务
  let reward = null;
  try {
    const r = await req(`${API.main}/x/member/web/exp/reward`, { cookie, referer: 'https://account.bilibili.com/account/home' });
    if (r.json && r.json.code === 0) {
      reward = r.json.data || {};
      lines.push(`每日任务：登录${reward.login ? '✓' : '✗'} 观看${reward.watch ? '✓' : '✗'} 投币${reward.coins ? '✓' : '✗'} 分享${reward.share ? '✓' : '✗'}`);
    }
  } catch (e) {}

  const popularAid = async () => {
    const r = await req(`${API.main}/x/web-interface/popular?ps=5&pn=1`, { cookie });
    const list = (r.json && r.json.data && r.json.data.list) || [];
    const v = list.find(x => x && x.aid);
    return v ? v.aid : null;
  };

  if (args.share !== false && reward && !reward.share) {
    try {
      const aid = await popularAid();
      const r = await req(`${API.main}/x/web-interface/share/add`, {
        cookie, method: 'POST', referer: `https://www.bilibili.com/video/av${aid}`,
        body: `aid=${aid}&eab_x=2&ramval=0&source=pc_client_normal&ga=1&csrf=${encodeURIComponent(csrfOf(cookie))}`
      });
      const ok = r.json && r.json.code === 0;
      lines.push(`分享任务：${ok ? '成功' : '失败（' + ((r.json || {}).message || '') + '）'}`);
      if (!ok) failed = true;
    } catch (e) { lines.push('分享任务：失败（网络错误）'); failed = true; }
  }

  const coin = Math.max(0, Math.min(2, parseInt(args.coin, 10) || 0));
  if (coin > 0 && reward && !reward.coins) {
    try {
      const aid = await popularAid();
      const r = await req(`${API.main}/x/web-interface/coin/add`, {
        cookie, method: 'POST', referer: `https://www.bilibili.com/video/av${aid}`,
        body: `aid=${aid}&multiply=${coin}&select_like=0&cross_domain=true&source=web_normal&eab_x=1&ramval=6&ga=1&csrf=${encodeURIComponent(csrfOf(cookie))}`
      });
      const ok = r.json && r.json.code === 0;
      lines.push(`投币任务：${ok ? `成功（投出 ${coin} 枚）` : '失败（' + ((r.json || {}).message || '') + '）'}`);
      if (!ok) failed = true;
    } catch (e) { lines.push('投币任务：失败（网络错误）'); failed = true; }
  }

  if (typeof u.money === 'number') lines.push(`硬币余额：${u.money}`);
  reka.store.setJSON('hist', { date: ymd(), at: Date.now(), result: 'done', failed, lines });
  console.log('[bili] ' + lines.join(' / '));
  reka.notify({ title: 'B站签到', subtitle: failed ? '部分完成' : '已完成', body: lines.join('\n') });
}

export async function cron(ctx) {
  const hist = reka.store.getJSON('hist', null);
  if (hist && hist.date === ymd() && hist.result === 'done') { console.log('[bili] 今日已执行，跳过'); return; }
  await checkin(ctx, false);
}

export async function manual(ctx) { await checkin(ctx, true); }

export async function scan(ctx) {
  const gen = await req(`${API.pass}/x/passport-login/web/qrcode/generate?source=main-fe-header`);
  const d = gen.json && gen.json.data;
  if (!d || !d.qrcode_key) {
    reka.notify({ title: 'B站扫码登录', subtitle: '生成失败', body: (gen.json && gen.json.message) || '请稍后再试' });
    return;
  }
  const page = `${QR_PAGE}?data=${encodeURIComponent(d.url)}&key=${encodeURIComponent(d.qrcode_key)}&ts=${Math.floor(Date.now() / 1000)}`;
  reka.notify({ title: 'B站扫码登录', subtitle: '点此打开网页看码', body: '约 3 分钟内有效；点通知进 Safari 长按存图或截图，再回 B站 扫相册。', url: page });
  // 轮询扫码结果（约 150 秒）
  for (let i = 0; i < 50; i++) {
    await reka.sleep(3000);
    let r;
    try { r = await req(`${API.pass}/x/passport-login/web/qrcode/poll?qrcode_key=${encodeURIComponent(d.qrcode_key)}&source=main-fe-header`); }
    catch (e) { continue; }
    const p = (r.json && r.json.data) || {};
    if (p.code === 86038) { reka.notify({ title: 'B站扫码登录', subtitle: '二维码已过期', body: '请重新运行扫码登录。' }); return; }
    if (p.code !== 0) continue;
    // 登录成功：从 Set-Cookie / 跳转 URL 收集登录态
    const jar = {};
    const setCookies = (r.headers && r.headers.getAll) ? r.headers.getAll('set-cookie') : [];
    for (const sc of setCookies || []) {
      for (const part of String(sc).split(/,\s*(?=[^=;,\s]+=)/)) {
        const pair = part.split(';')[0] || '';
        const eq = pair.indexOf('=');
        if (eq > 0) jar[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
      }
    }
    if (p.url) {
      for (const seg of (String(p.url).split('?')[1] || '').split('&')) {
        const kv = seg.split('=');
        if (kv.length < 2) continue;
        const k = decodeURIComponent(kv[0]);
        if (/^(SESSDATA|bili_jct|DedeUserID|DedeUserID__ckMd5|sid)$/i.test(k) && !jar[k]) {
          try { jar[k] = decodeURIComponent(kv.slice(1).join('=')); } catch (e) { jar[k] = kv.slice(1).join('='); }
        }
      }
    }
    if (!jar.SESSDATA || !jar.bili_jct) {
      reka.notify({ title: 'B站扫码登录', subtitle: '登录未完成', body: '扫码已确认，但未取到完整登录态，请重试或在参数手动填 Cookie。' });
      return;
    }
    const cookie = ['SESSDATA', 'bili_jct', 'DedeUserID', 'DedeUserID__ckMd5', 'sid']
      .filter(k => jar[k]).map(k => `${k}=${jar[k]}`).join('; ');
    reka.store.setJSON('ck', { cookie, at: Math.floor(Date.now() / 1000) });
    reka.notify({ title: 'B站扫码登录', subtitle: '登录成功', body: '登录态已保存到本机，每天 08:00 自动签到。' });
    return;
  }
  reka.notify({ title: 'B站扫码登录', subtitle: '等待超时', body: '未在有效期内完成扫码，请重新运行。' });
}

export default async function panel(ctx) {
  const hist = reka.store.getJSON('hist', null);
  const got = getCookie(ctx.args || {});
  const content = !got ? '未登录：手动运行「B站扫码登录」'
    : hist && hist.lines ? hist.lines.join('\n')
    : '已登录，今日尚未签到（每天 08:00）';
  return { title: 'B站签到', icon: 'play.tv.fill', tone: got ? 'accent' : 'warn', content };
}
