#!/usr/bin/env bash
# 从上游拉取最新规则文件到 rules/; 某个源失败时保留本地旧文件, 不中断其余同步。
# sources.tsv 第三列为 convert 标记时, 下载后先做格式转换再比对保存。
set -u
cd "$(dirname "$0")/.."
mkdir -p rules

# 把 xptv.sgmodule (Surge 模块) 转成 RULE-SET 列表:
# 去掉 #! 模块头与 [Rule] 段头, 去掉行尾策略 DIRECT (策略由引用处指定),
# IP-CIDR 的 no-resolve 保留, 注释原样保留, 删除上游写坏的域名行, 规则行去重。
convert_xptv() {
  {
    echo "# XPTV 影视源直连规则 (由 fangkuia/XPTV 的 xptv.sgmodule 自动转换)"
    echo "# 策略由配置中的 RULE-SET 引用处指定 (此表应引用为直连)"
    sed -e '/^#!/d' \
        -e '/^\[Rule\]$/d' \
        -e '/hhplayer\.comundefined/d' \
        -e '/^#/!s/, *DIRECT, *no-resolve/,no-resolve/' \
        -e '/^#/!s/, *DIRECT$//' \
        -e '/^#\(DOMAIN\|IP-CIDR\|IP-CIDR6\)/s/, *DIRECT, *no-resolve/,no-resolve/' \
        -e '/^#\(DOMAIN\|IP-CIDR\|IP-CIDR6\)/s/, *DIRECT$//' "$1"
    # 合并本地补充规则 (scripts/xptv_extra.list), 与上游规则统一去重
    if [ -f scripts/xptv_extra.list ]; then
      echo ""
      echo "# ===== 本地补充 (scripts/xptv_extra.list) ====="
      cat scripts/xptv_extra.list
    fi
  } | awk '/^#/ {print; next} NF==0 {print; next} !seen[$0]++ {print}'
}

fail=0
while IFS=$'\t' read -r name url mode; do
  [ -z "$name" ] && continue
  tmp="$(mktemp)"
  if curl -fsSL --max-time 120 "$url" -o "$tmp" && [ -s "$tmp" ]; then
    if [ "$name" = "China.list" ] && [ -f scripts/china_extra.list ]; then
      { cat "$tmp"; echo ""; echo "# ===== 本地补充 (scripts/china_extra.list) ====="; cat scripts/china_extra.list; echo ""; echo "# ===== ChinaMax 静态 (scripts/chinamax_static.list) ====="; grep -v "^#" scripts/chinamax_static.list; } | awk '/^#/ {print; next} NF==0 {print; next} !seen[$0]++ {print}' > "$tmp.merged" && mv "$tmp.merged" "$tmp"
    fi
    if [ "$name" = "Global.list" ] && [ -f scripts/globalmax_static.list ]; then
      { cat "$tmp"; echo ""; echo "# ===== Global 静态 (scripts/globalmax_static.list) ====="; grep -v "^#" scripts/globalmax_static.list; } | awk '/^#/ {print; next} NF==0 {print; next} !seen[$0]++ {print}' > "$tmp.merged" && mv "$tmp.merged" "$tmp"
    fi
    if [ "$name" = "Apple.list" ] && [ -f scripts/apple_static.list ]; then
      { cat "$tmp"; echo ""; echo "# ===== Apple 静态 (scripts/apple_static.list) ====="; grep -v "^#" scripts/apple_static.list; } | awk '/^#/ {print; next} NF==0 {print; next} !seen[$0]++ {print}' > "$tmp.merged" && mv "$tmp.merged" "$tmp"
    fi
    if [ "$name" = "Google.list" ] && [ -f scripts/google_static.list ]; then
      { cat "$tmp"; echo ""; echo "# ===== Google 静态 (scripts/google_static.list) ====="; grep -v "^#" scripts/google_static.list; } | awk '/^#/ {print; next} NF==0 {print; next} !seen[$0]++ {print}' > "$tmp.merged" && mv "$tmp.merged" "$tmp"
    fi
    if [ "${mode:-}" = "xptv" ]; then
      conv="$(mktemp)"
      convert_xptv "$tmp" > "$conv"
      rm -f "$tmp"
      tmp="$conv"
    fi
    if ! cmp -s "$tmp" "rules/$name" 2>/dev/null; then
      mv "$tmp" "rules/$name"
      echo "updated: $name"
    else
      rm -f "$tmp"
      echo "unchanged: $name"
    fi
  else
    rm -f "$tmp"
    echo "FAILED (kept local copy): $name <- $url" >&2
    fail=1
  fi
