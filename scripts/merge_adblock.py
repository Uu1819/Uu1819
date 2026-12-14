#!/usr/bin/env python3
# 把三套去广告名单合并成一个 RULE-SET 文件 rules/adblock-merged.list:
#   adrules-surge.conf  -> DOMAIN-SUFFIX / DOMAIN-WILDCARD / DOMAIN-KEYWORD 原样收录
#   anti-ad-surge.txt   -> DOMAIN-SUFFIX 收录
#   In-AppTracker.txt   -> 裸域名转 DOMAIN-SUFFIX; 已被现有后缀覆盖的跳过
# 全部精确去重, 后缀排序输出, 保证每次生成的 diff 稳定。
# 任一输入缺失或条目数异常时不覆盖旧文件, 退出码非 0。
import os
import sys

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
OUT = os.path.join(BASE, "adblock-merged.list")


def read_lines(name):
    path = os.path.join(BASE, name)
    if not os.path.isfile(path) or os.path.getsize(path) == 0:
        print(f"merge_adblock: missing/empty input {name}", file=sys.stderr)
        sys.exit(1)
    with open(path, encoding="utf-8", errors="ignore") as f:
        return f.read().splitlines()


def main():
    suffixes = set()
    wildcards = set()
    keywords = set()

    for line in read_lines("adrules-surge.conf"):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split(",", 1)
        if len(parts) != 2:
            continue
        kind, value = parts[0].strip().upper(), parts[1].strip()
        if not value:
            continue
        if kind == "DOMAIN-SUFFIX":
            suffixes.add(value.lower())
        elif kind == "DOMAIN-WILDCARD":
            wildcards.add(value)
        elif kind == "DOMAIN-KEYWORD":
            keywords.add(value)

    for line in read_lines("anti-ad-surge.txt"):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split(",", 1)
        if len(parts) == 2 and parts[0].strip().upper() == "DOMAIN-SUFFIX":
            value = parts[1].strip().lower()
            if value:
                suffixes.add(value)

    def covered(domain):
        labels = domain.split(".")
        return any(".".join(labels[i:]) in suffixes for i in range(len(labels) - 1))

    added_tracker = 0
    for line in read_lines("In-AppTracker.txt"):
        line = line.strip()
        if not line or line.startswith("#") or line.startswith("//"):
            continue
        domain = line.lstrip(".").strip().lower()
        if not domain or "," in domain or " " in domain:
            continue
        if covered(domain):
            continue
        suffixes.add(domain)
        added_tracker += 1

    # 整段后缀误拦功能域, 剔除 (已知广告子域均有单独条目, 不受影响):
    # s.360.cn -- 360 防骚扰号码库更新 p.s.360.cn (2026-12-14 真机确认被拒)
    suffixes.discard("s.360.cn")

    if len(suffixes) < 150000:
        print(f"merge_adblock: suspicious suffix count {len(suffixes)}, aborting", file=sys.stderr)
        sys.exit(1)

    out = [
        "# 去广告合并名单 (adrules + anti-AD + In-AppTracker)",
        "# 由 scripts/merge_adblock.py 在每次同步时自动生成, 请勿手动编辑",
        f"# DOMAIN-SUFFIX: {len(suffixes)} (含 In-AppTracker 独有 {added_tracker})",
        f"# DOMAIN-WILDCARD: {len(wildcards)}",
        f"# DOMAIN-KEYWORD: {len(keywords)}",
    ]
    out += [f"DOMAIN-KEYWORD,{k}" for k in sorted(keywords)]
    out += [f"DOMAIN-WILDCARD,{w}" for w in sorted(wildcards)]
    out += [f"DOMAIN-SUFFIX,{s}" for s in sorted(suffixes)]

    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    os.replace(tmp, OUT)
    print(f"merge_adblock: wrote {OUT} ({len(out)} lines)")


if __name__ == "__main__":
    main()
