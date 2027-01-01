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
  const lunarOf = date => {
    const info = [0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,0x06566,0x0d4a0,0x0ea50,0x06e95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x055c0,0x0ab60,0x096d5,0x092e0,0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0];
    const leapMonth = y => info[y-1900] & 0xf;
    const leapDays = y => leapMonth(y) ? ((info[y-1900] & 0x10000) ? 30 : 29) : 0;
    const monthDays = (y, m) => (info[y-1900] & (0x10000 >> m)) ? 30 : 29;
    const yearDays = y => { let s = 348; for (let i = 0x8000; i > 8; i >>= 1) s += (info[y-1900] & i) ? 1 : 0; return s + leapDays(y); };
    let offset = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(1900, 0, 31)) / 86400000);
    let y = 1900, temp = 0;
    for (; y < 2100 && offset > 0; y++) { temp = yearDays(y); offset -= temp; }
    if (offset < 0) { offset += temp; y--; }
    const leap = leapMonth(y);
    let isLeap = false, m = 1;
    for (; m < 13 && offset > 0; m++) {
      if (leap > 0 && m === leap + 1 && !isLeap) { m--; isLeap = true; temp = leapDays(y); }
      else temp = monthDays(y, m);
      if (isLeap && m === leap + 1) isLeap = false;
      offset -= temp;
    }
    if (offset === 0 && leap > 0 && m === leap + 1) { if (isLeap) isLeap = false; else { isLeap = true; m--; } }
    if (offset < 0) { offset += temp; m--; }
    const months = ['正','二','三','四','五','六','七','八','九','十','冬','腊'];
    const d1 = ['初','十','廿','三'], d2 = ['一','二','三','四','五','六','七','八','九','十'];
    const day = offset + 1;
    const dayStr = day === 10 ? '初十' : day === 20 ? '二十' : day === 30 ? '三十' : d1[Math.floor(day/10)] + d2[(day-1)%10];
    return (isLeap ? '闰' : '') + months[m-1] + '月' + dayStr;
  };
  let lunar = '';
  try { lunar = lunarOf(now); } catch (e) {}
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
      txt(i===1?'明天':dayNames[d.getDay()], 'micro', i===1?{color:'#2563eb',weight:'semibold'}:{color:'secondary'}),
      { type: 'hstack', spacing: 3, children: [
        { type: 'icon', symbol: skyIcon(ds[i].value), size: 14, color: '#f59e0b' },
        txt(skyText(ds[i].value), 'micro', { color: 'secondary', lines: 1 }) ] },
      txt(`${Math.round(dt[i].max)}° ${Math.round(dt[i].min)}°`, 'micro', { lines: 1 })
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
    view: { type: 'vstack', spacing: 6, padding: { h: 14, v: 2 }, children: [
      { type: 'hstack', spacing: 0, children: [
        { type: 'vstack', align: 'leading', frame: { maxWidth: 'infinity' }, children: [
          txt('➤ ' + city, 'caption', { weight: 'semibold', color: '#2563eb' }) ] },
        { type: 'vstack', align: 'center', frame: { maxWidth: 'infinity' }, children: [
          txt(timeStr, 'micro', { color: 'secondary', align: 'center', padding: { leading: 24 } }) ] },
        { type: 'vstack', align: 'trailing', frame: { maxWidth: 'infinity' }, children: [
          txt(' ', 'micro', { color: '#00000000' }) ] } ] },
      { type: 'hstack', spacing: 6, children: [
        txt(Math.round(rt.temperature) + '°', 'hero', { weight: 'bold', monospacedDigits: true }),
        { type: 'icon', symbol: skyIcon(rt.skycon), size: 30, color: '#8b9cf9' },
        { type: 'spacer' },
        { type: 'vstack', spacing: 2, align: 'leading', children: [
          txt(`${now.getMonth()+1}月${now.getDate()}日 · ${dayNames[now.getDay()]}`, 'micro', { color: 'secondary' }),
          txt('农历' + lunar, 'micro', { color: '#e11d48' }) ] },
        { type: 'spacer' },
        { type: 'vstack', spacing: 2, align: 'trailing', children: [
          txt(skyText(rt.skycon), 'body', { weight: 'semibold' }),
          txt(`高 ${Math.round(dt[0].max)}°  低 ${Math.round(dt[0].min)}°`, 'micro', { color: 'secondary' }) ] }
      ]},
      { type: 'hstack', spacing: 6, children: [
        { type: 'vstack', spacing: 3, align: 'leading', children: [
          txt(`🌡 体感 ${Math.round(rt.apparent_temperature)}°`, 'micro', { color: '#ea580c' }),
          txt(`👁 能见度 ${rt.visibility}km`, 'micro', { color: '#4f46e5' }) ] },
        { type: 'spacer' },
        { type: 'vstack', spacing: 3, align: 'leading', children: [
          txt(`💨 ${windDir(rt.wind.direction)} ${windLevel(rt.wind.speed)}级`, 'micro', { color: '#0d9488' }),
          txt(`🌧 降水 ${rt.precipitation.local.intensity}mm`, 'micro', { color: '#0284c7' }) ] },
        { type: 'spacer' },
        { type: 'vstack', spacing: 3, align: 'trailing', children: [
          txt('✦ ' + aqiText, 'micro', { color: '#059669' }),
          txt(`💧 湿度 ${Math.round(rt.humidity*100)}%`, 'micro', { color: '#0891b2' }) ] }
      ]},
      { type: 'hstack', spacing: 2, children: days.flatMap((d,i) => i ? [{ type: 'spacer' }, d] : [d]) } 
    ]}
  };
}
