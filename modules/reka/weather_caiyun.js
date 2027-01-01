export default async function (ctx) {
  const args = ctx.args || {};
  let city = (args.city || '').trim();
  const mode = (!city || city === '自动') ? 'ip' : 'city';
  if (!city || city === '自动') city = '福州';
  const token = args.token || '';
  let lat = '', lon = '';
  const fail = msg => ({ title: city + ' 天气', icon: 'cloud.sun.fill', content: msg, tone: 'warn', layout: 'list', cards: [{ id: 'status', label: city + ' 天气', value: msg, icon: 'exclamationmark.triangle.fill', tone: 'warn' }] });
  if (!token) return fail('请在模块参数填彩云 Token');
  const skyText = s => ({CLEAR_DAY:'晴',CLEAR_NIGHT:'晴',PARTLY_CLOUDY_DAY:'多云',PARTLY_CLOUDY_NIGHT:'多云',CLOUDY:'阴',LIGHT_HAZE:'轻雾霾',MODERATE_HAZE:'中雾霾',HEAVY_HAZE:'重雾霾',LIGHT_RAIN:'小雨',MODERATE_RAIN:'中雨',HEAVY_RAIN:'大雨',STORM_RAIN:'暴雨',FOG:'雾',LIGHT_SNOW:'小雪',MODERATE_SNOW:'中雪',HEAVY_SNOW:'大雪',STORM_SNOW:'暴雪',DUST:'浮尘',SAND:'沙尘',WIND:'大风'}[s] || s);
  const skyIcon = s => s.startsWith('CLEAR') ? (s.endsWith('NIGHT')?'moon.stars.fill':'sun.max.fill') : s.startsWith('PARTLY') ? (s.endsWith('NIGHT')?'cloud.moon.fill':'cloud.sun.fill') : s==='CLOUDY'?'cloud.fill' : s.includes('SNOW')?'cloud.snow.fill' : s.includes('RAIN')?'cloud.rain.fill' : s==='FOG'||s.includes('HAZE')?'cloud.fog.fill' : 'cloud.fill';
  const get = async u => (await reka.fetch(u, { timeout: 10 })).json();
  if (mode === 'ip') {
    try { const ip = await get('https://ipapi.co/json/'); if (ip && ip.latitude) { lat = ip.latitude; lon = ip.longitude; city = ip.city || city; } } catch (e) {}
    if (!lat) { try { const ip2 = await get('https://freeipapi.com/api/json'); if (ip2 && ip2.latitude) { lat = ip2.latitude; lon = ip2.longitude; city = ip2.cityName || city; } } catch (e) {} }
  }
  if (!lat || !lon) {
    try { const g = await get('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(city) + '&count=1&language=zh'); if (g && g.results && g.results[0]) { lat = g.results[0].latitude; lon = g.results[0].longitude; } } catch (e) {}
    if (!lat || !lon) {
      try { for (const q of [city, city + '县', city + '市']) { const n = await get('https://nominatim.openstreetmap.org/search?q=' + encodeURIComponent(q) + '&format=json&limit=1&accept-language=zh'); if (n && n[0]) { lat = n[0].lat; lon = n[0].lon; break; } } } catch (e) {}
    }
    if (args.lat && args.lon) { lat = args.lat; lon = args.lon; }
    if (!lat || !lon) return fail('定位失败，请填城市名');
  }
  let r;
  try { r = await get(`https://api.caiyunapp.com/v2.6/${token}/${lon},${lat}/weather?hourlysteps=24&dailysteps=6&alert=true`); }
  catch (e) { return fail('数据获取失败，稍后刷新'); }
  if (!r || r.status !== 'ok' || !r.result) return fail('彩云返回异常，检查 token');
  const res = r.result, rt = res.realtime, now = new Date();
  let lunar = '';
  try { lunar = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' }).format(now); } catch (e) {}
  const aqi = rt.air_quality && rt.air_quality.aqi ? rt.air_quality.aqi.usa : null;
  const aqiText = aqi == null ? '' : `AQI ${aqi<=50?'优':aqi<=100?'良':aqi<=150?'轻度':aqi<=200?'中度':'重度'} ${Math.round(aqi)}`;
  const dayNames = ['周日','周一','周二','周三','周四','周五','周六'];
  const dt = res.daily.temperature, ds = res.daily.skycon;
  const windDir = d => ['北','东北','东','东南','南','西南','西','西北'][Math.round(d/45)%8] + '风';
  const windLevel = v => v<0.3?0:v<1.6?1:v<3.4?2:v<5.5?3:v<8?4:v<10.8?5:v<13.9?6:7;
  const timeStr = String(now.getHours()).padStart(2,'0') + ':' + String(now.getMinutes()).padStart(2,'0');
  const txt = (text, style, extra) => Object.assign({ type: 'text', text, style: style || 'body' }, extra || {});
  const days = [];
  for (let i = 1; i < Math.min(6, dt.length); i++) {
    const d = new Date(dt[i].date);
    days.push({ type: 'vstack', spacing: 2, align: 'center', children: [
      txt(i===1?'明天':dayNames[d.getDay()], 'caption', i===1?{weight:'semibold',color:'tide'}:{color:'secondary'}),
      { type: 'icon', symbol: skyIcon(ds[i].value), size: 18, color: '#f59e0b' },
      txt(skyText(ds[i].value), 'micro', { color: 'secondary' }),
      txt(`${Math.round(dt[i].max)}° ${Math.round(dt[i].min)}°`, 'caption', { monospacedDigits: true })
    ]});
  }
  return {
    title: '➤ ' + city,
    icon: skyIcon(rt.skycon),
    tone: 'accent',
    chrome: 'minimal',
    layout: 'hero-grid',
    cards: [
      { id: 'temp', label: city + ' ' + skyText(rt.skycon), value: Math.round(rt.temperature) + '°', subtitle: `高 ${Math.round(dt[0].max)}° 低 ${Math.round(dt[0].min)}°`, icon: skyIcon(rt.skycon), tone: 'accent' },
      { id: 'feel', label: '体感', value: Math.round(rt.apparent_temperature) + '°', icon: 'thermometer.medium' },
      { id: 'aqi', label: 'AQI', value: aqiText || '-', icon: 'aqi.medium' },
      { id: 'humidity', label: '湿度', value: Math.round(rt.humidity*100) + '%', icon: 'humidity.fill' },
      { id: 'wind', label: '风', value: windDir(rt.wind.direction) + ' ' + windLevel(rt.wind.speed) + '级', icon: 'wind' }
    ],
    content: `${Math.round(rt.temperature)}° ${skyText(rt.skycon)} 高 ${Math.round(dt[0].max)}° 低 ${Math.round(dt[0].min)}° ${aqiText}`,
    view: { type: 'vstack', spacing: 8, children: [
      { type: 'hstack', spacing: 6, children: [ txt('➤ ' + city, 'headline', { color: 'tide', weight: 'semibold' }), { type: 'spacer' }, txt(timeStr, 'caption', { color: 'secondary' }) ] },
      { type: 'hstack', spacing: 8, children: [
        txt(Math.round(rt.temperature) + '°', 'hero', { weight: 'bold', monospacedDigits: true }),
        { type: 'icon', symbol: skyIcon(rt.skycon), size: 36, color: '#8b9cf9' },
        { type: 'spacer' },
        { type: 'vstack', spacing: 2, align: 'leading', children: [
          txt(`${now.getMonth()+1}月${now.getDate()}日 · ${dayNames[now.getDay()]}`, 'caption', { color: 'secondary' }),
          txt('农历' + lunar, 'caption', { color: '#e11d48' }) ] },
        { type: 'spacer' },
        { type: 'vstack', spacing: 2, align: 'trailing', children: [
          txt(skyText(rt.skycon), 'headline', { weight: 'semibold' }),
          txt(`高 ${Math.round(dt[0].max)}°  低 ${Math.round(dt[0].min)}°`, 'caption', { color: 'secondary' }) ] }
      ]},
      { type: 'hstack', spacing: 6, children: [
        { type: 'vstack', spacing: 3, align: 'leading', children: [
          txt(`🌡 体感 ${Math.round(rt.apparent_temperature)}°`, 'caption', { color: '#ea580c' }),
          txt(`👁 能见度 ${rt.visibility}km`, 'caption', { color: '#4f46e5' }) ] },
        { type: 'spacer' },
        { type: 'vstack', spacing: 3, align: 'leading', children: [
          txt(`💨 ${windDir(rt.wind.direction)} ${windLevel(rt.wind.speed)}级`, 'caption', { color: '#0d9488' }),
          txt(`🌧 降水 ${rt.precipitation.local.intensity}mm`, 'caption', { color: '#0284c7' }) ] },
        { type: 'spacer' },
        { type: 'vstack', spacing: 3, align: 'trailing', children: [
          txt('✦ ' + aqiText, 'caption', { color: '#059669' }),
          txt(`💧 湿度 ${Math.round(rt.humidity*100)}%`, 'caption', { color: '#0891b2' }) ] }
      ]},
      { type: 'divider' },
      { type: 'hstack', spacing: 6, children: days.flatMap((d,i) => i ? [{ type: 'spacer' }, d] : [d]) }
    ]}
  };
}
