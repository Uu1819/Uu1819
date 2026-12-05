# Surge 规则镜像

个人 Surge 配置引用的分流规则镜像, 由 GitHub Actions 每小时从上游自动同步一次
(源清单见 `scripts/sources.tsv`, 同步脚本 `scripts/sync.sh`, 工作流 `.github/workflows/sync-rules.yml`)。

上游来源:

- [Valiumlove/MultiClientProxyCore](https://github.com/Valiumlove/MultiClientProxyCore) — 20 个 `.list`
- [NobyDa/Script](https://github.com/NobyDa/Script) — `WeChat.list`
- [adrules](https://gp.adrules.top/) — `adrules-surge.conf` (广告拦截)

Surge 引用格式:

```
RULE-SET,https://raw.githubusercontent.com/Uu1819/Uu1819/main/rules/China.list,China
```

某个上游临时不可用时, 同步脚本会保留本地上一版文件, 不会把规则清空。
