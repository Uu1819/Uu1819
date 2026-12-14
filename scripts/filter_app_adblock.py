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
#
# 另外并入 xiaolei7172/ADS (天影规则聚合) 的国内相关增量: 只取 .cn 域名与
# 国内大厂品牌域 (见 ADS_BRAND_SUFFIXES), 全量增量其余 15 万条国外长尾不取;
# 再按 ADS_EXCLUDED_SUFFIXES / ADS_EXCLUDED_RE 筛掉功能域 (政务/教育、图片与
# 视频 CDN、云存储、应用商店/更新、推送/短信/登录验证等)。ADS 文件 13MB,
# 每次同步直接拉取不落盘, 拉取失败则整步失败保留旧名单。
import os
import re
import sys
import urllib.request
from collections import OrderedDict

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "rules")
SOURCES = ["Blockads.source.sgmodule", "HongGuo.source.lpx",
           "AdUltraMax.source.sgmodule",
           "MyBlockAds.source.lpx"]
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
    ("DOMAIN-KEYWORD", "-ad."),
    ("DOMAIN-KEYWORD", "-ads-"),
    ("DOMAIN-KEYWORD", "adservice"),
}

# AdUltraMax (yfamilys APP启动页去广告融合, 源文件静态存仓库: yfamilys 拦
# GitHub runner 拉取, 不进 sources.tsv 自动同步, 需手动更新) 增量功能域剔除:
# 只对该源生效, 不动 Blockads 人工部分。含推送/支付/反欺诈/安全浏览/内容
# CDN/地图与浏览器功能接口/整站主域等; 通用功能词根复用 ADS_EXCLUDED_*。
ULTRA_EXCLUDED_SUFFIXES = (
    "safebrowsing.apple", "safebrowsing.googleapis.com", "temu.com",
    "rumble.com", "iciba.com", "docer.com", "qiyukf.com",
    "fonts.gstatic.cn", "page.amap.com", "apiinit.amap.com",
    "lc.map.baidu.com", "open.ximalaya.com", "novelapp.ixigua.com",
    "default.ixigua.com", "v.uc.cn", "api.open.uc.cn", "tysdk.95516.com",
    "getui.com", "51y5.net", "biliapi.com", "biliapi.net",
    "danmu.youku.com", "s3plus.meituan.net", "ossgw.alicdn.com",
    "hudong.alicdn.com", "ynuf.alipay.com", "ynuf.aliapp.org",
    "zconfig.alibabausercontent.com", "keplerapi.jd.com", "api.jr.mi.com",
    "micloud.xiaomi.net", "browser.miui.com", "stun1.qvb.qcloud.com",
    "vali-ugc.cp31.ott.cibntv.net", "launch.apple.com", "qwapi.apple.com",
    "sinaalicdn.com", "cdn.soulapp.cn", "cdn.moji.com", "me.api.moji.com",
    # MyBlockAds 功能域 (2026-12-14): DoH/银行/音乐/开放平台/整域
    "dns.alidns.com", "mall.icbc.com.cn", "pageviewp.icbc.com.cn",
    "music.y.qq.com", "open.kuaishou.com", "open.douyin.com",
    "kuaishouzt.com", "msmp.abchina.com.cn", "adv.ccb.com",
)
ULTRA_EXCLUDED_RE = re.compile(
    r"safebrowsing|push-service|msg\.push|login\.push|sdk\.open\.talk"
    r"|(^|\.)stun|danmu|micloud|browser\.miui"
)

ADS_URL = ("https://raw.githubusercontent.com/xiaolei7172/ADS/master/"
           "data/rules/surge.list")
