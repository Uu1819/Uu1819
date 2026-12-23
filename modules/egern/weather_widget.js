// Egern 天气日程小组件 (Open-Meteo 免 Key)
// env: CITY 城市名, LAT 纬度, LON 经度
export default async function (ctx) {
  const env = ctx.env || {};
  const city = env.CITY || '福州';
  const lat = env.LAT || '26.08';
  const lon = env.LON || '119.30';
  const C = { light: '#1c1c1e', dark: '#ffffff' };
  const SUB = { light: '#6b7280', dark: '#c7cbd1' };
  const BG = { light: '#ffffff', dark: '#1b2340' };
  const txt = (text, size, color, weight) => ({ type: 'text', text, font: { size, weight: weight || 'regular' }, textColor: color || C, maxLines: 1, minScale: 0.7 });
  const col = (children, gap) => ({ type: 'stack', direction: 'column', alignItems: 'start', gap: gap || 2, children });
  const row = (children, gap) => ({ type: 'stack', direction: 'row', alignItems: 'center', gap: gap || 6, children });

  const codeText = c => ({0:'晴',1:'晴间多云',2:'多云',3:'阴',45:'雾',48:'雾凇',51:'小毛毛雨',53:'毛毛雨',55:'大毛毛雨',56:'冻毛毛雨',57:'冻毛毛雨',61:'小雨',63:'中雨',65:'大雨',66:'冻雨',67:'冻雨',71:'小雪',73:'中雪',75:'大雪',77:'雪粒',80:'阵雨',81:'阵雨',82:'暴雨',85:'阵雪',86:'阵雪',95:'雷阵雨',96:'雷阵雨伴冰雹',99:'雷阵雨伴冰雹'}[c] || '未知');
  const codeIcon = c => c===0?'sun.max.fill':c<=2?'cloud.sun.fill':c===3?'cloud.fill':(c===45||c===48)?'cloud.fog.fill':c>=71&&c<=86?'cloud.snow.fill':c>=95?'cloud.bolt.rain.fill':'cloud.rain.fill';

  let w, aqi = null;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FShanghai&forecast_days=6`;
    w = await (await ctx.http.get(url)).json();
    const aq = await (await ctx.http.get(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi&timezone=Asia%2FShanghai`)).json();
    aqi = aq && aq.current ? aq.current.us_aqi : null;
  } catch (e) {
    return { type: 'widget', backgroundColor: BG, padding: 14, children: [txt(city + ' 天气', 15, C, 'semibold'), txt('数据获取失败，稍后刷新', 12, SUB)] };
  }

  if (!w || !w.current || !w.hourly) return { type: 'widget', backgroundColor: BG, padding: 14, children: [txt(city + ' 天气', 15, C, 'semibold'), txt('数据获取失败，稍后刷新', 12, SUB)] };
  const now = new Date();
  const cur = w.current;
  // 农历
  let lunar = '';
  try {
    lunar = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' }).format(now);
  } catch (e) {}
  const weekNum = Math.ceil((((now - new Date(now.getFullYear(),0,1)) / 86400000) + new Date(now.getFullYear(),0,1).getDay() + 1) / 7);
  // 节气/节日倒计时 (近似日期)
  const events = [['元旦',1,1],['小寒',1,5],['大寒',1,20],['立春',2,4],['雨水',2,19],['惊蛰',3,5],['春分',3,20],['清明',4,4],['谷雨',4,20],['立夏',5,5],['小满',5,21],['芒种',6,5],['夏至',6,21],['小暑',7,7],['大暑',7,22],['立秋',8,7],['处暑',8,23],['白露',9,7],['秋分',9,23],['寒露',10,8],['霜降',10,23],['立冬',11,7],['小雪',11,22],['大雪',12,7],['冬至',12,22]];
  const upcoming = events.map(([n,m,d]) => {
    let t = new Date(now.getFullYear(), m-1, d);
    if (t < new Date(now.getFullYear(), now.getMonth(), now.getDate())) t = new Date(now.getFullYear()+1, m-1, d);
    return { n, m, d, days: Math.round((t - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000) };
  }).sort((a,b) => a.days - b.days).slice(0,3);

  const aqiText = aqi == null ? '' : `AQI ${Math.round(aqi)} ${aqi<=50?'优':aqi<=100?'良':aqi<=150?'轻度':aqi<=200?'中度':'重度'}`;
  const left = col([
    row([txt(city, 13, C, 'semibold'), aqiText ? txt(aqiText, 10, '#f59e0b', 'semibold') : txt('',10)]),
    ...upcoming.map(e => txt(`▎${e.n} ${e.m}/${e.d} · ${e.days===0?'今天':e.days+'天后'}`, 11, SUB)),
  ], 4);

  // 逐小时: 当前小时起 5 个
  const hIdx = Math.max(0, w.hourly.time.findIndex(t => new Date(t) >= now) - 1);
  const hours = [];
  for (let i = 0; i < 5; i++) {
    const j = hIdx + i; if (!w.hourly.time[j]) break;
    hours.push(col([
      txt(i===0?'现在':new Date(w.hourly.time[j]).getHours()+'时', 10, SUB),
      { type: 'image', src: 'sf-symbol:' + codeIcon(w.hourly.weather_code[j]), width: 16, height: 16, color: '#8b9cf9' },
      txt(Math.round(w.hourly.temperature_2m[j]) + '°', 11, C),
    ], 2));
  }
  const right = col([
    row([
      { type: 'image', src: 'sf-symbol:' + codeIcon(cur.weather_code), width: 18, height: 18, color: '#8b9cf9' },
      txt(codeText(cur.weather_code) + ' ' + Math.round(cur.temperature_2m) + '°', 15, C, 'semibold'),
      txt(`体感${Math.round(cur.apparent_temperature)}° 💧${cur.relative_humidity_2m}%`, 10, SUB),
    ]),
    txt(`${now.getMonth()+1}月${now.getDate()}日 · 农历${lunar} · 第${weekNum}周`, 10, SUB),
    row(hours, 10),
  ], 4);

  const dayNames = ['周日','周一','周二','周三','周四','周五','周六'];
  const days = [];
  for (let i = 0; i < 5; i++) {
    const d = new Date(w.daily.time[i] + 'T00:00:00');
    days.push({ type: 'stack', direction: 'column', alignItems: 'center', gap: 2, flex: 1, children: [
      txt(i===0?'今天':dayNames[d.getDay()], 11, C),
      { type: 'image', src: 'sf-symbol:' + codeIcon(w.daily.weather_code[i]), width: 18, height: 18, color: '#f59e0b' },
      txt(`${Math.round(w.daily.temperature_2m_min[i])}°/${Math.round(w.daily.temperature_2m_max[i])}°`, 11, SUB),
    ]});
  }

  return {
    type: 'widget',
    backgroundColor: BG,
    padding: [12, 14],
    gap: 8,
    refreshAfter: new Date(Date.now() + 30*60000).toISOString(),
    children: [
      row([left, { type: 'spacer' }, right], 8),
      row(days, 4),
    ],
  };
}
