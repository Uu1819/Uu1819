#!/usr/bin/env python3
# 把合并后的 rules/LAN.list 转成 Quantumult X 格式 rules/LAN-qx.list:
#   DOMAIN -> host, DOMAIN-SUFFIX -> host-suffix, DOMAIN-KEYWORD -> host-keyword,
#   IP-CIDR -> ip-cidr, IP-CIDR6 -> ip6-cidr; 每行统一带 direct 策略。
# LAN 名单不含通配规则, 不存在 host-wildcard 转换问题。
# 输入缺失或条目数异常时不覆盖旧文件, 退出码非 0。
import os
import sys

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
SRC = os.path.join(BASE, "LAN.list")
OUT = os.path.join(BASE, "LAN-qx.list")
MAP = {
    "DOMAIN": "host",
    "DOMAIN-SUFFIX": "host-suffix",
    "DOMAIN-KEYWORD": "host-keyword",
    "IP-CIDR": "ip-cidr",
    "IP-CIDR6": "ip6-cidr",
}
MIN_RULES = 150


def main():
    if not os.path.isfile(SRC) or os.path.getsize(SRC) == 0:
        print("convert_lan_qx: missing/empty LAN.list", file=sys.stderr)
        sys.exit(1)
    out = []
    with open(SRC, encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = [p.strip() for p in line.split(",")]
            if len(parts) < 2 or parts[0].upper() not in MAP:
                continue
            out.append(f"{MAP[parts[0].upper()]}, {parts[1]}, direct")
    if len(out) < MIN_RULES:
        print(f"convert_lan_qx: only {len(out)} rules (< {MIN_RULES}), refusing to overwrite", file=sys.stderr)
        sys.exit(1)
    header = [
        "# LAN 局域网合并名单 (Quantumult X 版, 由 scripts/convert_lan_qx.py 自 LAN.list 转换)",
        f"# 规则数: {len(out)}",
        "",
    ]
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("\n".join(header + out) + "\n")
    print(f"convert_lan_qx: wrote {len(out)} rules to LAN-qx.list")


if __name__ == "__main__":
    main()