done < scripts/sources.tsv

# 合并去广告三件套 (adrules + anti-AD + 1Blocker) 为单一规则集;
# 合并失败时保留旧合并文件, 并让本次同步以失败退出 (下一轮重试)。
if python3 scripts/merge_adblock.py; then
  echo "merged: adblock-merged.list"
else
  echo "FAILED (kept local copy): adblock-merged.list" >&2
  fail=1
fi

# 把合并版去广告名单转成 Quantumult X 格式
if python3 scripts/convert_adblock_qx.py; then
  echo "converted: adblock-merged-qx.list"
else
  echo "FAILED (kept local copy): adblock-merged-qx.list" >&2
  fail=1
fi

# 生成精简版 PCDN 拦截名单 (原料: PCDN.source.list, 减去去广告名单已覆盖部分)
if python3 scripts/filter_pcdn.py; then
  echo "filtered: PCDN.list"
else
  echo "FAILED (kept local copy): PCDN.list" >&2
  fail=1
fi

# 把 PCDN 名单转成 Quantumult X 格式
if python3 scripts/convert_pcdn_qx.py; then
  echo "converted: PCDN-qx.list"
else
  echo "FAILED (kept local copy): PCDN-qx.list" >&2
  fail=1
fi

# 生成独立应用去广告名单 (原料: Blockads 合集模块 + 红果插件, 减去主名单已覆盖部分)
if python3 scripts/filter_app_adblock.py; then
  echo "filtered: AppAdblock.list"
else
  echo "FAILED (kept local copy): AppAdblock.list" >&2
  fail=1
fi

# 把应用去广告名单转成 Quantumult X 格式
if python3 scripts/convert_app_adblock_qx.py; then
  echo "converted: AppAdblock-qx.list"
else
  echo "FAILED (kept local copy): AppAdblock-qx.list" >&2
  fail=1
fi

# 把 OverseasAI 合并进 OpenAI.list (原料: OpenAI.source.list + OverseasAI.list)
if python3 scripts/merge_openai.py; then
  echo "merged: AI.list"
else
  echo "FAILED (kept local copy): AI.list" >&2
  fail=1
fi

# 把 GitHub.list 合并进 Microsoft.list (原料: Microsoft.source.list + GitHub.list)
if python3 scripts/merge_microsoft.py; then
  echo "merged: Microsoft.list"
else
  echo "FAILED (kept local copy): Microsoft.list" >&2
  fail=1
fi

# 把 WeChat.list 合并进 Tencent.list (原料: Tencent.source.list + WeChat.list)
if python3 scripts/merge_tencent.py; then
  echo "merged: Tencent.list"
else
  echo "FAILED (kept local copy): Tencent.list" >&2
  fail=1
fi
# 合并三家 LAN 名单 (blackmatrix7 + Sukka non_ip/ip) 为单一规则集
if python3 scripts/merge_lan.py; then
  echo "merged: LAN.list"
else
  echo "FAILED (kept local copy): LAN.list" >&2
  fail=1
fi

# 把合并 LAN 名单转成 Quantumult X 格式
if python3 scripts/convert_lan_qx.py; then
  echo "converted: LAN-qx.list"
else
  echo "FAILED (kept local copy): LAN-qx.list" >&2
  fail=1
fi

