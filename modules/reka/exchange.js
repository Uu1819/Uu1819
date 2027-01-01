export default async function (ctx) {
  const fail = msg => ({ title: '汇率', icon: 'yensign.circle.fill', content: msg, tone: 'warn', layout: 'list', cards: [{ id: 'status', label: '汇率', value: msg, icon: 'exclamationmark.triangle.fill', tone: 'warn' }] });
  let rates;
  try { const r = await (await reka.fetch('https://open.er-api.com/v6/latest/CNY', { timeout: 10 })).json(); rates = r && r.rates; } catch (e) { return fail('数据获取失败，稍后刷新'); }
  if (!rates) return fail('数据获取失败，稍后刷新');
  const now = new Date();
  const timeStr = String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  const txt = (text, style, extra) => Object.assign({ type: 'text', text, style: style || 'body' }, extra || {});
  const items = [
    ['🇺🇸','1 美元','¥' + (1/rates.USD).toFixed(2)],
    ['🇪🇺','1 欧元','¥' + (1/rates.EUR).toFixed(2)],
    ['🇬🇧','1 英镑','¥' + (1/rates.GBP).toFixed(2)],
    ['🇨🇳','人民币','基准'],
    ['🇭🇰','1 元兑港币','HK$' + rates.HKD.toFixed(2)],
    ['🇯🇵','1 元兑日元','¥' + rates.JPY.toFixed(2)],
    ['🇰🇷','1 元兑韩元','₩' + rates.KRW.toFixed(0)],
    ['🇹🇷','1 元兑里拉','₺' + rates.TRY.toFixed(2)]
  ];
  const row = it => ({ type: 'hstack', spacing: 6, children: [ txt(it[0] + ' ' + it[1], 'caption', { color: 'secondary' }), { type: 'spacer' }, txt(it[2], 'body', { weight: 'semibold', monospacedDigits: true }) ] });
  const col = arr => ({ type: 'vstack', spacing: 10, children: arr.map(row) });
  return {
    title: '汇率',
    icon: 'yensign.circle.fill',
    tone: 'accent',
    chrome: 'minimal',
    layout: 'grid',
    cards: items.map((it,i) => ({ id: 'c'+i, label: it[1], value: it[2] })),
    content: items.map(it => it[1] + ' ' + it[2]).join(' · '),
    view: { type: 'vstack', spacing: 10, children: [
      { type: 'hstack', spacing: 6, children: [ txt('汇率', 'headline', { weight: 'bold' }), { type: 'spacer' }, txt(timeStr, 'caption', { color: 'secondary' }) ] },
      { type: 'hstack', spacing: 12, children: [ col(items.slice(0,4)), col(items.slice(4)) ] }
    ]}
  };
}
