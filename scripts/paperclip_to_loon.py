#!/usr/bin/env python3
"""把 modules/paperclip/*.sgmodule 转成 modules/loon/paperclip/*.plugin"""
import os,re,glob
os.makedirs('modules/loon/paperclip',exist_ok=True)
for path in sorted(glob.glob('modules/paperclip/*.sgmodule')):
    if os.path.basename(path)=='hellobike.sgmodule': continue  # 移植版, 不覆盖 Loon 版
    name=os.path.basename(path)[:-9]
    txt=open(path).read()
    meta={}
    for l in txt.splitlines():
        m=re.match(r'#!(\w+)=(.*)',l)
        if m: meta[m.group(1)]=m.group(2)
    scripts=[];hosts=[]
    for l in txt.splitlines():
        l=l.replace('{{{capture}}}','')
        m=re.match(r'(.+?) = type=(\S+?),(.*)',l)
        if m:
            label,typ,rest=m.groups()
            kv=dict(re.findall(r'(\w[\w-]*)=("[^"]*"|[^,]*(?:,[^=,]+(?=,|$))*)',rest))
            # simpler parse
            sp=re.search(r'script-path=([^,]+)',rest)
            if not sp: continue
            url=sp.group(1)
            if typ=='cron':
                cron=re.search(r'cronexp="([^"]+)"',rest).group(1)
                to=re.search(r'timeout=(\d+)',rest)
                arg=re.search(r'argument="([^"]*)"',rest)
                line=f'cron "{cron}" script-path={url}, tag={label.strip()}'
                if to: line+=f', timeout={to.group(1)}'
                if arg: line+=f', argument="{arg.group(1)}"'
                scripts.append(line)
            elif typ in ('http-request','http-response'):
                pat=re.search(r'pattern=(.+?),requires-body',rest) or re.search(r'pattern=(.+?),script-path',rest)
                rb='true' if 'requires-body=true' in rest or 'requires-body=1' in rest else 'false'
                scripts.append(f'{typ} {pat.group(1)} script-path={url}, requires-body={rb}, tag={label.strip()}')
        if l.startswith('hostname'):
            hosts=[h.strip() for h in l.split('=',1)[1].replace('%APPEND%','').split(',') if h.strip()]
    out=[f"#!name={meta.get('name',name)}",f"#!desc={meta.get('desc','')} (Loon 版)","#!author=MaYIHEI (拆分/Loon 适配: Uu1819)","","[Script]"]+scripts
    if hosts: out+=["","[Mitm]","hostname = "+", ".join(hosts)]
    open(f'modules/loon/paperclip/{name}.plugin','w').write('\n'.join(out)+'\n')
print('converted',len(glob.glob('modules/loon/paperclip/*.plugin')))
