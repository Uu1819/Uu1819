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
    if (env.LAT && env.LON) { lat = env.LAT; lon = env.LON; }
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

  const aqi = rt.air_quality && rt.air_quality.aqi ? rt.air_quality.aqi.usa : null;
  const aqiText = aqi == null ? '' : `AQI ${aqi<=50?'优':aqi<=100?'良':aqi<=150?'轻度':aqi<=200?'中度':'重度'} ${Math.round(aqi)}`;
  const dayNames = ['周日','周一','周二','周三','周四','周五','周六'];
  const dt = res.daily.temperature, ds = res.daily.skycon;
  const windDir = d => ['北','东北','东','东南','南','西南','西','西北'][Math.round(d/45)%8] + '风';
  const windLevel = v => v<0.3?0:v<1.6?1:v<3.4?2:v<5.5?3:v<8?4:v<10.8?5:v<13.9?6:7;
  const timeStr = String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  const top = { type: 'stack', direction: 'row', children: [
    txt('➤ ' + city, 13, '#2563eb', 'semibold'), { type: 'spacer' }, txt(timeStr, 11, SUB) ] };
  const mid = { type: 'stack', direction: 'row', alignItems: 'center', children: [
    txt(Math.round(rt.temperature) + '°', 40, C, 'bold'),
    { type: 'image', src: 'sf-symbol:' + skyIcon(rt.skycon), width: 36, height: 36, color: '#8b9cf9' },
    { type: 'spacer' },
    col([txt(`${now.getMonth()+1}月${now.getDate()}日 · ${dayNames[now.getDay()]}`, 12, SUB),
         txt('农历' + lunar, 11, '#e11d48')], 2),
    { type: 'spacer' },
    { type: 'stack', direction: 'column', alignItems: 'end', gap: 2, children: [
      txt(skyText(rt.skycon), 16, C, 'semibold'),
      txt(`高 ${Math.round(dt[0].max)}°  低 ${Math.round(dt[0].min)}°`, 12, SUB) ] },
  ] };
  const info = { type: 'stack', direction: 'row', children: [
    col([txt(`🌡 体感 ${Math.round(rt.apparent_temperature)}°`, 11, '#ea580c'),
         txt(`👁 能见度 ${rt.visibility}km`, 11, '#4f46e5')], 3),
    { type: 'spacer' },
    col([txt(`💨 ${windDir(rt.wind.direction)} ${windLevel(rt.wind.speed)}级`, 11, '#0d9488'),
         txt(`🌧 降水 ${rt.precipitation.local.intensity}mm`, 11, '#0284c7')], 3),
    { type: 'spacer' },
    { type: 'stack', direction: 'column', alignItems: 'end', gap: 3, children: [
      txt('✦ ' + aqiText, 11, '#059669'),
      txt(`💧 湿度 ${Math.round(rt.humidity*100)}%`, 11, '#0891b2') ] },
  ] };
  const days = [];
  for (let i = 1; i < Math.min(6, dt.length); i++) {
    const d = new Date(dt[i].date);
    days.push({ type: 'stack', direction: 'column', alignItems: 'center', gap: 2, children: [
      txt(i===1?'明天':dayNames[d.getDay()], 12, i===1?'#2563eb':SUB, i===1?'semibold':'regular'),
      { type: 'stack', direction: 'row', gap: 3, children: [
        { type: 'image', src: 'sf-symbol:' + skyIcon(ds[i].value), width: 18, height: 18, color: '#f59e0b' },
        txt(skyText(ds[i].value), 11, SUB) ] },
      txt(`${Math.round(dt[i].max)}° ${Math.round(dt[i].min)}°`, 12, C),
    ]});
  }
  const children = [top, mid, info,
    { type: 'stack', direction: 'row', children: days.flatMap((d,i) => i ? [{ type: 'spacer' }, d] : [d]) }];
  return { type: 'widget', backgroundColor: BG, padding: [12, 14], gap: 8,
    refreshAfter: new Date(Date.now() + 30*60000).toISOString(), children };
}
