
// 全国油价 Reka 面板 (数据源 m.qiyoujiage.com + 东方财富/金联创预测, 原 IBL3ND/module Oil_Widget Egern 版移植)
export default async function (ctx) {
  const args = ctx.args || {};
  const REGION_MAP = {
    '北京': 'beijing',
    '上海': 'shanghai',
    '天津': 'tianjin',
    '重庆': 'chongqing',
    '广东-深圳': 'guangdong/shenzhen',
    '广东-广州': 'guangdong/guangzhou',
    '广东-韶关': 'guangdong/shaoguan',
    '广东-珠海': 'guangdong/zhuhai',
    '广东-汕头': 'guangdong/shantou',
    '广东-佛山': 'guangdong/foshan',
    '广东-江门': 'guangdong/jiangmen',
    '广东-湛江': 'guangdong/zhanjiang',
    '广东-茂名': 'guangdong/maoming',
    '广东-肇庆': 'guangdong/zhaoqing',
    '广东-惠州': 'guangdong/huizhou',
    '广东-梅州': 'guangdong/meizhou',
    '广东-汕尾': 'guangdong/shanwei',
    '广东-河源': 'guangdong/heyuan',
    '广东-阳江': 'guangdong/yangjiang',
    '广东-清远': 'guangdong/qingyuan',
    '广东-东莞': 'guangdong/dongguan',
    '广东-中山': 'guangdong/zhongshan',
    '广东-潮州': 'guangdong/chaozhou',
    '广东-揭阳': 'guangdong/jieyang',
    '广东-云浮': 'guangdong/yunfu',
    '江苏-南京': 'jiangsu/nanjing',
    '江苏-无锡': 'jiangsu/wuxi',
    '江苏-徐州': 'jiangsu/xuzhou',
    '江苏-常州': 'jiangsu/changzhou',
    '江苏-苏州': 'jiangsu/suzhou',
    '江苏-南通': 'jiangsu/nantong',
    '江苏-连云港': 'jiangsu/lianyungang',
    '江苏-淮安': 'jiangsu/huaian',
    '江苏-盐城': 'jiangsu/yancheng',
    '江苏-扬州': 'jiangsu/yangzhou',
    '江苏-镇江': 'jiangsu/zhenjiang',
    '江苏-泰州': 'jiangsu/taizhou',
    '江苏-宿迁': 'jiangsu/suqian',
    '浙江-杭州': 'zhejiang/hangzhou',
    '浙江-宁波': 'zhejiang/ningbo',
    '浙江-温州': 'zhejiang/wenzhou',
    '浙江-嘉兴': 'zhejiang/jiaxing',
    '浙江-湖州': 'zhejiang/huzhou',
    '浙江-绍兴': 'zhejiang/shaoxing',
    '浙江-金华': 'zhejiang/jinhua',
    '浙江-衢州': 'zhejiang/quzhou',
    '浙江-舟山': 'zhejiang/zhoushan',
    '浙江-台州': 'zhejiang/taizhou',
    '浙江-丽水': 'zhejiang/lishui',
    '山东-济南': 'shandong/jinan',
    '山东-青岛': 'shandong/qingdao',
    '山东-淄博': 'shandong/zibo',
    '山东-枣庄': 'shandong/zaozhuang',
    '山东-东营': 'shandong/dongying',
    '山东-烟台': 'shandong/yantai',
    '山东-潍坊': 'shandong/weifang',
    '山东-济宁': 'shandong/jining',
    '山东-泰安': 'shandong/taian',
    '山东-威海': 'shandong/weihai',
    '山东-日照': 'shandong/rizhao',
    '山东-莱芜': 'shandong/laiwu',
    '山东-临沂': 'shandong/linyi',
    '山东-德州': 'shandong/dezhou',
    '山东-聊城': 'shandong/liaocheng',
    '山东-滨州': 'shandong/binzhou',
    '山东-菏泽市': 'shandong/heze',
    '河南-郑州': 'henan/zhengzhou',
    '河南-开封': 'henan/kaifeng',
    '河南-洛阳': 'henan/luoyang',
    '河南-平顶山': 'henan/pingdingshan',
    '河南-安阳': 'henan/anyang',
    '河南-鹤壁': 'henan/hebi',
    '河南-新乡': 'henan/xinxiang',
    '河南-焦作': 'henan/jiaozuo',
    '河南-濮阳': 'henan/puyang',
    '河南-许昌': 'henan/xuchang',
    '河南-漯河': 'henan/luohe',
    '河南-三门峡': 'henan/sanmenxia',
    '河南-南阳': 'henan/nanyang',
    '河南-商丘': 'henan/shangqiu',
    '河南-信阳': 'henan/xinyang',
    '河南-周口': 'henan/zhoukou',
    '河南-驻马店': 'henan/zhumadian',
    '河北-石家庄': 'hebei/shijiazhuang',
    '河北-唐山': 'hebei/tangshan',
    '河北-秦皇岛': 'hebei/qinhuangdao',
    '河北-邯郸': 'hebei/handan',
    '河北-邢台': 'hebei/xingtai',
    '河北-保定': 'hebei/baoding',
    '河北-张家口': 'hebei/zhangjiakou',
    '河北-承德': 'hebei/chengde',
    '河北-沧州': 'hebei/cangzhou',
    '河北-廊坊': 'hebei/langfang',
    '河北-衡水': 'hebei/hengshui',
    '四川-成都': 'sichuan/chengdu',
    '四川-自贡': 'sichuan/zigong',
    '四川-攀枝花': 'sichuan/panzhihua',
    '四川-泸州': 'sichuan/luzhou',
    '四川-德阳': 'sichuan/deyang',
    '四川-绵阳': 'sichuan/mianyang',
    '四川-广元': 'sichuan/guangyuan',
    '四川-遂宁': 'sichuan/suining',
    '四川-内江': 'sichuan/neijiang',
    '四川-乐山': 'sichuan/leshan',
    '四川-南充': 'sichuan/nanchong',
    '四川-眉山': 'sichuan/meishan',
    '四川-宜宾': 'sichuan/yibin',
    '四川-广安': 'sichuan/guangan',
    '四川-达州': 'sichuan/dazhou',
    '四川-雅安': 'sichuan/yaan',
    '四川-巴中': 'sichuan/bazhong',
    '四川-资阳': 'sichuan/ziyang',
    '四川-阿坝': 'sichuan/aba',
    '四川-甘孜': 'sichuan/ganzi',
    '四川-凉山': 'sichuan/liangshan',
    '湖北-武汉': 'hubei/wuhan',
    '湖北-黄石': 'hubei/huangshi',
    '湖北-十堰': 'hubei/shiyan',
    '湖北-宜昌': 'hubei/yichang',
    '湖北-襄樊': 'hubei/xiangfan',
    '湖北-鄂州': 'hubei/ezhou',
    '湖北-荆门': 'hubei/jingmen',
    '湖北-孝感': 'hubei/xiaogan',
    '湖北-荆州': 'hubei/jingzhou',
    '湖北-黄冈': 'hubei/huanggang',
    '湖北-咸宁': 'hubei/xianning',
    '湖北-随州': 'hubei/suizhou',
    '湖北-恩施': 'hubei/enshi',
    '湖南-长沙': 'hunan/changsha',
    '湖南-株洲': 'hunan/zhuzhou',
    '湖南-湘潭': 'hunan/xiangtan',
    '湖南-衡阳': 'hunan/hengyang',
    '湖南-邵阳': 'hunan/shaoyang',
    '湖南-岳阳': 'hunan/yueyang',
    '湖南-常德': 'hunan/changde',
    '湖南-张家界': 'hunan/zhangjiajie',
    '湖南-益阳': 'hunan/yiyang',
    '湖南-郴州': 'hunan/chenzhou',
    '湖南-永州': 'hunan/yongzhou',
    '湖南-怀化': 'hunan/huaihua',
    '湖南-娄底': 'hunan/loudi',
    '湖南-湘西': 'hunan/xiangxi',
    '安徽-合肥': 'anhui/hefei',
    '安徽-芜湖': 'anhui/wuhu',
    '安徽-蚌埠': 'anhui/bengbu',
    '安徽-淮南': 'anhui/huainan',
    '安徽-马鞍山': 'anhui/maanshan',
    '安徽-淮北': 'anhui/huaibei',
    '安徽-铜陵': 'anhui/tongling',
    '安徽-安庆': 'anhui/anqing',
    '安徽-黄山': 'anhui/huangshan',
    '安徽-滁州': 'anhui/chuzhou',
    '安徽-阜阳': 'anhui/fuyang',
    '安徽-宿州': 'anhui/suzhou',
    '安徽-巢湖': 'anhui/chaohu',
    '安徽-六安': 'anhui/luan',
    '安徽-亳州': 'anhui/bozhou',
    '安徽-池州': 'anhui/chizhou',
    '安徽-宣城': 'anhui/xuancheng',
    '福建-福州': 'fujian/fuzhou',
    '福建-厦门': 'fujian/xiamen',
    '福建-莆田': 'fujian/putian',
    '福建-三明': 'fujian/sanming',
    '福建-泉州': 'fujian/quanzhou',
    '福建-漳州': 'fujian/zhangzhou',
    '福建-南平': 'fujian/nanping',
    '福建-龙岩': 'fujian/longyan',
    '福建-宁德': 'fujian/ningde',
    '江西-南昌': 'jiangxi/nanchang',
    '江西-景德镇': 'jiangxi/jingdezhen',
    '江西-萍乡': 'jiangxi/pingxiang',
    '江西-九江': 'jiangxi/jiujiang',
    '江西-新余': 'jiangxi/xinyu',
    '江西-鹰潭': 'jiangxi/yingtan',
    '江西-赣州': 'jiangxi/ganzhou',
    '江西-吉安': 'jiangxi/jian',
    '江西-宜春': 'jiangxi/yichun',
    '江西-抚州': 'jiangxi/fuzhou',
    '江西-上饶': 'jiangxi/shangrao',
    '辽宁-沈阳': 'liaoning/shenyang',
    '辽宁-大连': 'liaoning/dalian',
    '辽宁-鞍山': 'liaoning/anshan',
    '辽宁-抚顺': 'liaoning/fushun',
    '辽宁-本溪': 'liaoning/benxi',
    '辽宁-丹东': 'liaoning/dandong',
    '辽宁-锦州': 'liaoning/jinzhou',
    '辽宁-营口': 'liaoning/yingkou',
    '辽宁-阜新': 'liaoning/fuxin',
    '辽宁-辽阳': 'liaoning/liaoyang',
    '辽宁-盘锦': 'liaoning/panjin',
    '辽宁-铁岭': 'liaoning/tieling',
    '辽宁-朝阳': 'liaoning/chaoyang',
    '辽宁-葫芦岛': 'liaoning/huludao',
    '陕西-西安': 'shanxi-3/xian',
    '陕西-铜川': 'shanxi-3/tongchuan',
    '陕西-宝鸡': 'shanxi-3/baoji',
    '陕西-咸阳': 'shanxi-3/xianyang',
    '陕西-渭南': 'shanxi-3/weinan',
    '陕西-延安': 'shanxi-3/yanan',
    '陕西-汉中': 'shanxi-3/hanzhong',
    '陕西-榆林': 'shanxi-3/yulin',
    '陕西-安康': 'shanxi-3/ankang',
    '陕西-商洛': 'shanxi-3/shangluo',
    '海南-海口': 'hainan/haikou',
    '海南-三亚': 'hainan/sanya',
    '山西-太原': 'shanxi/taiyuan',
    '山西-大同': 'shanxi/datong',
    '山西-阳泉': 'shanxi/yangquan',
    '山西-长治': 'shanxi/changzhi',
    '山西-晋城': 'shanxi/jincheng',
    '山西-朔州': 'shanxi/shuozhou',
    '山西-晋中': 'shanxi/jinzhong',
    '山西-运城': 'shanxi/yuncheng',
    '山西-忻州': 'shanxi/xinzhou',
    '山西-临汾': 'shanxi/linfen',
    '山西-吕梁': 'shanxi/lvliang',
    '吉林-长春': 'jilin/changchun',
    '吉林-吉林市': 'jilin/jilinshi',
    '吉林-四平': 'jilin/siping',
    '吉林-辽源': 'jilin/liaoyuan',
    '吉林-通化': 'jilin/tonghua',
    '吉林-白山': 'jilin/baishan',
    '吉林-松原': 'jilin/songyuan',
    '吉林-白城': 'jilin/baicheng',
    '吉林-延边': 'jilin/yanbian',
    '黑龙江-哈尔滨': 'heilongjiang/haerbin',
    '黑龙江-齐齐哈尔': 'heilongjiang/qiqihar',
    '黑龙江-鸡西': 'heilongjiang/jixi',
    '黑龙江-鹤岗': 'heilongjiang/hegang',
    '黑龙江-双鸭山': 'heilongjiang/shuangyashan',
    '黑龙江-大庆': 'heilongjiang/daqing',
    '黑龙江-伊春市': 'heilongjiang/yichunshi',
    '黑龙江-佳木斯': 'heilongjiang/jiamusi',
    '黑龙江-七台河': 'heilongjiang/qitaihe',
    '黑龙江-牡丹江': 'heilongjiang/mudanjiang',
    '黑龙江-黑河': 'heilongjiang/heihe',
    '黑龙江-绥化': 'heilongjiang/suihua',
    '黑龙江-大兴安岭': 'heilongjiang/daxinganling',
    '云南-昆明': 'yunnan/kunming',
    '云南-曲靖': 'yunnan/qujing',
    '云南-玉溪': 'yunnan/yuxi',
    '云南-保山': 'yunnan/baoshan',
    '云南-昭通': 'yunnan/zhaotong',
    '云南-丽江': 'yunnan/lijiang',
    '云南-普洱': 'yunnan/puer',
    '云南-临沧': 'yunnan/lincang',
    '云南-楚雄': 'yunnan/chuxiong',
    '云南-红河': 'yunnan/honghe',
    '云南-文山': 'yunnan/wenshan',
    '云南-西双版纳': 'yunnan/xishuangbanna',
    '云南-大理': 'yunnan/dali',
    '云南-德宏': 'yunnan/dehong',
    '云南-怒江': 'yunnan/nujiang',
    '云南-迪庆': 'yunnan/diqing',
    '贵州-贵阳': 'guizhou/guiyang',
    '贵州-六盘水': 'guizhou/liupanshui',
    '贵州-遵义': 'guizhou/zunyi',
    '贵州-安顺': 'guizhou/anshun',
    '贵州-铜仁': 'guizhou/tongren',
    '贵州-黔西南': 'guizhou/qianxinan',
    '贵州-毕节': 'guizhou/bijie',
    '贵州-黔东南': 'guizhou/qiandongnan',
    '贵州-黔南': 'guizhou/qiannan',
    '广西-南宁': 'guangxi/nanning',
    '广西-柳州': 'guangxi/liuzhou',
    '广西-桂林': 'guangxi/guilin',
    '广西-梧州': 'guangxi/wuzhou',
    '广西-北海': 'guangxi/beihai',
    '广西-防城港': 'guangxi/fangchenggang',
    '广西-钦州': 'guangxi/qinzhou',
    '广西-贵港': 'guangxi/guigang',
    '广西-玉林': 'guangxi/yulin',
    '广西-百色': 'guangxi/baise',
    '广西-贺州': 'guangxi/hezhou',
    '广西-河池': 'guangxi/hechi',
    '广西-来宾': 'guangxi/laibin',
    '广西-崇左': 'guangxi/chongzuo',
    '甘肃-兰州': 'gansu/lanzhou',
    '甘肃-嘉峪关': 'gansu/jiayuguan',
    '甘肃-金昌': 'gansu/jinchang',
    '甘肃-白银': 'gansu/baiyin',
    '甘肃-天水': 'gansu/tianshui',
    '甘肃-武威': 'gansu/wuwei',
    '甘肃-张掖': 'gansu/zhangye',
    '甘肃-平凉': 'gansu/pingliang',
    '甘肃-酒泉': 'gansu/jiuquan',
    '甘肃-庆阳': 'gansu/qingyang',
    '甘肃-定西': 'gansu/dingxi',
    '甘肃-陇南': 'gansu/longnan',
    '甘肃-临夏': 'gansu/linxia',
    '甘肃-甘南': 'gansu/gannan',
    '青海-西宁': 'qinghai/xining',
    '青海-海东': 'qinghai/haidong',
    '青海-海北': 'qinghai/haibei',
    '青海-黄南': 'qinghai/huangnan',
    '青海-海南州': 'qinghai/hailanzhou',
    '青海-果洛': 'qinghai/golog',
    '青海-玉树': 'qinghai/yushu',
    '青海-海西': 'qinghai/haixi',
    '宁夏-银川': 'ningxia/yinchuan',
    '宁夏-石嘴山': 'ningxia/shizuishan',
    '宁夏-吴忠': 'ningxia/wuzhong',
    '宁夏-固原': 'ningxia/guyuan',
    '宁夏-中卫': 'ningxia/zhongwei',
    '新疆-乌鲁木齐': 'xinjiang/wulumuqi',
    '新疆-克拉玛依': 'xinjiang/karamay',
    '新疆-吐鲁番': 'xinjiang/turpan',
    '新疆-哈密': 'xinjiang/hami',
    '新疆-昌吉': 'xinjiang/changji',
    '新疆-博尔塔拉': 'xinjiang/bortala',
    '新疆-巴音郭楞': 'xinjiang/bayingolin',
    '新疆-阿克苏': 'xinjiang/aksu',
    '新疆-克孜勒苏': 'xinjiang/kizilsu',
    '新疆-喀什': 'xinjiang/kaxgar',
    '新疆-和田': 'xinjiang/hotan',
    '新疆-伊犁': 'xinjiang/ili',
    '新疆-塔城': 'xinjiang/tacheng',
    '新疆-阿勒泰': 'xinjiang/altay',
    '西藏-拉萨': 'xizang/lhasa',
    '西藏-昌都': 'xizang/changdu',
    '西藏-山南': 'xizang/shannan',
    '西藏-日喀则': 'xizang/rikeze',
    '西藏-那曲': 'xizang/naqu',
    '西藏-阿里': 'xizang/ali',
    '西藏-林芝': 'xizang/linzhi',
    '内蒙古-呼和浩特': 'neimenggu/huhehaote',
    '内蒙古-包头': 'neimenggu/baotou',
    '内蒙古-乌海': 'neimenggu/wuhai',
    '内蒙古-赤峰': 'neimenggu/chifeng',
    '内蒙古-通辽': 'neimenggu/tongliao',
    '内蒙古-鄂尔多斯': 'neimenggu/ordos',
    '内蒙古-呼伦贝尔': 'neimenggu/hulunbeir',
    '内蒙古-巴彦淖尔': 'neimenggu/bayannaoer',
    '内蒙古-乌兰察布': 'neimenggu/wulanchabu',
    '内蒙古-兴安盟': 'neimenggu/xinganmeng',
    '内蒙古-锡林郭勒': 'neimenggu/xilinguole',
    '内蒙古-阿拉善': 'neimenggu/alashan',
  };
  const CITY_MAP = {};
  const PROVINCE_PINYIN = {};
  for (const [k, v] of Object.entries(REGION_MAP)) {
    if (k.includes('-')) {
      const [prov, city] = k.split('-');
      CITY_MAP[city] = v;
      if (!PROVINCE_PINYIN[prov]) PROVINCE_PINYIN[prov] = v.split('/')[0];
    } else {
      CITY_MAP[k] = v;
      PROVINCE_PINYIN[k] = v;
    }
  }
  function resolveRegion(input) {
    input = (input || '').trim();
    if (!input) return 'fujian/fuzhou';
    if (REGION_MAP[input]) return REGION_MAP[input];
    if (CITY_MAP[input]) return CITY_MAP[input];
    if (PROVINCE_PINYIN[input]) return PROVINCE_PINYIN[input];
    return input;
  }
  const regionParam = resolveRegion(args.region || '');
  const notifyEnabled = args.notify !== false;
  const now = new Date();
  const timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const txt = (text, style, extra) => Object.assign({ type: 'text', text, style: style || 'body' }, extra || {});
  const fail = msg => ({ title: '油价', icon: 'fuelpump.fill', content: msg, tone: 'warn', layout: 'list', cards: [{ id: 'status', label: '油价', value: msg, icon: 'exclamationmark.triangle.fill', tone: 'warn' }] });

  const CACHE_KEY = `qiyoujiage_oil_${regionParam}`;
  let prices = { p92: null, p95: null, p98: null, diesel: null };
  let regionName = '';
  let hasCache = false;
  let forecastText = '--';
  let forecastLow = null, forecastHigh = null, forecastDir = 0;
  let siteStranded = false, nextAdj = null, fcTons = null, fcAdjFull = null;
  try {
    const cached = reka.store.getJSON(CACHE_KEY);
    if (cached && cached.prices) { prices = cached.prices; regionName = cached.regionName || ''; hasCache = true; }
  } catch (_) {}

  let fetchError = false;
  try {
    const resp = await reka.fetch(`http://m.qiyoujiage.com/${regionParam}.shtml`, { headers: { referer: 'http://m.qiyoujiage.com/' }, timeout: 15 });
    if (resp.status !== 200) throw new Error('HTTP ' + resp.status);
    const html = await resp.text();
    const titleMatch = html.match(/<title>([^_]+)_/);
    if (titleMatch && titleMatch[1]) regionName = titleMatch[1].trim().replace(/(油价|实时|今日|最新|查询|价格)/g, '').trim();
    const regPrice = /<dl>[\s\S]+?<dt>(.*油)<\/dt>[\s\S]+?<dd>(.*)\(元\)<\/dd>/gm;
    const priceList = [];
    let m = null;
    while ((m = regPrice.exec(html)) !== null) {
      if (m.index === regPrice.lastIndex) regPrice.lastIndex++;
      priceList.push({ name: m[1].trim(), value: m[2].trim() });
    }
    if (priceList.length >= 3) {
      const nameMap = { '92 号': 'p92', '92': 'p92', '95 号': 'p95', '95': 'p95', '98 号': 'p98', '98': 'p98', '0 号': 'diesel', '柴油': 'diesel' };
      prices = { p92: null, p95: null, p98: null, diesel: null };
      priceList.forEach(item => {
        const key = Object.keys(nameMap).find(k => item.name.includes(k));
        if (key) { const v = parseFloat(item.value); if (!isNaN(v)) prices[nameMap[key]] = v; }
      });
      const adjMatch = html.match(/<div class="tishi">[\s\S]*?<span>([^<]+)<\/span>[\s\S]*?<br\/>([\s\S]+?)<br\/>/);
      if (adjMatch) {
        const dm = adjMatch[1].match(/(\d{1,2})月(\d{1,2})日/);
        if (dm) nextAdj = { month: parseInt(dm[1]), day: parseInt(dm[2]) };
      }
      try { reka.store.setJSON(CACHE_KEY, { prices, regionName }); } catch (_) {}
    } else if (!hasCache) fetchError = true;
  } catch (e) { if (!hasCache) fetchError = true; }

  // 东方财富省份涨跌预测
  let provName = '';
  const provPinyin = regionParam.split('/')[0];
  for (const k of Object.keys(PROVINCE_PINYIN)) if (PROVINCE_PINYIN[k] === provPinyin) { provName = k; break; }
  if (provName) {
    try {
      const emBase = 'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPTA_WEB_YJ_JH&columns=ALL&sortColumns=DIM_DATE&sortTypes=1&pageSize=100&source=WEB';
      const firstJson = await (await reka.fetch(emBase + '&pageNumber=1', { timeout: 8 })).json();
      const totalPages = firstJson && firstJson.result && firstJson.result.pages;
      if (totalPages) {
        const lastJson = await (await reka.fetch(emBase + '&pageNumber=' + totalPages, { timeout: 8 })).json();
        const rowsEm = lastJson && lastJson.result && lastJson.result.data;
        if (rowsEm) {
          let best = null;
          for (const r of rowsEm) if (r.CITYNAME === provName && (!best || r.DIM_DATE > best.DIM_DATE)) best = r;
          if (best) {
            const vals = [best.ZDE92, best.ZDE95, best.ZDE0].filter(v => typeof v === 'number');
            let dir = 0;
            for (const v of vals) { if (v > 0) { dir = 1; break; } if (v < 0) { dir = -1; break; } }
            if (dir !== 0) {
              const absVals = vals.map(v => Math.abs(v));
              forecastLow = Math.min.apply(null, absVals);
              forecastHigh = Math.max.apply(null, absVals);
              forecastDir = dir;
              const lo = forecastLow.toFixed(2), hi = forecastHigh.toFixed(2);
              forecastText = (dir > 0 ? '↑ ' : '↓ ') + (lo === hi ? lo : lo + '-' + hi);
            }
          }
        }
      }
    } catch (_) {}
  }

  // 金联创测算 (覆盖预测与窗口期)
  try {
    const jlcResp = await reka.fetch('https://oil.315i.com/chengpy.html', { timeout: 10 });
    if (jlcResp.status === 200) {
      const jlcHtml = await jlcResp.text();
      const jlcM = jlcHtml.match(/据金联创测算，截至\d{1,2}月\d{1,2}日第[一二三四五六七八九十\d]+个工作日，参考原油品种均价为[\d.]+美元\/桶，变化率为-?[\d.]+%，影响国内汽柴油标准品零售价(?:应(上调|下调)(\d+)|分别(上调|下调)(\d+)和\d+)元\/吨/);
      const winM = jlcHtml.match(/窗口期：\s*(\d{4})年(\d{1,2})月(\d{1,2})日/);
      if (jlcM && winM) {
        const tons = parseInt(jlcM[2] || jlcM[4]);
        fcAdjFull = { y: parseInt(winM[1]), m: parseInt(winM[2]), d: parseInt(winM[3]) };
        nextAdj = { month: fcAdjFull.m, day: fcAdjFull.d };
        if (tons >= 50) {
          fcTons = tons;
          forecastDir = (jlcM[1] || jlcM[3]) === '下调' ? -1 : 1;
          forecastLow = Number((tons * 0.00075).toFixed(2));
          forecastHigh = Number((tons * 0.0009).toFixed(2));
          forecastText = `${forecastDir < 0 ? '↓' : '↑'} ${forecastLow.toFixed(2)}-${forecastHigh.toFixed(2)}`;
          siteStranded = false;
        } else {
          fcTons = null; forecastDir = 0; forecastLow = null; forecastHigh = null;
          forecastText = '不变'; siteStranded = true;
        }
      }
    }
  } catch (_) {}
  if (forecastText === '--') forecastText = '搁浅';

  // 调价通知 (距调价3天内, 同轮同预测只发一次)
  try {
    if (notifyEnabled && forecastDir !== 0 && forecastLow != null && forecastHigh != null && nextAdj) {
      const nToday0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      let adjD;
      if (fcAdjFull) adjD = new Date(fcAdjFull.y, fcAdjFull.m - 1, fcAdjFull.d);
      else {
        adjD = new Date(now.getFullYear(), nextAdj.month - 1, nextAdj.day);
        if (adjD.getTime() < nToday0 - 180 * 86400000) adjD.setFullYear(now.getFullYear() + 1);
        else if (adjD.getTime() > nToday0 + 180 * 86400000) adjD.setFullYear(now.getFullYear() - 1);
        let guard = 0;
        while (adjD.getTime() < nToday0 && guard++ < 6) {
          let added = 0;
          while (added < 10) { adjD.setDate(adjD.getDate() + 1); const wd = adjD.getDay(); if (wd !== 0 && wd !== 6) added++; }
        }
      }
      const remainMs = adjD.getTime() + 24 * 3600 * 1000 - Date.now();
      if (remainMs > 0 && remainMs <= 3 * 24 * 3600 * 1000) {
        const sig = `${adjD.getFullYear()}-${adjD.getMonth() + 1}-${adjD.getDate()}|${forecastDir}|${forecastLow}|${forecastHigh}|${fcTons == null ? '' : fcTons}`;
        let lastSig = null;
        try { lastSig = reka.store.getJSON('oil_adjust_notify_sig'); } catch (_) {}
        if (lastSig !== sig) {
          const rangeStr = forecastText.replace(/^[↑↓]\s*/, '');
          const amountStr = fcTons == null ? `${rangeStr}元/升` : `约${fcTons}元/吨（${rangeStr}元/升）`;
          const extraStr = forecastLow === forecastHigh ? `${(forecastLow * 50).toFixed(1)}` : `${(forecastLow * 50).toFixed(1)}-${(forecastHigh * 50).toFixed(1)}`;
          const dateStr = `${adjD.getMonth() + 1}月${adjD.getDate()}日24时`;
          reka.notify(forecastDir < 0
            ? { title: '油价要降了', body: `${dateStr}预计下调${amountStr}，95号加满50L约省¥${extraStr}，等降价后再加更划算` }
            : { title: '油价要涨了', body: `${dateStr}预计上调${amountStr}，95号加满50L约多花¥${extraStr}，赶在调价前加满更划算` });
          try { reka.store.setJSON('oil_adjust_notify_sig', sig); } catch (_) {}
        }
      }
    }
  } catch (_) {}

  const rows = [
    { label: '92 号', price: prices.p92, color: '#FF9F0A', pill: '#FFF3D6' },
    { label: '95 号', price: prices.p95, color: '#FF6B35', pill: '#FFE8DE' },
    { label: '98 号', price: prices.p98, color: '#FF3B30', pill: '#FFE0E0' },
    { label: '柴油', price: prices.diesel, color: '#22C55E', pill: '#DCFCE7' }
  ].filter(r => r.price !== null);
  if (!rows.length) return fail(fetchError ? '数据获取失败，检查地区填写' : '暂无油价数据');

  // GUESS TEST (undocumented): Egern-style ctx.widgetFamily; default large=first version if absent
  const _fam = String((ctx && (ctx.widgetFamily || ctx.family || ctx.size || (ctx.args && (ctx.args.widgetFamily || ctx.args.family || ctx.args.size || ctx.args.layout)))) || '');
  if (!/small/i.test(_fam)) {
    const titleTextL = regionName ? `${regionName}实时油价` : '实时油价';
    const forecastColor = forecastDir > 0 ? '#FF3B30' : forecastDir < 0 ? '#30D158' : 'secondary';
    let fillText = '';
    const p95Row = rows.find(r => r.label.includes('95'));
    if (p95Row && p95Row.price != null) {
      const fillCost = (p95Row.price * 50).toFixed(1);
      if (forecastDir !== 0 && forecastLow != null && forecastHigh != null) {
        const extra = forecastLow === forecastHigh ? `${(forecastLow * 50).toFixed(1)}` : `${(forecastLow * 50).toFixed(1)}-${(forecastHigh * 50).toFixed(1)}`;
        fillText = forecastDir > 0 ? `95号加满50L¥${fillCost} 下轮预计多花¥${extra}` : `95号加满50L¥${fillCost} 下轮预计少花¥${extra}`;
      } else if (siteStranded) fillText = `95号加满50L¥${fillCost} 下轮不变`;
      else fillText = `95号加满50L¥${fillCost}`;
    }
    let adjText = '';
    if (nextAdj) {
      const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const adjDate = fcAdjFull ? new Date(fcAdjFull.y, fcAdjFull.m - 1, fcAdjFull.d) : new Date(now.getFullYear(), nextAdj.month - 1, nextAdj.day);
      if (!fcAdjFull) {
        if (adjDate.getTime() < today0 - 180 * 86400000) adjDate.setFullYear(now.getFullYear() + 1);
        else if (adjDate.getTime() > today0 + 180 * 86400000) adjDate.setFullYear(now.getFullYear() - 1);
        let guard = 0;
        while (adjDate.getTime() < today0 && guard++ < 6) {
          let added = 0;
          while (added < 10) { adjDate.setDate(adjDate.getDate() + 1); const wd = adjDate.getDay(); if (wd !== 0 && wd !== 6) added++; }
        }
      }
      const daysLeft = Math.round((adjDate.getTime() - today0) / 86400000);
      let countText = '';
      if (daysLeft > 1) countText = ` · 还有${daysLeft}天`;
      else if (daysLeft === 1) countText = ' · 明天24时';
      else if (daysLeft === 0) countText = ' · 今晚24时调价';
      adjText = `下轮调价 ${adjDate.getMonth() + 1}月${adjDate.getDate()}日${countText}`;
    }
    const cardL = r => ({ type: 'vstack', spacing: 4, align: 'center', padding: { v: 8, h: 4 }, background: 'well', cornerRadius: 12, children: [
      txt(r.label, 'micro', { weight: 'bold', color: r.color, align: 'center' }),
      txt(r.price.toFixed(2), 'headline', { weight: 'semibold', monospacedDigits: true, align: 'center' }) ] });
    return {
      title: titleTextL, icon: 'fuelpump.fill', tone: 'accent', chrome: 'minimal', layout: 'grid',
      cards: rows.map((r, i) => ({ id: 'c' + i, label: r.label, value: r.price.toFixed(2) })),
      content: rows.map(r => r.label + ' ' + r.price.toFixed(2)).join(' · ') + ' 元/升',
      view: { type: 'vstack', spacing: 8, children: [
        { type: 'hstack', spacing: 6, children: [
          { type: 'icon', symbol: 'fuelpump.fill', size: 14, color: '#FF9F0A' },
          txt(titleTextL, 'caption', { weight: 'semibold', color: 'secondary' }),
          { type: 'spacer' },
          txt(timeStr, 'micro', { color: 'secondary' }) ] },
        { type: 'grid', columns: 4, spacing: 6, children: rows.map(cardL) },
        { type: 'hstack', spacing: 6, children: [
          txt('下轮预测', 'micro', { color: 'secondary' }),
          txt(forecastText, 'micro', { weight: 'bold', color: forecastColor }),
          { type: 'spacer' },
          ...(adjText ? [txt(adjText, 'micro', { color: 'secondary' })] : []) ] },
        { type: 'hstack', spacing: 6, children: [
          txt(fillText, 'micro', { color: 'secondary' }),
          { type: 'spacer' },
          txt('元/升', 'micro', { color: 'secondary' }) ] }
      ]}
    };
  }

  const titleText = regionName ? `${regionName}油价` : '油价';
  const card = r => ({ type: 'vstack', spacing: 6, align: 'center', padding: { v: 8, h: 4 }, background: 'card', border: true, cornerRadius: 16, frame: { maxWidth: 'infinity', minHeight: 68 }, children: [
    txt(r.label, 'body', { weight: 'bold', color: r.color, align: 'center', lines: 1, background: r.pill, padding: { v: 3, h: 12 }, cornerRadius: 14 }),
    txt(r.price.toFixed(2), 'title', { weight: 'bold', monospacedDigits: true, align: 'center', lines: 1 }) ] });
  return {
    title: titleText, icon: 'fuelpump.fill', tone: 'accent', chrome: 'minimal', layout: 'grid',
    cards: rows.map((r, i) => ({ id: 'c' + i, label: r.label, value: r.price.toFixed(2) })),
    content: rows.map(r => r.label + ' ' + r.price.toFixed(2)).join(' · ') + ' 元/升 · 下轮预测 ' + forecastText,
    view: { type: 'vstack', spacing: 8, padding: { v: 6, h: 6 }, children: [
      { type: 'hstack', spacing: 3, align: 'center', children: [
        { type: 'icon', symbol: 'fuelpump.fill', size: 16, color: '#FF9F0A' },
        txt(titleText, 'body', { weight: 'bold', lines: 1 }),
        { type: 'spacer' },
        txt('↻ ' + timeStr, 'micro', { color: 'secondary', lines: 1, padding: { trailing: 24 } }) ] },
      { type: 'grid', columns: 2, spacing: 8, children: rows.map(card) }
    ]}
  };
}
