#!/usr/bin/env python3
# 把四家 LAN 名单合并成单一规则集 rules/LAN.list:
#   LanBM.source.list        -> blackmatrix7/ios_rule_script 的 Lan.list
#   LanSukkaNonIP.source.list -> Sukka ruleset non_ip/lan.conf
#   LanSukkaIP.source.list    -> Sukka ruleset ip/lan.conf
#   LanValium.source.list     -> Valiumlove/MultiClientProxyCore 的 Lan.list
# 精确去重后, 再剔除被更广规则覆盖的条目 (DOMAIN 被 DOMAIN-SUFFIX 覆盖,
# 小 IP 段被大 IP 段包含) 与 Sukka 的标记域名 (skk.moe 署名域, 非路由规则)。
# IP 段统一补 no-resolve。输入缺失或条目数异常时不覆盖旧文件, 退出码非 0。
import ipaddress
import os
import sys

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
OUT = os.path.join(BASE, "LAN.list")
INPUTS = ["LanBM.source.list", "LanSukkaNonIP.source.list", "LanSukkaIP.source.list", "LanValium.source.list"]
TYPE_ORDER = ["DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "IP-CIDR", "IP-CIDR6"]
KEEP_TYPES = set(TYPE_ORDER)
MIN_RULES = 150


def read_rules(name):
    path = os.path.join(BASE, name)
    if not os.path.isfile(path) or os.path.getsize(path) == 0:
        print(f"merge_lan: missing/empty input {name}", file=sys.stderr)
        sys.exit(1)
    rules = []
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = [p.strip() for p in line.split(",")]
            if len(parts) < 2:
                continue
            rtype, value = parts[0].upper(), parts[1]
            if rtype not in KEEP_TYPES or not value:
                continue
            if "skk.moe" in value or "sukk" in value.lower():
                continue  # Sukka 署名/标记域名, 不是路由规则
            rules.append((rtype, value))
    return rules


def read_extra():
    # 本地补充 (scripts/lan_extra.list): 上游三家未覆盖的条目, 文件缺失时跳过
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "lan_extra.list")
    if not os.path.isfile(path):
        return []
    rules = []
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = [p.strip() for p in line.split(",")]
            if len(parts) >= 2 and parts[0].upper() in KEEP_TYPES and parts[1]:
                rules.append((parts[0].upper(), parts[1]))
    return rules


def main():
    domains, suffixes, keywords = {}, {}, {}
    nets = {"IP-CIDR": {}, "IP-CIDR6": {}}
    all_rules = []
    for name in INPUTS:
        all_rules += read_rules(name)
    all_rules += read_extra()
    for rtype, value in all_rules:
        if rtype == "DOMAIN":
            domains[value.lower()] = value
        elif rtype == "DOMAIN-SUFFIX":
            suffixes[value.lower()] = value
        elif rtype == "DOMAIN-KEYWORD":
            keywords[value.lower()] = value
        else:
            try:
                net = ipaddress.ip_network(value, strict=False)
            except ValueError:
                continue
            nets[rtype][str(net)] = net

    # DOMAIN 被某个 DOMAIN-SUFFIX 覆盖时剔除
    suffix_list = list(suffixes.values())
    domains = {
        k: v for k, v in domains.items()
        if not any(k == s.lower() or k.endswith("." + s.lower()) for s in suffix_list)
    }
    # 小网段被同族大网段包含时剔除
    for rtype in nets:
        items = list(nets[rtype].values())
        nets[rtype] = {
            str(n): n for n in items
            if not any(n != m and n.subnet_of(m) for m in items)
        }

    groups = {
        "DOMAIN": sorted(domains.values(), key=str.lower),
        "DOMAIN-SUFFIX": sorted(suffixes.values(), key=str.lower),
        "DOMAIN-KEYWORD": sorted(keywords.values(), key=str.lower),
        "IP-CIDR": sorted(nets["IP-CIDR"].values(), key=lambda n: (int(n.network_address), n.prefixlen)),
        "IP-CIDR6": sorted(nets["IP-CIDR6"].values(), key=lambda n: (int(n.network_address), n.prefixlen)),
    }
    total = sum(len(v) for v in groups.values())
    if total < MIN_RULES:
        print(f"merge_lan: only {total} rules (< {MIN_RULES}), refusing to overwrite", file=sys.stderr)
        sys.exit(1)

    lines = [
        "# LAN 局域网合并名单 (四源合并, 由 scripts/merge_lan.py 自动生成, 勿手改)",
        "# 来源: blackmatrix7 Lan.list + Sukka ruleset (non_ip/lan.conf + ip/lan.conf) + Valiumlove Lan.list + scripts/lan_extra.list 本地补充",
        "# 已精确去重, 并剔除被更广规则覆盖的条目与 Sukka 标记域名; IP 段统一带 no-resolve",
        f"# 规则数: {total}",
        "",
    ]
    for rtype in TYPE_ORDER:
        for v in groups[rtype]:
            if rtype.startswith("IP-"):
                lines.append(f"{rtype},{v},no-resolve")
            else:
                lines.append(f"{rtype},{v}")
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print(f"merge_lan: wrote {total} rules to LAN.list "
          f"(DOMAIN {len(groups['DOMAIN'])}, SUFFIX {len(groups['DOMAIN-SUFFIX'])}, "
          f"KEYWORD {len(groups['DOMAIN-KEYWORD'])}, CIDR {len(groups['IP-CIDR'])}, CIDR6 {len(groups['IP-CIDR6'])})")


if __name__ == "__main__":
    main()
