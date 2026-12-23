// Egern 天气日程小组件 (彩云天气, 需自备 token)
// env: CITY 城市名, LAT 纬度, LON 经度, CAIYUN_TOKEN 彩云 token
export default async function (ctx) {
  const env = ctx.env || {};
  let city = (env.CITY || '').trim();
  let lat = '', lon = '';
  const mode = (!city || city === '自动') ? 'ip' : 'city';
  if (!city || city === '自动') city = '福州';
  const token = env.CAIYUN_TOKEN || '';
  const C = { light: '#1c1c1e', dark: '#ffffff' };
  const SUB = { light: '#6b7280', dark: '#c7cbd1' };
  const BG = { light: '#ffffff', dark: '#1b2340' };
  const txt = (text, size, color, weight) => ({ type: 'text', text, font: { size, weight: weight || 'regular' }, textColor: color || C, maxLines: 1, minScale: 0.7 });
  const col = (children, gap) => ({ type: 'stack', direction: 'column', alignItems: 'start', gap: gap || 2, children });
  const row = (children, gap) => ({ type: 'stack', direction: 'row', alignItems: 'center', gap: gap || 6, children });
  const fail = msg => ({ type: 'widget', backgroundColor: BG, padding: 14, children: [txt(city + ' 天气', 15, C, 'semibold'), txt(msg, 12, SUB)] });
  if (!token) return fail('请在模块 Env 填 CAIYUN_TOKEN');

  const skyText = s => ({CLEAR_DAY:'晴',CLEAR_NIGHT:'晴',PARTLY_CLOUDY_DAY:'多云',PARTLY_CLOUDY_NIGHT:'多云',CLOUDY:'阴',LIGHT_HAZE:'轻雾霾',MODERATE_HAZE:'中雾霾',HEAVY_HAZE:'重雾霾',LIGHT_RAIN:'小雨',MODERATE_RAIN:'中雨',HEAVY_RAIN:'大雨',STORM_RAIN:'暴雨',FOG:'雾',LIGHT_SNOW:'小雪',MODERATE_SNOW:'中雪',HEAVY_SNOW:'大雪',STORM_SNOW:'暴雪',DUST:'浮尘',SAND:'沙尘',WIND:'大风'}[s] || s);
  const skyIcon = s => s.startsWith('CLEAR') ? (s.endsWith('NIGHT')?'moon.stars.fill':'sun.max.fill') : s.startsWith('PARTLY') ? (s.endsWith('NIGHT')?'cloud.moon.fill':'cloud.sun.fill') : s==='CLOUDY'?'cloud.fill' : s.includes('SNOW')?'cloud.snow.fill' : s.includes('RAIN')?'cloud.rain.fill' : s==='FOG'||s.includes('HAZE')?'cloud.fog.fill' : 'cloud.fill';

  if (mode === 'ip') {
    // IP 自动定位 (开代理时为节点城市)
    try {
      const ip = await (await ctx.http.get('https://ipapi.co/json/')).json();
      if (ip && ip.latitude) { lat = ip.latitude; lon = ip.longitude; city = ip.city || city; }
    } catch (e) {}
    if (!lat) {
      try {
        const ip2 = await (await ctx.http.get('https://freeipapi.com/api/json')).json();
        if (ip2 && ip2.latitude) { lat = ip2.latitude; lon = ip2.longitude; city = ip2.cityName || city; }
      } catch (e) {}
    }
  }
  if (!lat || !lon) {
    // 按城市名查坐标 (Open-Meteo 地理编码, 免 Key)
    try {
      const g = await (await ctx.http.get('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(city) + '&count=1&language=zh')).json();
      if (g && g.results && g.results[0]) { lat = g.results[0].latitude; lon = g.results[0].longitude; }
    } catch (e) {}
    if (!lat || !lon) {
      // 县城 Open-Meteo 查不到时用 OSM Nominatim
      try {
        for (const q of [city, city + '县', city + '市']) {
          const n = await (await ctx.http.get('https://nominatim.openstreetmap.org/search?q=' + encodeURIComponent(q) + '&format=json&limit=1&accept-language=zh')).json();
          if (n && n[0]) { lat = n[0].lat; lon = n[0].lon; break; }
        }
      } catch (e) {}
    }
    if (!lat || !lon) {
      const known = { '普格': [27.42, 102.54], '普格县': [27.42, 102.54] };
      if (known[city]) { lat = known[city][0]; lon = known[city][1]; }
    }
    if (!lat || !lon) return fail('定位失败，请填城市名');
  }
  let r;
  try {
    const url = `https://api.caiyunapp.com/v2.6/${token}/${lon},${lat}/weather?hourlysteps=24&dailysteps=6&alert=true`;
    r = await (await ctx.http.get(url)).json();
  } catch (e) { return fail('数据获取失败，稍后刷新'); }
  if (!r || r.status !== 'ok' || !r.result) return fail('彩云返回异常，检查 token');

  const res = r.result, rt = res.realtime, now = new Date();
  let lunar = '';
  try { lunar = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' }).format(now); } catch (e) {}
  const weekNum = Math.ceil((((now - new Date(now.getFullYear(),0,1)) / 86400000) + new Date(now.getFullYear(),0,1).getDay() + 1) / 7);
  const events = [['元旦',1,1],['小寒',1,5],['大寒',1,20],['立春',2,4],['雨水',2,19],['惊蛰',3,5],['春分',3,20],['清明',4,4],['谷雨',4,20],['立夏',5,5],['小满',5,21],['芒种',6,5],['夏至',6,21],['小暑',7,7],['大暑',7,22],['立秋',8,7],['处暑',8,23],['白露',9,7],['秋分',9,23],['寒露',10,8],['霜降',10,23],['立冬',11,7],['小雪',11,22],['大雪',12,7],['冬至',12,22]];
  const upcoming = events.map(([n,m,d]) => {
    let t = new Date(now.getFullYear(), m-1, d);
    if (t < new Date(now.getFullYear(), now.getMonth(), now.getDate())) t = new Date(now.getFullYear()+1, m-1, d);
    return { n, m, d, days: Math.round((t - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000) };
  }).sort((a,b) => a.days - b.days).slice(0,3);

  const aqi = rt.air_quality && rt.air_quality.aqi ? rt.air_quality.aqi.chn : null;
  const aqiText = aqi == null ? '' : `AQI ${Math.round(aqi)} ${aqi<=50?'优':aqi<=100?'良':aqi<=150?'轻度':aqi<=200?'中度':'重度'}`;
  const left = col([
    row([txt(city, 13, C, 'semibold'), aqiText ? txt(aqiText, 10, '#f59e0b', 'semibold') : txt('',10)]),
    ...upcoming.map(e => txt(`▎${e.n} ${e.m}/${e.d} · ${e.days===0?'今天':e.days+'天后'}`, 11, SUB)),
  ], 4);

  const hours = [];
  const ht = res.hourly.temperature, hs = res.hourly.skycon;
  for (let i = 0; i < Math.min(5, ht.length); i++) {
    hours.push({ type: 'stack', direction: 'column', alignItems: 'center', gap: 2, children: [
      txt(i===0?'现在':new Date(ht[i].datetime).getHours()+'时', 10, SUB),
      { type: 'image', src: 'sf-symbol:' + skyIcon(hs[i].value), width: 16, height: 16, color: '#8b9cf9' },
      txt(Math.round(ht[i].value) + '°', 11, C),
    ]});
  }
  const right = { type: 'stack', direction: 'column', alignItems: 'start', gap: 4, flex: 1, children: [
    { type: 'stack', direction: 'row', children: [{ type: 'spacer' },
      { type: 'image', src: 'sf-symbol:' + skyIcon(rt.skycon), width: 18, height: 18, color: '#8b9cf9' },
      txt(skyText(rt.skycon) + ' ' + Math.round(rt.temperature) + '°', 15, C, 'semibold'),
      txt(`体感${Math.round(rt.apparent_temperature)}° 💧${Math.round(rt.humidity*100)}%`, 10, SUB),
      { type: 'spacer' }] },
    { type: 'stack', direction: 'row', children: [{ type: 'spacer' }, txt(`${now.getMonth()+1}月${now.getDate()}日 · 农历${lunar} · 第${weekNum}周`, 10, SUB), { type: 'spacer' }] },
    { type: 'stack', direction: 'row', children: hours.flatMap((h,i) => i ? [{ type: 'spacer' }, h] : [h]) },
  ] };

  const dayNames = ['周日','周一','周二','周三','周四','周五','周六'];
  const days = [];
  const dt = res.daily.temperature, ds = res.daily.skycon;
  for (let i = 0; i < Math.min(5, dt.length); i++) {
    const d = new Date(dt[i].date);
    days.push({ type: 'stack', direction: 'column', alignItems: 'center', gap: 2, children: [
      txt(i===0?'今天':dayNames[d.getDay()], 11, C),
      { type: 'image', src: 'sf-symbol:' + skyIcon(ds[i].value), width: 18, height: 18, color: '#f59e0b' },
      txt(`${Math.round(dt[i].min)}°/${Math.round(dt[i].max)}°`, 11, SUB),
    ]});
  }
  const children = [row([left, right], 12), { type: 'stack', direction: 'row', children: days.flatMap((d,i) => i ? [{ type: 'spacer' }, d] : [d]) }];
  const rain = res.minutely && res.minutely.description;
  if (rain) children.push({ type: 'stack', direction: 'row', children: [{ type: 'spacer' }, txt(rain, 10, SUB), { type: 'spacer' }] });

  return { type: 'widget', backgroundColor: BG, padding: [12, 14], gap: 8,
    refreshAfter: new Date(Date.now() + 30*60000).toISOString(), children };
}
