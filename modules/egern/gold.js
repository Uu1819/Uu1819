// 今日黄金 (东方财富数据源版)
// 国际黄金/白银 (122.XAU/XAG, 美元/盎司换算人民币/克), 上海黄金/白银 (118.AU9999/AG9999, 元/克)
const C = { light: '#1c1c1e', dark: '#ffffff' };
const SUB = { light: '#6b7280', dark: '#c7cbd1' };
const BG = { light: '#ffffff', dark: '#1b2340' };
const txt = (text, size, color, weight) => ({ type: 'text', text, font: { size, weight: weight || 'regular' }, textColor: color || C, maxLines: 1, minScale: 0.7 });

async function kline(ctx, secid, lmt) {
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&klt=101&fqt=0&lmt=${lmt}&end=20500101&fields1=f1,f2&fields2=f51,f52,f53,f54,f55`;
  let r;
  try { r = await (await ctx.http.get(url, { timeout: 12000 })).json(); }
  catch (e) { r = await (await ctx.http.get(url, { timeout: 12000 })).json(); }
  const ks = (r && r.data && r.data.klines) || [];
  return ks.map(s => { const p = s.split(','); return { date: p[0], open: +p[1], close: +p[2], high: +p[3], low: +p[4] }; });
}
async function fx(ctx) {
  try {
    const ks = await kline(ctx, '133.USDCNH', 1);
    if (ks.length) return ks[ks.length-1].close;
  } catch (e) {}
  return 7.1;
}

export default async function (ctx) {
  const fail = msg => ({ type: 'widget', backgroundColor: BG, padding: 14, children: [txt('今日黄金', 15, C, 'semibold'), txt(msg, 12, SUB)] });
  let xau, xag, au, ag, rate;
  try {
    xau = await kline(ctx, '122.XAU', 30);
    xag = await kline(ctx, '122.XAG', 2);
    au = await kline(ctx, '118.AU9999', 2);
    ag = await kline(ctx, '118.AG9999', 2);
    rate = await fx(ctx);
  } catch (e) { return fail('数据获取失败，稍后刷新'); }
  if (!xau.length) return fail('数据获取失败，稍后刷新');
  const OZ = 31.1035;
  const last = a => a[a.length-1], prev = a => a[a.length-2] || a[a.length-1];
  const goldCny = last(xau).close * rate / OZ;
  const goldPrev = prev(xau).close * rate / OZ;
  const avg30 = xau.reduce((s,k) => s + k.close, 0) / xau.length * rate / OZ;
  const pct = (a,b) => ((a-b)/b*100).toFixed(2) + '%';
  const row = (name, price, change) => ({ type: 'stack', direction: 'row', children: [
    txt(name, 13, C), { type: 'spacer' },
    txt('¥' + price.toFixed(2), 13, C, 'semibold'),
    txt((change >= 0 ? ' +' : ' ') + change.toFixed(2) + '%', 12, change >= 0 ? '#dc2626' : '#16a34a') ] });
  const children = [
    { type: 'stack', direction: 'row', children: [txt('国际黄金', 13, SUB), { type: 'spacer' }, txt(last(xau).date, 11, SUB)] },
    { type: 'stack', direction: 'row', alignItems: 'center', gap: 8, children: [
      { type: 'text', text: '¥' + goldCny.toFixed(2), font: { size: 26, weight: 'bold' }, textColor: C, maxLines: 1, minScale: 0.5 }, txt('/克', 12, SUB),
      txt(pct(goldCny, goldPrev), 13, goldCny >= goldPrev ? '#dc2626' : '#16a34a', 'semibold') ] },
    txt(`近30日均价 ¥${avg30.toFixed(2)}/克 · 汇率 ${rate.toFixed(4)}`, 11, SUB),
  ];
  if (xag.length) children.push(row('国际白银', last(xag).close * rate / OZ, (last(xag).close-prev(xag).close)/prev(xag).close*100));
  if (au.length) children.push(row('上海黄金', last(au).close, (last(au).close-prev(au).close)/prev(au).close*100));
  if (ag.length) children.push(row('上海白银', last(ag).close / 1000, (last(ag).close-prev(ag).close)/prev(ag).close*100));
  return { type: 'widget', backgroundColor: BG, padding: [12, 14], gap: 10,
    refreshAfter: new Date(Date.now() + 20*60000).toISOString(), children };
}
