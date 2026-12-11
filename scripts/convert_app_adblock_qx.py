#!/usr/bin/env python3
# 把 rules/AppAdblock.list (Surge 格式) 转成 Quantumult X 格式:
#   rules/AppAdblock-qx.list
# 映射: DOMAIN->host, DOMAIN-SUFFIX->host-suffix, DOMAIN-KEYWORD->host-keyword,
# 策略统一 reject (与 convert_adblock_qx.py 一致, 本名单不含通配规则)。
# 输入缺失或条目数异常时不覆盖旧文件, 退出码非 0。
import os
import sys

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
SRC = os.path.join(BASE, "AppAdblock.list")
OUT = os.path.join(BASE, "AppAdblock-qx.list")
MAP = {
    "DOMAIN": "host",
    "DOMAIN-SUFFIX": "host-suffix",
    "DOMAIN-KEYWORD": "host-keyword",
}


def main():
    if not os.path.isfile(SRC) or os.path.getsize(SRC) == 0:
        print("convert_app_adblock_qx: missing/empty AppAdblock.list", file=sys.stderr)
        sys.exit(1)
    seen = set()
    out_lines = []
    with open(SRC, encoding="utf-8", errors="ignore") as f:
        for line in f:
            s = line.strip()
            if not s or s.startswith("#"):
                continue
            parts = [p.strip() for p in s.split(",")]
            if len(parts) < 2 or parts[0] not in MAP:
                continue
            qline = f"{MAP[parts[0]]}, {parts[1]}, reject"
            if qline not in seen:
                seen.add(qline)
                out_lines.append(qline)
    if len(out_lines) < 100:
        print(f"convert_app_adblock_qx: suspicious count {len(out_lines)}, aborting",
              file=sys.stderr)
        sys.exit(1)
    header = [
        "# NAME: App Adblock (Quantumult X)",
        "# 由 scripts/convert_app_adblock_qx.py 从 AppAdblock.list 自动生成, 请勿手动编辑",
        f"# TOTAL: {len(out_lines)}",
    ]
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(header + out_lines) + "\n")
    os.replace(tmp, OUT)
    print(f"convert_app_adblock_qx: wrote {OUT} ({len(out_lines)} rules)")


if __name__ == "__main__":
    main()
