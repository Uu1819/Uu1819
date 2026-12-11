#!/usr/bin/env python3
# 生成独立的应用去广告名单 rules/AppAdblock.list:
#   Blockads.source.sgmodule -> thNylHx/Tools 的 Blockads 合集模块原样下载件
#   HongGuo.source.lpx       -> Tartarus2014 的红果短剧去广告插件原样下载件
# 只取 [Rule] 段策略为 REJECT* 的 DOMAIN / DOMAIN-SUFFIX / DOMAIN-KEYWORD 规则
# (脚本/Rewrite/Map Local/IP/URL-REGEX 等名单格式装不下, 跳过; DIRECT 例外规则
# 不进名单, 由各配置本地规则处理), 剔除宽泛/高风险条目 (见 EXCLUDED),
# 再减去已被 adblock-merged.list 覆盖的条目, 只保留增量。
# 与主去广告名单分开维护: 某个 App 异常时可单独停用本名单排查。
# 输入缺失或条目数异常时不覆盖旧文件, 退出码非 0。
import os
import sys
from collections import OrderedDict

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
SOURCES = ["Blockads.source.sgmodule", "HongGuo.source.lpx"]
DOMAINSET_SOURCES = []  # Sukka reject 增量已于 2026-12-11 按用户要求移除
# 静态补充清单 (人工筛选的 .cn 增量, 见文件头注释)
EXTRA = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                     "app_adblock_extra.list")
ADBLOCK = os.path.join(BASE, "adblock-merged.list")
OUT = os.path.join(BASE, "AppAdblock.list")
TYPE_ORDER = ["DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD"]

# 剔除清单: (类型, 值) 精确匹配
# - httpdns/httpsdns/pangolin: 关键词太宽, 可能误伤正常 App
# - gwp.xiaojukeji.com: 滴滴功能网关, 原模块有脚本配套, 单独拦可能影响滴滴
# - api.sm.cn: 神马搜索接口, 非广告
# - zijieapi.com 后缀 / be-pack / tnc.snssdk: 字节系兜底, 范围过宽可能牵连抖音/汽水等
EXCLUDED = {
    ("DOMAIN-KEYWORD", "httpdns"),
    ("DOMAIN-KEYWORD", "httpsdns"),
    ("DOMAIN-KEYWORD", "pangolin"),
    ("DOMAIN", "gwp.xiaojukeji.com"),
    ("DOMAIN", "api.sm.cn"),
    ("DOMAIN-SUFFIX", "zijieapi.com"),
    ("DOMAIN-KEYWORD", "be-pack"),
    ("DOMAIN-KEYWORD", "tnc.snssdk"),
}


def read_adblock(path):
    d = {t: set() for t in ("DOMAIN", "DOMAIN-SUFFIX", "DOMAIN-KEYWORD", "DOMAIN-WILDCARD")}
    if not os.path.isfile(path) or os.path.getsize(path) == 0:
        print(f"filter_app_adblock: missing/empty input {path}", file=sys.stderr)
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


def extract(path, groups):
    """从模块/插件文件的 [Rule] 段提取 REJECT* 域名规则, 返回提取条数。"""
    if not os.path.isfile(path) or os.path.getsize(path) == 0:
        print(f"filter_app_adblock: missing/empty input {path}", file=sys.stderr)
        sys.exit(1)
    count = 0
    in_rule = False
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            s = line.strip()
            if s.startswith("[") and s.endswith("]"):
                in_rule = s.strip("[]").lower() == "rule"
                continue
            if not in_rule or not s or s.startswith("#"):
                continue
            parts = [p.strip() for p in s.split(",")]
            if len(parts) < 3 or parts[0].upper() not in groups:
                continue
            if not parts[2].upper().startswith("REJECT"):
                continue  # DIRECT 例外不进名单
            kind = parts[0].upper()
            value = parts[1].lower().rstrip(".")
            if (kind, value) in EXCLUDED or value.endswith("skk.moe"):
                continue
            groups[kind].add(value)
            count += 1
    return count


