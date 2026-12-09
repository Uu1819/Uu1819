#!/usr/bin/env python3
# 把 OverseasAI.list、Gemini.list 与 AIGC.source.list 合并进 OpenAI 名单, 生成 rules/AI.list:
#   OpenAI.source.list  -> Valiumlove/MultiClientProxyCore 的 OpenAI.list 原样下载件
#   OverseasAI.list     -> viewer12 聚合的海外 AI 名单 (OpenAI/Claude/Gemini/Copilot 等)
#   Gemini.list         -> Valiumlove 的 Gemini 名单 (原 Gemini 分流已并入本名单)
#   AIGC.source.list    -> Rabbit-Spec 的 AIGC 名单 (日更, 消费级 AI 产品较全)
# AIGC 里过宽/跨界/来路不明的条目由 EXCLUDED 按类型+值剔除 (GitHub API、Google 公共
# 后端、Apple 系统与 Private Relay、Facebook CDN、通用 AWS、字节测试/APM 域名、
# 云厂商 ASN 与单 IP 等), 其余来源不受影响。
# 两边规则行按完整行精确去重, 按类型分组排序输出, 保证 diff 稳定。
# 输入缺失或条目数异常时不覆盖旧文件, 退出码非 0。
import os
import sys
from collections import OrderedDict

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
OUT = os.path.join(BASE, "AI.list")
TYPE_ORDER = [
    "DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "DOMAIN-WILDCARD",
    "IP-CIDR", "IP-CIDR6", "IP-ASN", "PROCESS-NAME",
]


EXCLUDED = {
    "DOMAIN": {
        "storage.googleapis.com",
        "7h15.rul353t.1s.m4d3.by.sukk4w.skk.moe", "antspace.dev",
        "api.github.com", "guzzoni.apple.com", "smoot.apple.com",
        "gspe1-ssl.ls.apple.com", "apple-relay.apple.com",
        "cognito-identity.us-east-1.amazonaws.com",
        "trae-api-sg.mchost.guru", "abtestvm-sg.bytedance.com",
        "daily-cloudcode-pa.sandbox.googleapis.com",
    },
    "DOMAIN-SUFFIX": {
        "api.github.com", "clients6.google.com", "storage.googleapis.com",
        "apps.mzstatic.com", "apple-relay.cloudflare.com",
        "apple-relay.fastly-edge.com", "apple-relay.mask.apple-dns.net",
        "graph.facebook.com", "awsstatic.com", "awsapps.com",
        "console.aws.a2z.com", "sso.amazonaws.com", "pool.ntp.org",
        "firebaseinstallations.googleapis.com", "api.revenuecat.com",
        "cdn.growthbook.io", "browser-intake-us5-datadoghq.com",
        "liveperson.net", "lpsnmedia.net", "envato.com", "envato-static.com",
        "envatousercontent.com", "themeforest.net", "anthropic.com.cn",
        "oystermercury.top", "mcpservertest.online", "sillylittleguy.org",
        "spacexsi.com", "muthos.com", "interface.feedback", "lcicat.org",
        "lcicollections.org", "bytegate-sg.byteintlapi.com", "byteoversea.com",
        "lf3-static.bytednsdoc.com", "sf16-short-sg.bytedapm.com",
        "starling.zijieapi.com", "tron-sg.bytelemon.com",
    },
    "DOMAIN-WILDCARD": {"scontent-*.xx.fbcdn.net"},
    "IP-CIDR": {"129.146.3.78/32", "24.199.123.28/32", "64.23.132.171/32",
                "199.47.142.0/23"},
    "IP-CIDR6": {"2604:F20::/32", "2607:6BC0::/32"},
    "IP-ASN": {"14061", "20473", "399358", "401518"},
}


def excluded(line):
    parts = [x.strip() for x in line.split(",")]
    if len(parts) < 2:
        return False
    return parts[1] in EXCLUDED.get(parts[0].strip().upper(), set())


def read_rules(name):
    path = os.path.join(BASE, name)
    if not os.path.isfile(path) or os.path.getsize(path) == 0:
        print(f"merge_openai: missing/empty input {name}", file=sys.stderr)
        sys.exit(1)
    rules = []
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "," not in line:
                continue
            rules.append(line)
    return rules


def main():
    base_rules = read_rules("OpenAI.source.list")
    extra_rules = (read_rules("OverseasAI.list") + read_rules("Gemini.list")
                   + read_rules("AIGC.source.list"))
    before = len(base_rules) + len(extra_rules)
    base_rules = [r for r in base_rules if not excluded(r)]
    extra_rules = [r for r in extra_rules if not excluded(r)]
    dropped = before - len(base_rules) - len(extra_rules)
    if dropped:
        print(f"merge_openai: excluded {dropped} over-broad rules")

    groups = OrderedDict((t, set()) for t in TYPE_ORDER)
    other = {}
    for line in base_rules + extra_rules:
        kind = line.split(",", 1)[0].strip().upper()
        if kind in groups:
            groups[kind].add(line)
        else:
            other.setdefault(kind, set()).add(line)

    total = sum(len(v) for v in groups.values()) + sum(len(v) for v in other.values())
    if total < 400:
        print(f"merge_openai: suspicious rule count {total}, aborting", file=sys.stderr)
        sys.exit(1)

    counts = ", ".join(f"{k}: {len(v)}" for k, v in list(groups.items()) + list(other.items()) if v)
    out = [
        "# NAME: AI (merged)",
        "# SOURCES: Valiumlove OpenAI.list + viewer12/OverseasAI.list + Valiumlove Gemini.list + Rabbit-Spec AIGC.list (filtered)",
        "# 由 scripts/merge_openai.py 在每次同步时自动生成, 请勿手动编辑",
        f"# {counts}",
        f"# TOTAL: {total}",
    ]
    for kind in TYPE_ORDER:
        out += sorted(groups[kind])
    for kind in sorted(other):
        out += sorted(other[kind])

    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    os.replace(tmp, OUT)
    print(f"merge_openai: wrote {OUT} ({total} rules)")


if __name__ == "__main__":
    main()
