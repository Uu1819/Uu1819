// 汇率小组件 (Egern) 数据: open.er-api.com 免 Key
const C = { light: '#1c1c1e', dark: '#ffffff' };
const SUB = { light: '#6b7280', dark: '#c7cbd1' };
const BG = { light: '#ffffff', dark: '#1b2340' };
const txt = (text, size, color, weight) => ({ type: 'text', text, font: { size, weight: weight || 'regular' }, textColor: color || C, maxLines: 1, minScale: 0.7 });
export default async function (ctx) {
  const fail = msg => ({ type: 'widget', backgroundColor: BG, padding: 14, children: [txt('汇率', 15, C, 'semibold'), txt(msg, 12, SUB)] });
  let rates;
  try {
    const r = await (await ctx.http.get('https://open.er-api.com/v6/latest/CNY', { timeout: 12000 })).json();
    rates = r && r.rates;
  } catch (e) { return fail('数据获取失败，稍后刷新'); }
  if (!rates) return fail('数据获取失败，稍后刷新');
  const now = new Date();
  const timeStr = String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  const rows = [
    ['🇺🇸 1 美元 =', '🇨🇳 ' + (1/rates.USD).toFixed(2) + ' 元'],
    ['🇪🇺 1 欧元 =', '🇨🇳 ' + (1/rates.EUR).toFixed(2) + ' 元'],
    ['🇬🇧 1 英镑 =', '🇨🇳 ' + (1/rates.GBP).toFixed(2) + ' 元'],
    ['🇨🇳 1 元   =', '🇭🇰 ' + rates.HKD.toFixed(2) + ' 港币'],
    ['🇨🇳 1 元   =', '🇯🇵 ' + rates.JPY.toFixed(2) + ' 日元'],
    ['🇨🇳 1 元   =', '🇰🇷 ' + rates.KRW.toFixed(2) + ' 韩元'],
    ['🇨🇳 1 元   =', '🇹🇷 ' + rates.TRY.toFixed(2) + ' 里拉'],
  ].map(([l, r]) => ({ type: 'stack', direction: 'row', children: [txt(l, 15, SUB), { type: 'spacer' }, txt(r, 15, C)] }));
  return { type: 'widget', backgroundColor: BG, padding: [12, 14], gap: 7,
    refreshAfter: new Date(Date.now() + 60*60000).toISOString(),
    children: [
      { type: 'stack', direction: 'row', children: [txt('汇率 · ' + timeStr, 17, C, 'bold'), { type: 'spacer' }, txt('↻', 14, SUB)] },
      ...rows,
      txt('Exchange Rates · ' + timeStr, 11, SUB),
    ] };
}