def extract_domainset(path, groups):
    """从 Sukka domainset 文件提取规则: .example.com -> DOMAIN-SUFFIX,
    裸域名 -> DOMAIN。返回提取条数。"""
    if not os.path.isfile(path) or os.path.getsize(path) == 0:
        print(f"filter_app_adblock: missing/empty input {path}", file=sys.stderr)
        sys.exit(1)
    count = 0
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            s = line.strip().lower()
            if not s or s.startswith("#") or " " in s or "," in s:
                continue
            if s.startswith("."):
                kind, value = "DOMAIN-SUFFIX", s[1:].rstrip(".")
            else:
                kind, value = "DOMAIN", s.rstrip(".")
            if "." not in value or (kind, value) in EXCLUDED:
                continue
            if value.endswith("skk.moe"):
                continue  # Sukka 的 canary 水印域名
            groups[kind].add(value)
            count += 1
    return count


def main():
    ad = read_adblock(ADBLOCK)
    groups = OrderedDict((t, set()) for t in TYPE_ORDER)
    total_src = sum(extract(os.path.join(BASE, name), groups) for name in SOURCES)
    total_src += sum(extract_domainset(os.path.join(BASE, name), groups)
                     for name in DOMAINSET_SOURCES)
    if os.path.isfile(EXTRA):
        with open(EXTRA, encoding="utf-8", errors="ignore") as f:
            for line in f:
                s = line.strip()
                if not s or s.startswith("#"):
                    continue
                parts = [p.strip() for p in s.split(",")]
                if len(parts) >= 2 and parts[0].upper() in groups:
                    groups[parts[0].upper()].add(parts[1].lower().rstrip("."))
                    total_src += 1
    if total_src < 300:
        print(f"filter_app_adblock: suspicious source rule count {total_src}, aborting",
              file=sys.stderr)
        sys.exit(1)

    kept = OrderedDict((t, set()) for t in TYPE_ORDER)
    for t in ("DOMAIN", "DOMAIN-SUFFIX"):
        kept[t] = {v for v in groups[t] if not covered(v, ad)}
    kept["DOMAIN-KEYWORD"] = {v for v in groups["DOMAIN-KEYWORD"]
                              if v not in ad["DOMAIN-KEYWORD"]}

    # 剪掉被保留后缀覆盖的冗余条目 (跨来源合并后会出现)
    def suffix_covered(dom, suffixes, include_self=False):
        labels = dom.split(".")
        start = 0 if include_self else 1
        return any(".".join(labels[i:]) in suffixes
                   for i in range(start, len(labels)))

    kept["DOMAIN-SUFFIX"] = {v for v in kept["DOMAIN-SUFFIX"]
                             if not suffix_covered(v, kept["DOMAIN-SUFFIX"])}
    kept["DOMAIN"] = {v for v in kept["DOMAIN"]
                      if not suffix_covered(v, kept["DOMAIN-SUFFIX"],
                                            include_self=True)}

    total = sum(len(v) for v in kept.values())
    if total < 100:
        print(f"filter_app_adblock: suspicious kept count {total}, aborting", file=sys.stderr)
        sys.exit(1)

    counts = ", ".join(f"{k}: {len(v)}" for k, v in kept.items() if v)
    out = [
        "# NAME: App Adblock (Blockads + HongGuo, filtered)",
        "# SOURCES: thNylHx/Tools Blockads.sgmodule + Tartarus2014 红果短剧插件,",
        "#          剔除宽泛/高风险条目并减去 adblock-merged.list 已覆盖部分",
        "# 由 scripts/filter_app_adblock.py 在每次同步时自动生成, 请勿手动编辑",
        f"# {counts}",
        f"# TOTAL: {total}",
    ]
    for kind in TYPE_ORDER:
        out += [f"{kind},{v}" for v in sorted(kept[kind])]

    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    os.replace(tmp, OUT)
    print(f"filter_app_adblock: wrote {OUT} ({total} rules)")


if __name__ == "__main__":
    main()
