#!/usr/bin/env python3
# 生成精简版 PCDN 拦截名单 rules/PCDN.list:
#   PCDN.source.list -> xxzhil/loon 的 PCDN-Block.plugin 原样下载件 (Loon 插件格式)
# 只取 [Rule] 段的 DOMAIN / DOMAIN-SUFFIX / DOMAIN-KEYWORD 规则 (URL-REGEX 名单
# 格式装不下, 跳过), 去掉策略后缀并去重, 再减去已被 adblock-merged.list 覆盖的
# 条目 (两份都是 REJECT, 重复无意义), 只保留增量部分。
# 输入缺失或条目数异常时不覆盖旧文件, 退出码非 0。
import os
import sys
from collections import OrderedDict

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
SRC = os.path.join(BASE, "PCDN.source.list")
ADBLOCK = os.path.join(BASE, "adblock-merged.list")
OUT = os.path.join(BASE, "PCDN.list")
TYPE_ORDER = ["DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD"]


def read_set(path):
    d = {t: set() for t in ("DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "DOMAIN-WILDCARD")}
    if not os.path.isfile(path) or os.path.getsize(path) == 0:
        print(f"filter_pcdn: missing/empty input {path}", file=sys.stderr)
        sys.exit(1)
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = [p.strip() for p in line.split(",")]
            if parts[0] in d and len(parts) >= 2:
                d[parts[0]].add(parts[1].lower().rstrip("."))
    return d


def covered(dom, ad):
    if dom in ad["DOMAIN"] or dom in ad["DOMAIN-SUFFIX"]:
        return True
    labels = dom.split(".")
    for i in range(1, len(labels)):
        if ".".join(labels[i:]) in ad["DOMAIN-SUFFIX"]:
            return True
    return any(kw in dom for kw in ad["DOMAIN-KEYWORD"])


def main():
    ad = read_set(ADBLOCK)
    groups = OrderedDict((t, set()) for t in TYPE_ORDER)
    total_src = 0
    with open(SRC, encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or line.startswith("[") or line.startswith("!"):
                continue
            parts = [p.strip() for p in line.split(",")]
            if len(parts) < 2 or parts[0] not in groups:
                continue  # URL-REGEX 等名单不支持的类型跳过
            groups[parts[0]].add(parts[1].lower().rstrip("."))
            total_src += 1
    extra = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pcdn_extra.list")
    if os.path.isfile(extra):
        with open(extra, encoding="utf-8", errors="ignore") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                parts = [x.strip() for x in line.split(",")]
                if len(parts) >= 2 and parts[0] in groups:
                    groups[parts[0]].add(parts[1].lower().rstrip("."))
    if total_src < 80:
        print(f"filter_pcdn: suspicious source rule count {total_src}, aborting", file=sys.stderr)
        sys.exit(1)

    kept = OrderedDict((t, set()) for t in TYPE_ORDER)
    for t in ("DOMAIN", "DOMAIN-SUFFIX"):
        kept[t] = {v for v in groups[t] if not covered(v, ad)}
    kept["DOMAIN-KEYWORD"] = {v for v in groups["DOMAIN-KEYWORD"]
                              if v not in ad["DOMAIN-KEYWORD"]}

    total = sum(len(v) for v in kept.values())
    if total < 40:
        print(f"filter_pcdn: suspicious kept count {total}, aborting", file=sys.stderr)
        sys.exit(1)

    counts = ", ".join(f"{k}: {len(v)}" for k, v in kept.items() if v)
    out = [
        "# NAME: PCDN Block (filtered)",
        "# SOURCES: xxzhil/loon PCDN-Block.plugin + scripts/pcdn_extra.list 本地补充, 减去 adblock-merged.list 已覆盖部分",
        "# 由 scripts/filter_pcdn.py 在每次同步时自动生成, 请勿手动编辑",
        f"# {counts}",
        f"# TOTAL: {total}",
    ]
    for kind in TYPE_ORDER:
        out += [f"{kind},{v}" for v in sorted(kept[kind])]

    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    os.replace(tmp, OUT)
    print(f"filter_pcdn: wrote {OUT} ({total} rules)")


if __name__ == "__main__":
    main()
