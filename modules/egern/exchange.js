// 汇率小组件 (Egern) 数据: open.er-api.com 免 Key, 100 外币兑人民币
const C = { light: '#1c1c1e', dark: '#ffffff' };
const SUB = { light: '#8a8a8e', dark: '#c7cbd1' };
const BG = { light: '#ffffff', dark: '#1b2340' };
const txt = (text, size, color, weight) => ({ type: 'text', text, font: { size, weight: weight || 'regular' }, textColor: color || C, maxLines: 1, minScale: 0.6 });
export default async function (ctx) {
  const fail = msg => ({ type: 'widget', backgroundColor: BG, padding: 14, children: [txt('汇率', 15, C, 'semibold'), txt(msg, 12, SUB)] });
  let rates, updated;
  try {
    const r = await (await ctx.http.get('https://open.er-api.com/v6/latest/CNY', { timeout: 12000 })).json();
    rates = r && r.rates; updated = r && r.time_last_update_unix;
  } catch (e) { return fail('数据获取失败，稍后刷新'); }
  if (!rates) return fail('数据获取失败，稍后刷新');
  const d = updated ? new Date(updated * 1000) : new Date();
  const upd = '更新于 ' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0') + ' ' +
    String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
  const badge = t => ({ type: 'stack', backgroundColor: { light: '#e3f6e8', dark: '#173d24' }, cornerRadius: 10, padding: [3, 10],
    children: [txt(t, 12, '#1a9e4b', 'semibold')] });
  const item = (flag, name, code) => ({ type: 'stack', direction: 'row', alignItems: 'center', gap: 6, children: [
    txt(flag, 22),
    { type: 'stack', direction: 'column', gap: 1, children: [txt(name, 13, C), txt('100 ' + code, 11, SUB)] },
    { type: 'spacer' },
    txt((100 / rates[code]).toFixed(2), 19, C, 'bold') ] });
  const col = items => ({ type: 'stack', direction: 'column', gap: 9, flex: 1, children: items });
  return { type: 'widget', backgroundColor: BG, padding: [12, 14], gap: 10,
    refreshAfter: new Date(Date.now() + 60*60000).toISOString(),
    children: [
      { type: 'stack', direction: 'row', children: [badge(upd), { type: 'spacer' }, badge('CNY')] },
      { type: 'stack', direction: 'row', gap: 14, children: [
        col([ item('🇺🇸','美元','USD'), item('🇬🇧','英镑','GBP'),
              item('🇨🇦','加拿大元','CAD'), item('🇦🇪','阿联酋迪拉姆','AED') ]),
        col([ item('🇪🇺','欧元','EUR'), item('🇦🇺','澳大利亚元','AUD'),
              item('🇨🇭','瑞士法郎','CHF'), item('🇲🇾','马来西亚林吉特','MYR') ]),
      ] },
    ] };
}
