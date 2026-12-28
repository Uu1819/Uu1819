// 天气面板 Surge generic
const args = {};
($argument || "").split("&").forEach(p => { const [k, v] = p.split("="); args[k] = decodeURIComponent(v || ""); });
let city = (args.city || "").trim();
const mode = (!city || city === "自动") ? "ip" : "city";
if (!city || city === "自动") city = "福州";
const token = args.token || "";
const done = (title, content) => $done({ title, content, icon: "cloud.sun.fill", "icon-color": "#0ea5e9" });
if (!token) { done(city + " 天气", "请在模块参数填彩云 Token"); }
else {
  const skyText = s => ({CLEAR_DAY:'晴',CLEAR_NIGHT:'晴',PARTLY_CLOUDY_DAY:'多云',PARTLY_CLOUDY_NIGHT:'多云',CLOUDY:'阴',LIGHT_HAZE:'轻雾霾',MODERATE_HAZE:'中雾霾',HEAVY_HAZE:'重雾霾',LIGHT_RAIN:'小雨',MODERATE_RAIN:'中雨',HEAVY_RAIN:'大雨',STORM_RAIN:'暴雨',FOG:'雾',LIGHT_SNOW:'小雪',MODERATE_SNOW:'中雪',HEAVY_SNOW:'大雪',STORM_SNOW:'暴雪',DUST:'浮尘',SAND:'沙尘',WIND:'大风'}[s] || s);
  const get = (u, cb) => $httpClient.get(u, (e, r, d) => { try { cb(JSON.parse(d)); } catch (_) { cb(null); } });
  let lat = args.lat || "", lon = args.lon || "";
  const fetchWeather = () => {
    if (!lat || !lon) { done(city + " 天气", "定位失败，请填城市名"); return; }
    get(`https://api.caiyunapp.com/v2.6/${token}/${lon},${lat}/weather?hourlysteps=24&dailysteps=6&alert=true`, r => {
      if (!r || r.status !== "ok") { done(city + " 天气", "彩云返回异常，检查 token"); return; }
      const rt = r.result.realtime, dt = r.result.daily.temperature;
      const aqi = rt.air_quality && rt.air_quality.aqi ? Math.round(rt.air_quality.aqi.usa) : null;
      done("➤ " + city, `${Math.round(rt.temperature)}° ${skyText(rt.skycon)}\n高 ${Math.round(dt[0].max)}° 低 ${Math.round(dt[0].min)}° 体感 ${Math.round(rt.apparent_temperature)}°\n湿度 ${Math.round(rt.humidity*100)}%${aqi != null ? " AQI " + aqi : ""}`);
    });
  };
  if (mode === "ip" && !lat) {
    get("https://ipapi.co/json/", ip => {
      if (ip && ip.latitude) { lat = ip.latitude; lon = ip.longitude; city = ip.city || city; fetchWeather(); }
      else get("https://freeipapi.com/api/json", ip2 => {
        if (ip2 && ip2.latitude) { lat = ip2.latitude; lon = ip2.longitude; city = ip2.cityName || city; }
        fetchWeather();
      });
    });
  } else if (!lat) {
    get("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(city) + "&count=1&language=zh", g => {
      if (g && g.results && g.results[0]) { lat = g.results[0].latitude; lon = g.results[0].longitude; }
      fetchWeather();
    });
  } else fetchWeather();
}
