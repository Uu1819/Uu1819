#!/usr/bin/env python3
"""QQ音乐合并模块: Paperclip 版 (modules/paperclip/qqmusic.sgmodule, 48h 重拆)
+ ZenmoFeiShi 版 (上游 qqmusic.js, 每小时拉取并套 Surge/Loon 适配层)。
生成 modules/qqmusic.sgmodule / modules/loon/qqmusic.plugin / modules/qqmusic_checkin.js。
任一步失败保留旧文件并以非零退出。"""
import re, sys, urllib.request

ZENMO = "https://raw.githubusercontent.com/ZenmoFeiShi/Qx/refs/heads/main/qqmusic.js"
SHIM = '''// QQ音乐签到与全部金币任务 (Surge/Loon 适配版)
// 原脚本: ZenmoFeiShi/Qx qqmusic.js, 业务逻辑原样保留,
// 仅加适配层把 QX API ($prefs/$notify/$task.fetch) 映射到 Surge/Loon。
// 由 scripts/merge_qqmusic.py 随上游自动更新, 请勿手改。
const $prefs = {
  valueForKey: k => $persistentStore.read(k),
  setValueForKey: (v, k) => $persistentStore.write(v, k),
  removeValueForKey: k => $persistentStore.write(null, k)
};
const $notify = (t, s, b) => $notification.post(t, s || "", b || "");
const $task = {
  fetch: o => new Promise((resolve, reject) => {
    const method = (o.method || "GET").toLowerCase();
    $httpClient[method]({url: o.url, headers: o.headers || {}, body: o.body}, (err, resp, data) => {
      if (err) reject(err);
      else resolve({statusCode: resp.status, headers: resp.headers, body: data});
    });
  })
};

'''

def main():
    # 1) ZenmoFeiShi 脚本: 拉取、剥 QX 头、套适配层
    src = urllib.request.urlopen(ZENMO, timeout=60).read().decode()
    i = src.index('*/') + 2
    body = src[i:].lstrip('\n')
    if '$prefs' not in body or 'qqmusic' not in body.lower():
        sys.exit('upstream qqmusic.js looks wrong, keeping old files')
    # 抓取 pattern 从上游头注释提取
    pats = re.findall(r'^\^https:.*url script-request-body', src, re.M)
    pats = [p.replace(' url script-request-body', '') for p in pats]
    if len(pats) != 2:
        sys.exit(f'expected 2 capture patterns, got {len(pats)}')
    cron_m = re.search(r'^\[task_local\]\n(\S+(?: \S+){4}) ', src, re.M)
    cron = cron_m.group(1) if cron_m else '*/5 * * * *'
    # QX cron 是 6 段(秒 分 时 日 月 周)或 5 段; Surge 用 5 段
    parts = cron.split()
    if len(parts) == 6:
        cron = ' '.join(parts[1:])
    elif ','.join(parts).count(',') and len(parts) == 5 and parts[0].count(',') > 3:
        cron = '*/5 ' + ' '.join(parts[1:])

    # 2) Paperclip 版脚本行 (去掉模块头与段头, capture 占位保留)
    pc = open('modules/paperclip/qqmusic.sgmodule').read()
    pc_scripts = [l for l in pc.splitlines()
                  if 'script-path=' in l and 'MaYIHEI' in l]
    if len(pc_scripts) < 3:
        sys.exit('paperclip qqmusic module looks wrong')

    zenmo_surge = [
        f'QQ音乐抓取 = type=http-request,pattern={pats[0]},requires-body=true,script-path=https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/qqmusic_checkin.js',
        f'QQ音乐广告模板 = type=http-request,pattern={pats[1]},requires-body=true,script-path=https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/qqmusic_checkin.js',
        f'QQ音乐金币任务 = type=cron,cronexp="{cron}",timeout=300,wake-system=1,script-path=https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/qqmusic_checkin.js',
    ]
    surge = f'''#!name=QQ音乐签到(合并)
#!desc=Paperclip 版(每日任务/定时金币/红包雨) + ZenmoFeiShi 版(全部金币任务, 每 5 分钟)。先打开金币签到页和视频任务页各一次抓取。capture 改成 # 可关 Paperclip 抓取。
#!author=MaYIHEI + ZenmoFeiShi (合并/适配: Uu1819)
#!category=签到
#!arguments=capture:""
#!arguments-desc=capture: 空=抓取开; #=只关 Paperclip 抓取 (ZenmoFeiShi 抓取与 MITM 域名仍保留), 定时签到不受影响

[Script]
''' + '\n'.join(pc_scripts + zenmo_surge) + '''

[MITM]
hostname = %APPEND% u6.y.qq.com, tmead.y.qq.com
'''
    # Loon: Paperclip 行转 Loon 格式
    loon_lines = []
    for l in pc_scripts:
        l2 = l.replace('{{{capture}}}', '')
        name = l2.split(' = ')[0]
        cron_m2 = re.search(r'cronexp="([^"]+)"', l2)
        pat_m = re.search(r'pattern=([^,]+(?:,[^=]+)*?),requires-body', l2)
        path = re.search(r'script-path=([^,]+)', l2).group(1)
        arg = re.search(r'argument="([^"]+)"', l2)
        if cron_m2:
            loon_lines.append(f'cron "{cron_m2.group(1)}" script-path={path}, tag={name}, timeout=120' + (f', argument={arg.group(1)}' if arg else ''))
        elif pat_m:
            loon_lines.append(f'http-request {pat_m.group(1)} script-path={path}, requires-body=true, tag={name}')
    loon_lines += [
        f'http-request {pats[0]} script-path=https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/qqmusic_checkin.js, requires-body=true, tag=QQ音乐抓取',
        f'http-request {pats[1]} script-path=https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/qqmusic_checkin.js, requires-body=true, tag=QQ音乐广告模板',
        f'cron "{cron}" script-path=https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/qqmusic_checkin.js, tag=QQ音乐金币任务, timeout=300',
    ]
    loon = f'''#!name=QQ音乐签到(合并)
#!desc=Paperclip 版(每日任务/定时金币/红包雨) + ZenmoFeiShi 版(全部金币任务, 每 5 分钟)。先打开金币签到页和视频任务页各一次抓取。
#!author=MaYIHEI + ZenmoFeiShi (合并/适配: Uu1819)

[Script]
''' + '\n'.join(loon_lines) + '''

[Mitm]
hostname = u6.y.qq.com, tmead.y.qq.com
'''
    open('modules/qqmusic_checkin.js', 'w').write(SHIM + body)
    open('modules/qqmusic.sgmodule', 'w').write(surge)
    open('modules/loon/qqmusic.plugin', 'w').write(loon)
    print('merged qqmusic module regenerated')

if __name__ == '__main__':
    main()
