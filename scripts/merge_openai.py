#!/usr/bin/env python3
# 把 OverseasAI.list 与 Gemini.list 合并进 OpenAI 名单, 生成 rules/AI.list:
#   OpenAI.source.list  -> Valiumlove/MultiClientProxyCore 的 OpenAI.list 原样下载件
#   OverseasAI.list     -> viewer12 聚合的海外 AI 名单 (OpenAI/Claude/Gemini/Copilot 等)
#   Gemini.list         -> Valiumlove 的 Gemini 名单 (原 Gemini 分流已并入本名单)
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
    extra_rules = read_rules("OverseasAI.list") + read_rules("Gemini.list")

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
        "# SOURCES: Valiumlove OpenAI.list + viewer12/OverseasAI.list + Valiumlove Gemini.list",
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
