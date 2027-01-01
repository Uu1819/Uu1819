// 今日黄金 Reka 面板 (东方财富数据源, 同 Egern 版 modules/egern/gold.js)
// 国际黄金/白银 (122.XAU/XAG, 美元/盎司换算人民币/克), 上海黄金/白银 (118.AU9999/AG9999, 元/克)
export default async function (ctx) {
  const fail = msg => ({ title: '今日黄金', icon: 'chart.line.uptrend.xyaxis', content: msg, tone: 'warn', layout: 'list', cards: [{ id: 'status', label: '今日黄金', value: msg, icon: 'exclamationmark.triangle.fill', tone: 'warn' }] });
  const kline = async (secid, lmt) => {
    const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&klt=101&fqt=0&lmt=${lmt}&end=20500101&fields1=f1,f2&fields2=f51,f52,f53,f54,f55`;
    let r;
    try { r = await (await reka.fetch(url, { timeout: 12 })).json(); }
    catch (e) { r = await (await reka.fetch(url, { timeout: 12 })).json(); }
    const ks = (r && r.data && r.data.klines) || [];
    return ks.map(s => { const p = s.split(','); return { date: p[0], open: +p[1], close: +p[2], high: +p[3], low: +p[4] }; });
  };
  const fx = async () => {
    try { const ks = await kline('133.USDCNH', 1); if (ks.length) return ks[ks.length - 1].close; } catch (e) {}
    return 7.1;
  };
  let xau, xag, au, ag, rate;
  try {
    xau = await kline('122.XAU', 30);
    xag = await kline('122.XAG', 2);
    au = await kline('118.AU9999', 2);
    ag = await kline('118.AG9999', 2);
    rate = await fx();
  } catch (e) { return fail('数据获取失败，稍后刷新'); }
  if (!xau.length) return fail('数据获取失败，稍后刷新');
  const OZ = 31.1035;
  const last = a => a[a.length - 1], prev = a => a[a.length - 2] || a[a.length - 1];
  const goldCny = last(xau).close * rate / OZ;
  const goldPrev = prev(xau).close * rate / OZ;
  const avg30 = xau.reduce((s, k) => s + k.close, 0) / xau.length * rate / OZ;
  const pct = (a, b) => ((a - b) / b * 100).toFixed(2) + '%';
  const txt = (text, style, extra) => Object.assign({ type: 'text', text, style: style || 'body' }, extra || {});
  const chgColor = c => c >= 0 ? '#dc2626' : '#16a34a';
  const rows = [];
  if (xag.length) rows.push(['国际白银', last(xag).close * rate / OZ, (last(xag).close - prev(xag).close) / prev(xag).close * 100]);
  if (au.length) rows.push(['上海黄金', last(au).close, (last(au).close - prev(au).close) / prev(au).close * 100]);
  if (ag.length) rows.push(['上海白银', last(ag).close / 1000, (last(ag).close - prev(ag).close) / prev(ag).close * 100]);
  const layout = (ctx && ctx.args && ctx.args.layout) || 'small';
  const large = layout === 'large';
  const medium = layout === 'medium';
  const rowLarge = r => ({ type: 'hstack', spacing: 6, children: [
    txt(r[0], 'caption', { color: 'secondary' }), { type: 'spacer' },
    txt('¥' + r[1].toFixed(2), 'body', { weight: 'semibold', monospacedDigits: true }),
    txt((r[2] >= 0 ? '+' : '') + r[2].toFixed(2) + '%', 'caption', { color: chgColor(r[2]), monospacedDigits: true }) ] });
  const row = r => ({ type: 'hstack', spacing: 6, children: [
    txt(r[0], 'caption', { lines: 1 }), { type: 'spacer' },
    txt('¥' + r[1].toFixed(2), 'caption', { weight: 'semibold', monospacedDigits: true, lines: 1 }),
    txt((r[2] >= 0 ? '+' : '') + r[2].toFixed(2) + '%', 'micro', { color: chgColor(r[2]), monospacedDigits: true, lines: 1 }) ] });
  const now = new Date();
  const timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  return {
    title: '今日黄金',
    icon: 'chart.line.uptrend.xyaxis',
    tone: 'accent',
    chrome: 'minimal',
    layout: 'list',
    cards: [{ id: 'xau', label: '国际黄金', value: '¥' + goldCny.toFixed(2) + '/克' }]
      .concat(rows.map((r, i) => ({ id: 'c' + i, label: r[0], value: '¥' + r[1].toFixed(2) }))),
    content: '国际黄金 ¥' + goldCny.toFixed(2) + '/克 ' + pct(goldCny, goldPrev),
    view: large ? { type: 'vstack', spacing: 8, children: [
      { type: 'hstack', spacing: 6, children: [ txt('国际黄金', 'caption', { color: 'secondary' }), { type: 'spacer' }, txt(last(xau).date + ' ' + timeStr, 'micro', { color: 'secondary' }) ] },
      { type: 'hstack', spacing: 6, align: 'bottom', children: [
        txt('¥' + goldCny.toFixed(2), 'hero', { weight: 'bold', monospacedDigits: true }),
        txt('/克', 'caption', { color: 'secondary' }),
        txt(pct(goldCny, goldPrev), 'body', { weight: 'semibold', color: chgColor(goldCny - goldPrev), monospacedDigits: true }) ] },
      txt(`近30日均价 ¥${avg30.toFixed(2)}/克 · 汇率 ${rate.toFixed(4)}`, 'micro', { color: 'secondary' }),
      { type: 'divider' },
      ...rows.map(rowLarge)
    ]} : medium ? { type: 'vstack', spacing: 8, padding: { v: 6, h: 8 }, children: [
      { type: 'hstack', spacing: 6, children: [ txt('国际黄金', 'caption', { color: 'secondary' }), { type: 'spacer' }, txt(last(xau).date + ' ' + timeStr, 'micro', { color: 'secondary', padding: { trailing: 24 } }) ] },
      { type: 'hstack', spacing: 6, align: 'bottom', children: [
        txt('¥' + goldCny.toFixed(2), 'title', { weight: 'bold', monospacedDigits: true, lines: 1 }),
        txt('/克', 'caption', { color: 'secondary' }),
        txt(pct(goldCny, goldPrev), 'body', { weight: 'semibold', color: chgColor(goldCny - goldPrev), monospacedDigits: true }) ] },
      txt(`近30日均价 ¥${avg30.toFixed(2)}/克 · 汇率 ${rate.toFixed(4)}`, 'micro', { color: 'secondary' }),
      { type: 'divider' },
      ...rows.map(rowLarge)
    ]} : { type: 'vstack', spacing: 7, padding: { v: 6, h: 6 }, children: [
      { type: 'hstack', spacing: 4, children: [ txt('国际黄金', 'micro', { color: 'secondary', lines: 1 }), { type: 'spacer' }, txt(last(xau).date, 'micro', { color: 'secondary', lines: 1, padding: { trailing: 24 } }) ] },
      { type: 'hstack', spacing: 6, align: 'center', children: [
        txt('¥' + goldCny.toFixed(2), 'headline', { weight: 'bold', monospacedDigits: true, lines: 1 }),
        txt('/克', 'micro', { color: 'secondary', lines: 1 }),
        txt(pct(goldCny, goldPrev), 'caption', { weight: 'semibold', color: chgColor(goldCny - goldPrev), monospacedDigits: true, lines: 1 }) ] },
      txt(`近30日均价 ¥${avg30.toFixed(2)}/克 · 汇率 ${rate.toFixed(4)}`, 'micro', { color: 'secondary', lines: 2 }),
      ...rows.map(row)
    ]}
  };
}
