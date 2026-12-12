#!/usr/bin/env python3
"""Merge MaYIHEI/paperclip's check-in and cookie Surge modules into one.

The upstream project ships two modules that must be installed together:
  - paperclip-checkin.sgmodule: cron check-ins, summary, panel (no MITM)
  - paperclip-cookie.sgmodule:  cookie capture scripts + MITM hostnames

This script regenerates modules/paperclip.sgmodule from the latest upstream
copies on every sync run, so new services / capture rules / MITM hosts added
upstream flow in automatically. Local choices baked into the merge:

  - Capture scripts reuse the check-in switches (one switch per service
    controls both its cron check-in and its cookie capture).
  - A master `capture` argument gates every capture script line and the
    MITM hostname line: leave it empty to capture cookies, set it to `#`
    afterwards to stop decrypting the MITM domains while cron check-ins
    keep running (the behaviour the upstream two-module split provides).
  - All services default to enabled, exactly as upstream.
  - Notifications are per-service (merge=false) AND the daily summary
    notification still runs at summary_cron time: the summary entry is
    decoupled from the merge switch (Surge passes merge=true to the
    summary script only; Loon drops its enable=${merge} gate), because
    upstream summary.js skips itself when merge=false.

Any structural surprise (missing sections, cookie switches that no longer
match check-in switches, duplicate rendered script names, ...) aborts the
merge and leaves the previously generated module untouched.
"""

import os
import re
import sys
import tempfile
import urllib.request

CHECKIN_URL = (
    "https://raw.githubusercontent.com/MaYIHEI/paperclip/refs/heads/main/"
    "surge/paperclip-checkin/paperclip-checkin.sgmodule"
)
COOKIE_URL = (
    "https://raw.githubusercontent.com/MaYIHEI/paperclip/refs/heads/main/"
    "surge/paperclip-cookie/paperclip-cookie.sgmodule"
)
LOON_CHECKIN_URL = (
    "https://raw.githubusercontent.com/MaYIHEI/paperclip/refs/heads/main/"
    "loon/paperclip-checkin/paperclip-checkin.lpx"
)
LOON_COOKIE_URL = (
    "https://raw.githubusercontent.com/MaYIHEI/paperclip/refs/heads/main/"
    "loon/paperclip-cookie/paperclip-cookie.lpx"
)
LOON_OUTPUT = os.path.join(
    os.path.dirname(__file__), "..", "modules", "loon", "paperclip.plugin"
)
OUTPUT = os.path.join(os.path.dirname(__file__), "..", "modules", "paperclip.sgmodule")

ARG_RE = re.compile(r'([A-Za-z0-9_]+):("(?:[^"]*)"|[^,]*)')
SECTION_RE = re.compile(r"^\[([A-Za-z]+)\]\s*$")
ENTRY_RE = re.compile(r"^(.+?)\s*=\s*type=")
COOKIE_NAME_RE = re.compile(r"^(\{\{\{([A-Za-z0-9_]+)\}\}\}(?: \d+)?) = ")


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Uu1819-sync"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read().decode("utf-8")


def parse_module(text, label):
    lines = text.splitlines()
    header = {}
    sections = {}
    current = None
    for line in lines:
        m = SECTION_RE.match(line)
        if m:
            current = m.group(1)
            sections.setdefault(current, [])
            continue
        if current is None:
            hm = re.match(r"^#!([a-z-]+)=(.*)$", line)
            if hm:
                header[hm.group(1)] = hm.group(2)
        else:
            sections[current].append(line)
    if "Paperclip" not in header.get("name", ""):
        raise ValueError(f"{label}: unexpected module name {header.get('name')!r}")
    if "arguments" not in header or "Script" not in sections:
        raise ValueError(f"{label}: missing arguments or [Script] section")
    return header, sections


def parse_arguments(raw, label):
    args = ARG_RE.findall(raw)
    keys = [k for k, _ in args]
    if len(keys) != len(set(keys)):
        raise ValueError(f"{label}: duplicate argument keys")
    # Re-joining must reproduce the upstream string, otherwise the format
    # changed (e.g. commas inside values) and our parse cannot be trusted.
    if ",".join(f"{k}:{v}" for k, v in args) != raw:
        raise ValueError(f"{label}: arguments format not understood")
    return args


def script_entries(lines):
    return [l for l in lines if ENTRY_RE.match(l)]


def render_name(line, defaults):
    name = ENTRY_RE.match(line).group(1)
    for key, value in defaults.items():
        name = name.replace("{{{%s}}}" % key, value)
    return name.strip()


