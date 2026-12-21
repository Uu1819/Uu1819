// 夸克网盘每日签到：点一次签到存请求，cron 每天 9:10 重放
// 抓包 1055：POST drive-member.quark.cn/1/clouddrive/capacity/growth/sign
// body {"sign_cyclic":true}，成功 code=0，sign_daily_reward 为奖励字节数
const KEY = 'quark_sign_req';
if (typeof $request !== 'undefined' && $request.url && $request.url.includes('capacity/growth/sign')) {
  const headers = {};
  for (const k in $request.headers) {
    const lk = k.toLowerCase();
    if (lk[0] === ':' || lk === 'host' || lk === 'content-length' ||
        lk === 'accept-encoding' || lk === 'connection') continue;
    headers[k] = $request.headers[k];
  }
  const first = !$persistentStore.read(KEY);
  $persistentStore.write(JSON.stringify({
    url: $request.url, headers, body: $request.body || '{"sign_cyclic":true}'
  }), KEY);
  if (first) $notification.post('夸克签到', '请求已保存', '之后每天 9:10 自动签到');
  $done({});
} else {
  const saved = $persistentStore.read(KEY);
  if (!saved) {
    $notification.post('夸克签到', '未保存请求', '先打开夸克点一次签到');
    $done();
  } else {
    let r;
    try { r = JSON.parse(saved); } catch (e) { r = null; }
    if (!r || !r.url) {
      $notification.post('夸克签到', '保存的请求坏了', '打开夸克重新点一次签到');
      $done();
    } else {
      // $httpClient timeout 单位是毫秒（默认 5000）；node=DIRECT 直连，不走代理节点
      const attempt = (n) => $httpClient.post({ url: r.url, headers: r.headers, body: r.body, timeout: 15000, node: 'DIRECT' }, (e, resp, d) => {
        if (e && n < 3) { setTimeout(() => attempt(n + 1), 2000); return; }
        try {
          const j = JSON.parse(d);
          if (j.code === 0) {
            const mb = j.data && j.data.sign_daily_reward
              ? Math.round(j.data.sign_daily_reward / 1048576) + 'MB' : '';
            $notification.post('夸克签到', '成功', mb ? '奖励 ' + mb : '');
          } else {
            $notification.post('夸克签到', '结果 ' + j.code, j.message || '');
          }
        } catch (_) {
          $notification.post('夸克签到', '失败', e || d || '');
        }
        $done();
      });
      attempt(1);
    }
  }
}
