#!/usr/bin/env python3
# 把 rules/adblock-merged.list (Surge 格式) 转成 Quantumult X 格式:
#   rules/adblock-merged-qx.list
# 映射: DOMAIN-SUFFIX->host-suffix, DOMAIN->host, DOMAIN-KEYWORD->host-keyword,
#       DOMAIN-WILDCARD->host-wildcard (通配符语法两边一致), 策略统一 reject。
# 输入缺失或条目数异常时不覆盖旧文件, 退出码非 0。
import os
import sys

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
SRC = os.path.join(BASE, "adblock-merged.list")
OUT = os.path.join(BASE, "adblock-merged-qx.list")
MAP = {
    "DOMAIN-SUFFIX": "host-suffix",
    "DOMAIN": "host",
    "DOMAIN-KEYWORD": "host-keyword",
    "DOMAIN-WILDCARD": "host-wildcard",
}


def main():
    if not os.path.isfile(SRC) or os.path.getsize(SRC) == 0:
        print("convert_adblock_qx: missing/empty adblock-merged.list", file=sys.stderr)
        sys.exit(1)
    counts = {}
    out_lines = []
    with open(SRC, encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "," not in line:
                continue
            kind, value = (p.strip() for p in line.split(",", 1))
            kind = kind.upper()
            if kind not in MAP:
                print(f"convert_adblock_qx: unknown rule type {kind}", file=sys.stderr)
                sys.exit(1)
            counts[kind] = counts.get(kind, 0) + 1
            out_lines.append(f"{MAP[kind]}, {value}, reject")
    total = len(out_lines)
    if total < 150000:
        print(f"convert_adblock_qx: suspicious rule count {total}, aborting", file=sys.stderr)
        sys.exit(1)
    header = [
        "# 去广告合并名单 - Quantumult X 格式",
        "# 来源: adrules + anti-AD + In-AppTracker 合并去重 (与 Surge 版 adblock-merged.list 同源)",
        "# 由 scripts/convert_adblock_qx.py 在每次同步时自动生成, 请勿手动编辑",
        f"# host-suffix: {counts.get('DOMAIN-SUFFIX', 0)}, host-wildcard: {counts.get('DOMAIN-WILDCARD', 0)}, host-keyword: {counts.get('DOMAIN-KEYWORD', 0)}",
        f"# TOTAL: {total}",
        "# QX 用法: [filter_remote] 里加一行:",
        "# https://raw.githubusercontent.com/Uu1819/Uu1819/main/rules/adblock-merged-qx.list, tag=去广告, force-policy=reject, enabled=true",
    ]
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(header) + "\n" + "\n".join(out_lines) + "\n")
    os.replace(tmp, OUT)
    print(f"convert_adblock_qx: wrote {OUT} ({total} rules)")


if __name__ == "__main__":
    main()
