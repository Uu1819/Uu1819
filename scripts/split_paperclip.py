#!/usr/bin/env python3
"""把 MaYIHEI/paperclip 签到合集+Cookie合集拆成每服务一个单独模块。
输出 modules/paperclip/<key>.sgmodule: 该服务全部 cron (merge=false 单独通知)
+ Cookie 抓取 (capture 参数门控, 空=开, #=关抓取与MITM) + 该服务 MITM 域名。
手动运行刷新; 不进小时同步。"""
import os, re, sys, urllib.request
BASE = os.path.join(os.path.dirname(__file__), "..")
OUT = os.path.join(BASE, "modules", "paperclip")
URLS = {
 "checkin": "https://raw.githubusercontent.com/MaYIHEI/paperclip/refs/heads/main/surge/paperclip-checkin/paperclip-checkin.sgmodule",
 "cookie": "https://raw.githubusercontent.com/MaYIHEI/paperclip/refs/heads/main/surge/paperclip-cookie/paperclip-cookie.sgmodule",
}
def fetch(u):
    req = urllib.request.Request(u, headers={"User-Agent": "Uu1819-sync"})
    return urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "ignore")
def parse_args(text):
    m = re.search(r"^#!arguments=(.*)$", text, re.M)
    args = {}
    if m:
        for part in re.findall(r'(\w+):(?:"([^"]*)"|([^,]+))', m.group(1)):
            args[part[0]] = part[1] or part[2]
    return args
def script_lines(text):
    sec, out = None, []
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("["): sec = line; continue
        if sec == "[Script]" and " = " in line and not line.startswith("#"):
            out.append(line)
    return out
def hosts_of(pattern):
    m = re.match(r"\^?https?:\\/\\/(.+?)\\/", pattern)
    if not m: return []
    host = m.group(1)
    # expand (a|b) alternations, unescape dots
    parts = [host]
    while any("(" in p for p in parts):
        new = []
        for p in parts:
            mm = re.search(r"\(([^()]*)\)", p)
            if not mm: new.append(p); continue
            for alt in mm.group(1).split("|"):
                new.append(p[:mm.start()] + alt + p[mm.end():])
        parts = new
    hosts = []
    for p in parts:
        h = p.replace("\\.", ".").replace("\\-", "-")
        h = re.sub(r"[^A-Za-z0-9.\-*]", "", h)
        if "." in h and h not in hosts: hosts.append(h)
    return hosts

def main():
    checkin, cookie = fetch(URLS["checkin"]), fetch(URLS["cookie"])
    names = parse_args(checkin)
    # hellobike 已换 yang7758258 移植版 (modules/paperclip/hellobike.*), 重拆不得覆盖
    skip = {"hellobike", "merge", "summary_cron", "push_key", "widget_targets",
            "activity_start_target", "template_version"}
    services = [k for k in names if k not in skip]
    crons, captures = {}, {}
    for line in script_lines(checkin):
        m = re.match(r"\{\{\{(\w+)\}\}\}(.*?) = type=cron,", line)
        if m: crons.setdefault(m.group(1), []).append(line)
    for line in script_lines(cookie):
        m = re.match(r"\{\{\{(\w+)\}\}\} = ", line)
        if m: captures.setdefault(m.group(1), []).append(line)
    if len(services) < 30 or len(crons) < 30:
        print("suspicious counts", len(services), len(crons), file=sys.stderr); sys.exit(1)
    os.makedirs(OUT, exist_ok=True)
    index = []
    for key in services:
        if key not in crons: continue
        title = names[key]
        lines = [f"#!name={title}",
                 f"#!desc=Paperclip 单独模块: {title}。先打开对应 App/小程序抓 Cookie(通知获取成功), 之后按原时间自动签到, 单独通知。capture 改成 # 可关抓取与 MITM 解密(签到照常)。",
                 "#!author=MaYIHEI (拆分: Uu1819)",
                 "#!category=签到",
                 '#!arguments=capture:""',
                 '#!arguments-desc=capture: 空=抓取开; #=关抓取与 MITM 解密, 定时签到不受影响',
                 "", "[Script]"]
        for i, line in enumerate(crons[key]):
            body = line.split(" = ", 1)[1].replace("{{{merge}}}", "false")
            suffix = re.match(r"\{\{\{\w+\}\}\}(.*?) = ", line).group(1).strip()
            nm = title + ((" " + suffix) if suffix else ("" if i == 0 else f" {i+1}"))
            lines.append(f"{nm} = {body}")
        hosts = []
        for i, line in enumerate(captures.get(key, [])):
            body = line.split(" = ", 1)[1]
            nm = f"{title} Cookie" if i == 0 else f"{title} Cookie {i+1}"
            lines.append("{{{capture}}}" + f"{nm} = {body}")
            pm = re.search(r"pattern=([^,]+)", body)
            if pm:
                for h in hosts_of(pm.group(1)):
                    if h not in hosts: hosts.append(h)
        if hosts:
            lines += ["", "[MITM]", "{{{capture}}}hostname = %APPEND% " + ", ".join(hosts)]
        path = os.path.join(OUT, key + ".sgmodule")
        with open(path, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
        index.append((key, title, len(crons[key]), len(captures.get(key, [])), hosts))
    for key, title, nc, nk, hosts in index:
        print(f"{key:14s} {title:16s} cron={nc} capture={nk} hosts={','.join(hosts)}")
    print("total", len(index))
if __name__ == "__main__":
    main()
