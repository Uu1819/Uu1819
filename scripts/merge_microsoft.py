#!/usr/bin/env python3
# 把 GitHub.list 合并进 Microsoft.list, 生成 rules/Microsoft.list:
#   Microsoft.source.list -> Valiumlove/MultiClientProxyCore 的 Microsoft.list 原样下载件
#   GitHub.list           -> Valiumlove 的 GitHub.list (原 GitHub 分流已并入本名单)
# 两边规则行按完整行精确去重, 按类型分组排序输出, 保证 diff 稳定。
# 输入缺失或条目数异常时不覆盖旧文件, 退出码非 0。
import os
import sys
from collections import OrderedDict

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
OUT = os.path.join(BASE, "Microsoft.list")
TYPE_ORDER = [
    "DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "DOMAIN-WILDCARD",
    "IP-CIDR", "IP-CIDR6", "IP-ASN", "PROCESS-NAME",
]


def read_rules(name):
    path = os.path.join(BASE, name)
    if not os.path.isfile(path) or os.path.getsize(path) == 0:
        print(f"merge_microsoft: missing/empty input {name}", file=sys.stderr)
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
    base_rules = read_rules("Microsoft.source.list")
    extra_rules = read_rules("GitHub.list")
    static_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "microsoft_static.list")
    if os.path.isfile(static_path):
        with open(static_path, encoding="utf-8", errors="ignore") as f:
            extra_rules += [l.strip() for l in f if l.strip() and not l.startswith("#") and "," in l]

    groups = OrderedDict((t, set()) for t in TYPE_ORDER)
    other = {}
    for line in base_rules + extra_rules:
        kind = line.split(",", 1)[0].strip().upper()
        if kind in groups:
            groups[kind].add(line)
        else:
            other.setdefault(kind, set()).add(line)

    total = sum(len(v) for v in groups.values()) + sum(len(v) for v in other.values())
    if total < 700:
        print(f"merge_microsoft: suspicious rule count {total}, aborting", file=sys.stderr)
        sys.exit(1)

    counts = ", ".join(f"{k}: {len(v)}" for k, v in list(groups.items()) + list(other.items()) if v)
    out = [
        "# NAME: Microsoft (merged)",
        "# SOURCES: Valiumlove/MultiClientProxyCore Microsoft.list + GitHub.list",
        "# 由 scripts/merge_microsoft.py 在每次同步时自动生成, 请勿手动编辑",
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
    print(f"merge_microsoft: wrote {OUT} ({total} rules)")


if __name__ == "__main__":
    main()