# Paperclip 单独模块拆分: 每 48 小时从上游重新拆分一次
# (状态文件记录上次拆分时间; 未到 48h 的同步直接跳过)
PC_STATE="scripts/.paperclip_split_last"
pc_now=$(date +%s)
pc_last=0
[ -f "$PC_STATE" ] && pc_last=$(cat "$PC_STATE" 2>/dev/null || echo 0)
if [ $((pc_now - pc_last)) -ge 172800 ]; then
  if python3 scripts/split_paperclip.py && python3 scripts/paperclip_to_loon.py > /dev/null; then
    echo "$pc_now" > "$PC_STATE"
    echo "split: paperclip modules (48h)"
  else
    echo "FAILED (kept local copy): paperclip split" >&2
    fail=1
  fi
fi

# QQ音乐合并模块: 每小时拉 ZenmoFeiShi 上游脚本重新套适配层,
# 并按 Paperclip 拆分版 (48h 重拆) 重新生成合并模块
if python3 scripts/sync_qqmusic.py; then
  echo "synced: qqmusic zenmo"
else
  echo "FAILED (kept local copy): qqmusic zenmo" >&2
  fail=1
fi

# 酷狗概念版: 2026-12-30 起为自有明文移植版 modules/kugou_checkin.js, 不再镜像混淆 gist

# 拼多多打卡脚本: 每小时随上游更新
if python3 scripts/sync_pdddk.py; then
  echo "synced: pdddk"
else
  echo "FAILED (kept local copy): pdddk" >&2
  fail=1
fi

# T3打车脚本: 每小时随上游更新
if python3 scripts/sync_t3.py; then
  echo "synced: t3"
else
  echo "FAILED (kept local copy): t3" >&2
  fail=1
fi


# 美团每日领券: 上游文件 2026-12-31 已删除 (404), 本地副本静态保留, 不再同步




# 中国移动签到脚本: 每小时随上游更新
if python3 scripts/sync_cmcc.py; then
  echo "synced: cmcc"
else
  echo "FAILED (kept local copy): cmcc" >&2
  fail=1
fi

# 美的服务签到脚本: 每小时随上游更新
if python3 scripts/sync_midea.py; then
  echo "synced: midea"
else
  echo "FAILED (kept local copy): midea" >&2
  fail=1
fi

# 特来电签到脚本: 每小时随上游更新
if python3 scripts/sync_teld.py; then
  echo "synced: teld"
else
  echo "FAILED (kept local copy): teld" >&2
  fail=1
fi

# 一点点奶茶签到脚本: 每小时随上游更新
if python3 scripts/sync_alittle.py; then
  echo "synced: alittle"
else
  echo "FAILED (kept local copy): alittle" >&2
  fail=1
fi

# 茉莉奶白签到脚本: 每小时随上游更新
if python3 scripts/sync_mlnb.py; then
  echo "synced: mlnb"
else
  echo "FAILED (kept local copy): mlnb" >&2
  fail=1
fi

# 活力伊利签到脚本: 每小时随上游更新
if python3 scripts/sync_hlyl.py; then
  echo "synced: hlyl"
else
  echo "FAILED (kept local copy): hlyl" >&2
  fail=1
fi

# 京东助手脚本: 每小时随上游更新, 套本地补丁 (锚点失效保留旧版并 visibly 失败)
if python3 scripts/sync_jd_helper.py; then
  echo "synced: jd_helper"
else
  echo "FAILED (kept local copy): jd_helper" >&2
  fail=1
fi

# 蛋蛋不语: 上游 2026-12-20 转私库, 本地副本静态保留, 不再同步

# 无忧行签到脚本: 每小时随上游更新
if python3 scripts/sync_wuyouxing.py; then
  echo "synced: wuyouxing"
else
  echo "FAILED (kept local copy): wuyouxing" >&2
  fail=1
fi

# B站签到脚本: 每小时随上游更新
if python3 scripts/sync_bili.py; then
  echo "synced: bili"
else
  echo "FAILED (kept local copy): bili" >&2
  fail=1
fi

# TestFlight 监控脚本: 每小时随上游更新
if python3 scripts/sync_testflight.py; then
  echo "synced: testflight"
else
  echo "FAILED (kept local copy): testflight" >&2
  fail=1
fi

exit $fail

