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


def convert_wildcard(value, stats):
    """把 Surge DOMAIN-WILDCARD 转成 QX 高效类型, 返回 (qx_type, qx_value) 或 None (丢弃)。
    QX 对 host-wildcard 是逐条模式匹配, 官方建议控制在 100 条以下, 因此这里不再输出 host-wildcard:
    - '*.example.com' 或 '*example.com' (通配后是完整域名) -> host-suffix (语义基本等价)
    - '*-ad-sign.byteimg.com' (通配后以 '-' 开头, 固定尾串) -> host-keyword (按尾串包含匹配)
    - 'adservice.google.*' (固定头 + TLD 通配) -> host-keyword (按固定头匹配)
    - 其余中间带 '*' 的动态前缀模式 (如 'log*-*.tiktokv.com') 无法用 host/host-suffix
      等价表达, 强行转父域后缀会误伤整个平台域名, 故丢弃并计数。
    """
    v = value.strip()
    if v.startswith("*.") and "*" not in v[2:]:
        stats["wc_to_suffix"] += 1
        return ("host-suffix", v[2:])
    if v.startswith("*") and "*" not in v[1:]:
        tail = v[1:]
        if tail.startswith("-"):
            stats["wc_to_keyword"] += 1
            return ("host-keyword", tail)
        if tail and tail[0].isalnum() and "." in tail:
            stats["wc_to_suffix"] += 1
            return ("host-suffix", tail)
    if v.endswith(".*") and "*" not in v[:-2]:
        head = v[:-1]  # 保留末尾的点, 如 'adservice.google.'
        if len(head) >= 6:
            stats["wc_to_keyword"] += 1
            return ("host-keyword", head)
    stats["wc_dropped"] += 1
    return None


def main():
    if not os.path.isfile(SRC) or os.path.getsize(SRC) == 0:
        print("convert_adblock_qx: missing/empty adblock-merged.list", file=sys.stderr)
        sys.exit(1)
    counts = {}
    stats = {"wc_to_suffix": 0, "wc_to_keyword": 0, "wc_dropped": 0}
    seen = set()
    out_lines = []

    def emit(qtype, qvalue):
        line = f"{qtype}, {qvalue}, reject"
        if line in seen:
            return
        seen.add(line)
        counts[qtype] = counts.get(qtype, 0) + 1
        out_lines.append(line)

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
            if kind == "DOMAIN-WILDCARD":
                converted = convert_wildcard(value, stats)
                if converted is not None:
                    emit(converted[0], converted[1])
            else:
                emit(MAP[kind], value)
    total = len(out_lines)
    if total < 150000:
        print(f"convert_adblock_qx: suspicious rule count {total}, aborting", file=sys.stderr)
        sys.exit(1)
    header = [
        "# 去广告合并名单 - Quantumult X 格式",
        "# 来源: adrules + anti-AD + 1Blocker + In-AppTracker静态 合并去重 (与 Surge 版 adblock-merged.list 同源)",
        "# 由 scripts/convert_adblock_qx.py 在每次同步时自动生成, 请勿手动编辑",
        "# Surge 的 DOMAIN-WILDCARD 已按 QX 性能建议转换: 完整域名尾串转 host-suffix, "
        f"{stats['wc_to_suffix']} 条; 固定尾串/固定头转 host-keyword, {stats['wc_to_keyword']} 条; "
        f"中间带 * 的动态前缀模式无法等价转换, 丢弃 {stats['wc_dropped']} 条; 本文件不含 host-wildcard",
        f"# host-suffix: {counts.get('host-suffix', 0)}, host-keyword: {counts.get('host-keyword', 0)}, host: {counts.get('host', 0)}",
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
