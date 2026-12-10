#!/usr/bin/env python3
# 把 WeChat.list 合并进 Tencent.list, 生成 rules/Tencent.list:
#   Tencent.source.list -> Valiumlove/MultiClientProxyCore 的 Tencent.list 原样下载件
#   WeChat.list         -> NobyDa 的 WeChat.list (原微信分流已并入本名单)
# 两边规则行按完整行精确去重, 按类型分组排序输出, 保证 diff 稳定。
# 输入缺失或条目数异常时不覆盖旧文件, 退出码非 0。
import os
import sys
from collections import OrderedDict

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
OUT = os.path.join(BASE, "Tencent.list")
TYPE_ORDER = [
    "DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "DOMAIN-WILDCARD",
    "IP-CIDR", "IP-CIDR6", "IP-ASN", "PROCESS-NAME",
]


def read_rules(name):
    path = os.path.join(BASE, name)
    if not os.path.isfile(path) or os.path.getsize(path) == 0:
        print(f"merge_tencent: missing/empty input {name}", file=sys.stderr)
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
    base_rules = read_rules("Tencent.source.list")
    extra_rules = read_rules("WeChat.list")

    groups = OrderedDict((t, set()) for t in TYPE_ORDER)
    other = {}
    for line in base_rules + extra_rules:
        kind = line.split(",", 1)[0].strip().upper()
        if kind in groups:
            groups[kind].add(line)
        else:
            other.setdefault(kind, set()).add(line)

    total = sum(len(v) for v in groups.values()) + sum(len(v) for v in other.values())
    if total < 2800:
        print(f"merge_tencent: suspicious rule count {total}, aborting", file=sys.stderr)
        sys.exit(1)

    counts = ", ".join(f"{k}: {len(v)}" for k, v in list(groups.items()) + list(other.items()) if v)
    out = [
        "# NAME: Tencent (merged)",
        "# SOURCES: Valiumlove/MultiClientProxyCore Tencent.list + NobyDa WeChat.list",
        "# 由 scripts/merge_tencent.py 在每次同步时自动生成, 请勿手动编辑",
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
    print(f"merge_tencent: wrote {OUT} ({total} rules)")


if __name__ == "__main__":
    main()