# 国内大厂品牌域 (后缀精确匹配, 避免 mi.com 之类子串误伤国外域名)
ADS_BRAND_SUFFIXES = (
    "taobao.com", "tmall.com", "alipay.com", "jd.com", "qq.com", "baidu.com",
    "douyin.com", "douyinpic.com", "xiaomi.com", "miui.com", "huawei.com",
    "hihonor.com", "vivo.com", "oppo.com", "bilibili.com", "weibo.com",
    "sina.com.cn", "netease.com", "tencent.com", "pinduoduo.com",
    "meituan.com", "didiglobal.com", "xiaohongshu.com", "zhihu.com",
    "umeng.com", "jiguang.cn", "snssdk.com", "isnssdk.com", "zijieapi.com",
    "toutiao.com", "pangle.cn", "oceanengine.com", "qpic.cn", "gtimg.cn",
    "163.com", "126.net", "iqiyi.com", "youku.com", "sohu.com", "sogou.com",
    "360.cn", "mi.com", "honor.com", "realme.com", "oneplus.com", "iqoo.com",
)
# 注册域里含这些词的也算国内品牌 (bytedance.com / kuaishouapp.com 等)
ADS_BRAND_LABELS = ("bytedance", "kuaishou", "soulapp", "getui")
# ADS 增量功能域剔除: 内容 CDN / 云存储 / 后端服务整域
ADS_EXCLUDED_SUFFIXES = (
    "sinaimg.cn", "dbankcloud.cn", "dbankedge.cn", "dbankcdn.cn",
    "hihonorcloud.cn", "leancloud.cn", "fraudmetrix.cn", "cup.com.cn",
    "17u.cn", "40017.cn", "juejin.cn", "qpic.cn", "gtimg.cn", "douyucdn.cn",
    "bilivideo.com", "hdslb.com", "byteimg.com", "pstatp.com",
    "weatherol.com.cn", "pandora.xiaomi.com", "fds.api.xiaomi.com",
    "fds-ssl.api.xiaomi.com", "cm.bilibili.com",  # PCDN.list 已有, 避免重复
    "f.360.cn", "s.360.cn",  # 360 防骚扰号码库更新 s.mvconf.f.360.cn / p.s.360.cn (2026-12-14)
)
ADS_EXCLUDED_RE = re.compile(
    r"\.(gov|edu)\.cn$|appstore|appupdate|appupgrade|sysupgrade|goupdate"
    r"|(^|\.)update\.|(^|\.)download\.|download\.|webcast|xmpush|apppush"
    r"|(^|\.)push\.|(^|\.)sms\.|client\.sms|(^|\.)auth\.|login|passport"
    r"|captcha|verif|(^|\.)account\.|(^|\.)pay\.|bestpay|payment"
    r"|kuaishoupay|secpay|unipay|installer|(^|\.)developer\.|bugreport"
    r"|api\.hpplay|file\.video|videocdn|contentcenter-video|live\.video"
    r"|search\.video|search\.miui|upload\.kuaishouzt|storedl"
    r"|gateway\.sogou|open\.toutiao"
)
# 配置里已有 DIRECT 例外的域名不进名单 (避免名单与例外打架)
DIRECT_EXCEPTIONS = {
    "ad.12306.cn", "nex.163.com", "uve.weibo.com", "init.sms.mob.com",
    "sdkapi.sms.mob.com", "code.sms.mob.com", "smartop-sdkapi.jiguang.cn",
    "sdk.verification.jiguang.cn",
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
            if os.path.basename(path).startswith(("AdUltraMax", "MyBlockAds")):
                if value in DIRECT_EXCEPTIONS:
                    continue
                if any(value == x or value.endswith("." + x)
                       for x in ADS_EXCLUDED_SUFFIXES + ULTRA_EXCLUDED_SUFFIXES):
                    continue
                if ADS_EXCLUDED_RE.search(value) or ULTRA_EXCLUDED_RE.search(value):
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


def ads_domestic(domain):
    if domain in ADS_BRAND_SUFFIXES or domain == "umeng.cn":
        return False  # 品牌主域整域不拦, 只取其广告子域
    # 2026-12-14 折中: 不再整取 .cn 长尾 (约1400条含403整站垃圾域),
    # 只留国内大厂品牌广告子域
    if any(domain == b or domain.endswith("." + b)
           for b in ADS_BRAND_SUFFIXES):
        return True
    labels = domain.split(".")
    if len(labels) >= 3 and labels[-2] in ("com", "net", "org") \
            and labels[-1] == "cn":
        registrable = labels[-3]
    elif len(labels) >= 2:
        registrable = labels[-2]
    else:
        return False
    return any(word in registrable for word in ADS_BRAND_LABELS)


def ads_excluded(domain):
    if domain in DIRECT_EXCEPTIONS:
        return True
    if any(domain == s or domain.endswith("." + s)
           for s in ADS_EXCLUDED_SUFFIXES):
        return True
    return bool(ADS_EXCLUDED_RE.search(domain))


def extract_ads(groups):
    """拉取 ADS 的 Surge 名单, 只取国内相关且非功能域的增量候选。"""
    req = urllib.request.Request(ADS_URL, headers={"User-Agent": "Uu1819-sync"})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            text = resp.read().decode("utf-8", errors="ignore")
    except Exception as exc:
        print(f"filter_app_adblock: ADS fetch failed: {exc}", file=sys.stderr)
        sys.exit(1)
    total = 0
    kept = 0
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("DOMAIN-SUFFIX,"):
            continue
        total += 1
        domain = line.split(",", 1)[1].strip().lower().rstrip(".")
        if not domain or ads_excluded(domain) or not ads_domestic(domain):
            continue
        groups["DOMAIN-SUFFIX"].add(domain)
        kept += 1
    if total < 200000 or kept < 300:
        print(f"filter_app_adblock: suspicious ADS counts total={total} "
              f"domestic={kept}, aborting", file=sys.stderr)
        sys.exit(1)
    print(f"filter_app_adblock: ADS domestic candidates {kept} of {total}")
    return kept


def main():
    ad = read_adblock(ADBLOCK)
    groups = OrderedDict((t, set()) for t in TYPE_ORDER)
    total_src = sum(extract(os.path.join(BASE, name), groups) for name in SOURCES)
    total_src += sum(extract_domainset(os.path.join(BASE, name), groups)
                     for name in DOMAINSET_SOURCES)
    total_src += extract_ads(groups)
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
        "# NAME: App Adblock (Blockads + HongGuo + ADS domestic, filtered)",
        "# SOURCES: thNylHx/Tools Blockads.sgmodule + Tartarus2014 红果短剧插件",
        "#          + xiaolei7172/ADS 国内相关增量 (.cn 与国内大厂品牌域, 功能域已筛),",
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
