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
- Loon 版在 `modules/loon/` (`.plugin`, 由 Surge 版转换, 脚本与 Surge 版共用同一份 JS; Paperclip 合并版 Surge 与 Loon 均由同步流水线自动生成)。
- Quantumult X 版在 `modules/qx/` (目前只有微信读书 `weread.conf`)。
