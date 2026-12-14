# Surge 规则镜像

个人 Surge 配置引用的分流规则镜像, 由 GitHub Actions 每小时从上游自动同步一次
(源清单见 `scripts/sources.tsv`, 同步脚本 `scripts/sync.sh`, 工作流 `.github/workflows/sync-rules.yml`)。

上游来源:

- [Valiumlove/MultiClientProxyCore](https://github.com/Valiumlove/MultiClientProxyCore) — 20 个 `.list`
- [NobyDa/Script](https://github.com/NobyDa/Script) — `WeChat.list`
- [adrules](https://gp.adrules.top/) — `adrules-surge.conf` (广告拦截)
- [mieqq/mieqq](https://github.com/mieqq/mieqq) — `In-AppTracker.txt` (App 内追踪拦截)
- [privacy-protection-tools/anti-AD](https://github.com/privacy-protection-tools/anti-AD) — `anti-ad-surge.txt` (追踪/广告补充)
- [viewer12/OverseasAI.list](https://github.com/viewer12/OverseasAI.list) — `OverseasAI.list` (海外 AI 聚合名单, 同步时由 `scripts/merge_openai.py` 合并进 `AI.list`; 上游原版下载件存为 `OpenAI.source.list`)
- `Microsoft.list` 为合并版: 同步时由 `scripts/merge_microsoft.py` 把上游 Microsoft.list (下载件存为 `Microsoft.source.list`) 与 `GitHub.list` 去重合并生成
- `adblock-merged-qx.list` 为上面合并名单的 Quantumult X 格式版: 同步时由 `scripts/convert_adblock_qx.py` 从 `adblock-merged.list` 转换生成 (host-suffix/host-wildcard/host-keyword, 策略 reject)
- `adblock-merged.list` — 同步时由 `scripts/merge_adblock.py` 把 adrules + anti-AD + In-AppTracker 去重合并生成的单一去广告规则集, 配置只需引用这一份
- [fangkuia/XPTV](https://github.com/fangkuia/XPTV) — `XPTV.list` (由 `xptv.sgmodule` 模块自动转换: 去策略后缀、保留注释、去重)

Surge 引用格式:

```
RULE-SET,https://raw.githubusercontent.com/Uu1819/Uu1819/main/rules/China.list,China
```

某个上游临时不可用时, 同步脚本会保留本地上一版文件, 不会把规则清空。

## 模块 (modules/)

- Surge 模块在 `modules/` 根目录 (`.sgmodule` + 共用 JS 脚本), 安装链接保持不变。
- Loon 版在 `modules/loon/` (`.plugin`, 由 Surge 版转换, 脚本与 Surge 版共用同一份 JS)。
- Quantumult X 版在 `modules/qx/` (目前只有微信读书 `weread.conf`)。

### Paperclip 单独签到模块 (modules/paperclip/)

MaYIHEI/paperclip 签到合集+Cookie 合集拆分, 每服务一个模块 (cron+抓取+MITM), 单独通知。`scripts/split_paperclip.py` 手动运行刷新, 不进小时同步。

- AgentRouter 签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/agentrouter.sgmodule`
- 高德地图签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/amap.sgmodule`
- 百度网盘成长值签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/baidunetdisk.sgmodule`
- 北京华联签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/bhg.sgmodule`
- 扫描全能王抽奖: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/camscanner.sgmodule`
- 中国移动签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/cmcc.sgmodule`
- 追觅签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/dreame.sgmodule`
- 海底捞签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/haidilao.sgmodule`
- 哈啰签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/hellobike.sgmodule`
- 小黑盒签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/heybox.sgmodule`
- 惠省红包墙领券: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/huisheng.sgmodule`
- 爱康签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/ikang.sgmodule`
- 徕芬签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/laifen.sgmodule`
- 龙湖天街签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/lhtj.sgmodule`
- 龙湖天街 App 签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/lhtj_app.sgmodule`
- 灵狐灵购签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/linghu.sgmodule`
- 林里签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/linli.sgmodule`
- 龙德广场签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/longde.sgmodule`
- 米游社签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/mihoyo.sgmodule`
- 小米抽奖签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/milottery.sgmodule`
- 名创优品签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/miniso.sgmodule`
- 小米商城签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/mishop.sgmodule`
- 网易云签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/netease.sgmodule`
- 一点万象签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/newmixc.sgmodule`
- NodeSeek 签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/nodeseek.sgmodule`
- 123网盘社区签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/pan1.sgmodule`
- 泡泡玛特签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/ppmt.sgmodule`
- QQ 音乐: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/qqmusic.sgmodule`
- 顺丰速运签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/sfexpress.sgmodule`
- 网上国网签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/sgcc.sgmodule`
- 什么值得买签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/smzdm.sgmodule`
- 腾讯视频签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/tenvideo.sgmodule`
- 听听FM 签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/tingtingfm.sgmodule`
- 途虎养车签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/tuhu.sgmodule`
- 中国联通签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/unicom.sgmodule`
- 万达电影签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/wanda.sgmodule`
- 味多美签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/wedome.sgmodule`
- 微博超话签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/weibotalk.sgmodule`
- WPS 签到与福利: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/wps.sgmodule`
- 小米有品签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/youpin.sgmodule`
- 影视飓风签到: `https://raw.githubusercontent.com/Uu1819/Uu1819/main/modules/paperclip/youzan.sgmodule`