def merge_surge():
    checkin_header, checkin_sections = parse_module(fetch(CHECKIN_URL), "checkin")
    cookie_header, cookie_sections = parse_module(fetch(COOKIE_URL), "cookie")

    if "Panel" not in checkin_sections:
        raise ValueError("checkin: missing [Panel] section")
    if "MITM" not in cookie_sections:
        raise ValueError("cookie: missing [MITM] section")

    checkin_args = parse_arguments(checkin_header["arguments"], "checkin")
    cookie_args = parse_arguments(cookie_header["arguments"], "cookie")
    checkin_keys = {k for k, _ in checkin_args}
    cookie_keys = {k for k, _ in cookie_args}
    if "capture" in checkin_keys or "capture" in cookie_keys:
        raise ValueError("upstream now defines its own 'capture' argument")
    if not cookie_keys <= checkin_keys:
        raise ValueError(
            f"cookie switches without check-in switch: {sorted(cookie_keys - checkin_keys)}"
        )
    if len(checkin_args) < 40 or len(cookie_args) < 30:
        raise ValueError("suspiciously few arguments; upstream layout changed?")

    if "merge" not in checkin_keys or "summary_cron" not in checkin_keys:
        raise ValueError("checkin: merge/summary_cron arguments missing")

    # Per-service notifications plus daily summary: keep the summary cron
    # but pass merge=true to the summary script only (it skips itself when
    # merge=false); check-in scripts still get merge=false.
    checkin_script = []
    summary_patched = 0
    for line in checkin_sections["Script"]:
        if line.startswith("签到汇总 = type=cron"):
            if "merge={{{merge}}}" not in line:
                raise ValueError("checkin: summary argument shape not understood")
            line = line.replace("merge={{{merge}}}", "merge=true", 1)
            summary_patched += 1
        if line.startswith("# 签到汇总："):
            line = "# 签到汇总：按「汇总时间」每天一条通知（与每条单独通知并存）"
        if line.startswith("# 签到战报："):
            line = "# 签到战报：点汇总通知打开，列出今天的成功和奖励、失败、需重抓；需重抓的可在页面上一键清除 Cookie"
        checkin_script.append(line)
    if summary_patched != 1:
        raise ValueError(f"checkin: expected 1 summary cron, found {summary_patched}")
    cookie_script = cookie_sections["Script"]
    if len(script_entries(checkin_script)) < 60:
        raise ValueError("suspiciously few check-in script entries")
    if len(script_entries(cookie_script)) < 30:
        raise ValueError("suspiciously few cookie script entries")

    # Transform capture entries: gate on {{{capture}}} and reuse the
    # check-in switch name with a " Cookie" suffix.
    merged_cookie_lines = []
    transformed = 0
    for line in cookie_script:
        if not line.strip():
            continue
        m = COOKIE_NAME_RE.match(line)
        if not m:
            raise ValueError(f"cookie: unrecognised script line: {line[:80]!r}")
        if m.group(2) not in cookie_keys:
            raise ValueError(f"cookie: script uses unknown switch {m.group(2)!r}")
        merged_cookie_lines.append(
            "{{{capture}}}" + COOKIE_NAME_RE.sub(r"\1 Cookie = ", line, count=1)
        )
        transformed += 1
    if transformed != len(script_entries(cookie_script)):
        raise ValueError("cookie: not every entry was transformed")

    mitm_lines = [l for l in cookie_sections["MITM"] if l.strip()]
    if len(mitm_lines) != 1 or not mitm_lines[0].startswith("hostname = %APPEND%"):
        raise ValueError("cookie: unexpected [MITM] section shape")
    hosts = [h.strip() for h in mitm_lines[0].split("%APPEND%", 1)[1].split(",") if h.strip()]
    if len(hosts) < 20:
        raise ValueError("suspiciously few MITM hostnames")

    # Rendered script names (with default argument values) must be unique,
    # otherwise Surge would reject or shadow entries.
    merged_args = [(k, "false" if k == "merge" else v) for k, v in checkin_args]
    defaults = {k: v.strip('"') for k, v in merged_args}
    defaults["capture"] = ""
    names = [render_name(l, defaults) for l in script_entries(checkin_script)]
    names += [render_name(l, defaults) for l in merged_cookie_lines]
    if len(names) != len(set(names)):
        dupes = sorted({n for n in names if names.count(n) > 1})
        raise ValueError(f"duplicate rendered script names: {dupes}")
    if any("{{{" in n for n in names):
        raise ValueError("unresolved argument placeholder in a script name")

    arguments = 'capture:"",' + ",".join(f"{k}:{v}" for k, v in merged_args)
    upstream_desc = checkin_header.get("arguments-desc", "")
    upstream_desc, n = re.subn(
        r"merge：.*?\\n",
        "merge：通知方式，默认 false=每个服务单独通知，每日汇总照常发送；"
        "改成 true 则各脚本不单独弹通知、只发每日汇总\\\\n",
        upstream_desc,
        count=1,
    )
    if n != 1:
        raise ValueError("checkin: merge description not found")
    arguments_desc = (
        "capture：Cookie 抓取总开关。留空=开启抓取（同时解密 %d 个 MITM 域名）；"
        "抓完 Cookie 后改成 # 关闭抓取与解密，定时签到不受影响。只能留空或填 #\\n"
        % len(hosts)
    ) + upstream_desc

    out = []
    out.append("#!name=Paperclip · 签到+Cookie 合集（自动同步合并版）")
    out.append(
        "#!desc=MaYIHEI/paperclip 签到合集与 Cookie 抓取合集合并为一个模块，"
        "由同步流水线每小时自动跟随上游更新。每个服务一个开关，同时控制定时签到与 Cookie 抓取"
        "（默认全开，没抓 Cookie 的脚本会自动跳过）；capture 留空开启抓取，抓完改成 # "
        "关闭抓取与 MITM 解密。每个服务单独弹签到通知，每日汇总照常发送；面板显示今天的签到汇总。"
    )
    out.append("#!author=MaYIHEI")
    out.append("#!homepage=https://github.com/MaYIHEI/paperclip")
    out.append("#!category=签到")
    out.append("#!arguments=" + arguments)
    out.append("#!arguments-desc=" + arguments_desc)
    out.append("")
    out.append("[Script]")
    out.extend(checkin_script)
    out.append("")
    out.append("# ===== Cookie 抓取（capture 改成 # 后整段停用） =====")
    out.extend(merged_cookie_lines)
    out.append("")
    out.append("[Panel]")
    out.extend(checkin_sections["Panel"])
    out.append("")
    out.append("[MITM]")
    out.append("{{{capture}}}" + mitm_lines[0])
    out.append("")
    content = "\n".join(out)
    if "summary_cron" not in content or "merge:false" not in content:
        raise ValueError("generated module lost summary_cron or per-service notifications")
    if "merge=true&" not in content and "merge=true\"" not in content:
        raise ValueError("summary entry not decoupled from merge switch")

    output_path = os.path.normpath(OUTPUT)
    old = ""
    if os.path.exists(output_path):
        with open(output_path, encoding="utf-8") as f:
            old = f.read()
    if content == old:
        print(f"paperclip.sgmodule unchanged ({len(names)} scripts, {len(hosts)} MITM hosts)")
        return 0
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(output_path), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(content)
        os.replace(tmp, output_path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise
    print(f"paperclip.sgmodule regenerated ({len(names)} scripts, {len(hosts)} MITM hosts)")
    return 0


def parse_loon(text, label):
    header, sections, current = {}, {}, None
    for line in text.splitlines():
        m = re.match(r"^\[([A-Za-z]+)\]\s*$", line)
        if m:
            current = m.group(1)
            sections.setdefault(current, [])
            continue
        if current is None:
            hm = re.match(r"^#!([a-z_]+)\s*=\s*(.*)$", line)
            if hm:
                header[hm.group(1)] = hm.group(2)
        else:
            sections[current].append(line)
    if "Paperclip" not in header.get("name", ""):
        raise ValueError(f"{label}: unexpected plugin name {header.get('name')!r}")
    if "Script" not in sections:
        raise ValueError(f"{label}: missing [Script] section")
    return header, sections


def write_if_changed(path, content, label):
    path = os.path.normpath(path)
    old = ""
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            old = f.read()
    if content == old:
        print(f"{label} unchanged")
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(content)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise
    print(f"{label} regenerated")


def merge_loon():
    """Same merge for Loon: one plugin, capture switch gates capture
    scripts, per-service notifications (merge=false) plus daily summary."""
    checkin_header, checkin_sections = parse_loon(fetch(LOON_CHECKIN_URL), "loon checkin")
    cookie_header, cookie_sections = parse_loon(fetch(LOON_COOKIE_URL), "loon cookie")
    if "Argument" not in checkin_sections:
        raise ValueError("loon checkin: missing [Argument] section")
    mitm_key = "MITM" if "MITM" in cookie_sections else "Mitm"
    if mitm_key not in cookie_sections:
        raise ValueError("loon cookie: missing [MITM] section")

    arg_lines, merge_seen, summary_arg_seen = [], 0, 0
    for line in checkin_sections["Argument"]:
        if re.match(r"^capture\s*=", line):
            raise ValueError("loon upstream now defines its own 'capture' argument")
        if re.match(r"^summary_cron\s*=", line):
            summary_arg_seen += 1
        if re.match(r"^merge\s*=", line):
            line, n = re.subn(r"switch,true", "switch,false", line, count=1)
            if n != 1:
                raise ValueError("loon checkin: merge switch shape not understood")
            merge_seen += 1
        arg_lines.append(line)
    if merge_seen != 1 or summary_arg_seen != 1:
        raise ValueError("loon checkin: merge/summary_cron argument not found exactly once")
    if sum(1 for l in arg_lines if re.match(r"^[A-Za-z0-9_]+\s*=", l)) < 40:
        raise ValueError("loon checkin: suspiciously few arguments")

    checkin_script, summary_patched = [], 0
    for line in checkin_sections["Script"]:
        if line.startswith("cron ${summary_cron}"):
            if not line.rstrip().endswith("enable=${merge}"):
                raise ValueError("loon checkin: summary enable gate shape not understood")
            line = line.rstrip()[: -len(", enable=${merge}")]
            summary_patched += 1
        if line.startswith("# 签到汇总："):
            line = "# 签到汇总：按「汇总时间」每天一条通知（与每条单独通知并存）"
        if line.startswith("# 签到战报："):
            line = "# 签到战报：点汇总通知打开，列出今天的成功和奖励、失败、需重抓；需重抓的可在页面上一键清除 Cookie"
        checkin_script.append(line)
    if summary_patched != 1:
        raise ValueError(f"loon checkin: expected 1 summary cron, found {summary_patched}")
    n_checkin = sum(1 for l in checkin_script if l.strip() and not l.startswith("#"))
    if n_checkin < 60:
        raise ValueError("loon checkin: suspiciously few script entries")

    cookie_lines = []
    for line in cookie_sections["Script"]:
        if not line.strip() or line.startswith("#"):
            continue
        if " with " not in line or "enable=" in line:
            raise ValueError(f"loon cookie: unrecognised script line: {line[:80]!r}")
        cookie_lines.append(line.rstrip() + ", enable=${capture}")
    if len(cookie_lines) < 30:
        raise ValueError("loon cookie: suspiciously few script entries")

    mitm_lines = [l for l in cookie_sections[mitm_key] if l.strip()]
    if len(mitm_lines) != 1 or not mitm_lines[0].startswith("hostname ="):
        raise ValueError("loon cookie: unexpected [MITM] section shape")
    hosts = [h.strip() for h in mitm_lines[0].split("=", 1)[1].split(",") if h.strip()]
    if len(hosts) < 20:
        raise ValueError("loon cookie: suspiciously few MITM hostnames")

    out = []
    out.append("#!name=Paperclip · 签到+Cookie 合集（自动同步合并版）")
    out.append(
        "#!desc=MaYIHEI/paperclip 签到合集与 Cookie 抓取合集合并为一个插件，"
        "由同步流水线每小时自动跟随上游更新。每个服务一个签到开关（默认全开，"
        "没抓 Cookie 的脚本会自动跳过）；「Cookie 抓取」开关打开时抓取、抓完关掉"
        "即可停抓（MITM 域名仍在解密列表内，介意的话抓完可暂时停用整个插件）。"
        "每个服务单独弹签到通知，每日汇总照常发送；小组件/战报保留。"
    )
    out.append("#!author=MaYIHEI")
    out.append("#!homepage=https://github.com/MaYIHEI/paperclip")
    if checkin_header.get("icon"):
        out.append("#!icon=" + checkin_header["icon"])
    if checkin_header.get("loon_version"):
        out.append("#!loon_version = " + checkin_header["loon_version"])
    out.append("#!tag=签到, Cookie")
    out.append("")
    out.append("[Argument]")
    out.append(
        "capture = switch,true,tag=【Cookie 抓取】总开关,"
        "desc=打开时抓取 Cookie；抓完关掉即可停抓，定时签到不受影响"
    )
    out.extend(arg_lines)
    out.append("")
    out.append("[Script]")
    out.extend(checkin_script)
    out.append("")
    out.append("# ===== Cookie 抓取（关掉「Cookie 抓取」开关后整段停用） =====")
    out.extend(cookie_lines)
    out.append("")
    out.append("[MITM]")
    out.extend(mitm_lines)
    out.append("")
    content = "\n".join(out)
    if "summary_cron" not in content or "merge = switch,false" not in content:
        raise ValueError("generated loon plugin lost summary_cron or per-service notifications")
    if "enable=${merge}" in content:
        raise ValueError("loon summary still gated on merge switch")
    if content.count("enable=${capture}") != len(cookie_lines):
        raise ValueError("loon cookie: capture gating count mismatch")
    write_if_changed(LOON_OUTPUT, content, "loon/paperclip.plugin")
    print(f"loon paperclip: {n_checkin} checkin + {len(cookie_lines)} cookie scripts, {len(hosts)} MITM hosts")
    return 0


def main():
    rc = merge_surge()
    if rc:
        return rc
    return merge_loon()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # keep the previous module, fail the sync run
        print(f"FAILED (kept local copy): paperclip.sgmodule: {exc}", file=sys.stderr)
        sys.exit(1)
