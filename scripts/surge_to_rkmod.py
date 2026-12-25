#!/usr/bin/env python3
"""Convert Surge .sgmodule files to Reka .rkmod (legacy script api)."""
import re, os, glob, json

def parse(path):
    meta={}; section=None; scripts=[]; mitm=[]; rules=[]; rewrites=[]
    for raw in open(path,encoding='utf-8',errors='replace'):
        line=raw.strip()
        if line.startswith('#!'):
            m=re.match(r'#!(\w[\w-]*)\s*=\s*(.*)',line)
            if m: meta[m.group(1)]=m.group(2).strip()
            continue
        if line.startswith('[') and line.endswith(']'):
            section=line[1:-1].lower(); continue
        if not line or line.startswith('#'): continue
        if section=='script':
            line=line.replace('{{{capture}}}','')
            if '=' not in line: continue
            name,rest=line.split('=',1); name=name.strip()
            kv={}
            # split key=value pairs, values may be quoted
            for m in re.finditer(r'(\w[\w-]*)\s*=\s*("[^"]*"|[^,]+?)(?=,\s*\w[\w-]*\s*=|$)',rest):
                kv[m.group(1)]=m.group(2).strip().strip('"')
            scripts.append((name,kv))
        elif section=='mitm':
            line=line.replace('{{{capture}}}','')
            if line.startswith('hostname'):
                hosts=line.split('=',1)[1].replace('%APPEND%','').strip()
                mitm += [h.strip() for h in hosts.split(',') if h.strip()]
        elif section=='rule':
            rules.append(line)
        elif section in ('url rewrite','header rewrite','body rewrite','map local'):
            rewrites.append((section,line))
    return meta,scripts,mitm,rules,rewrites

def q(s): return json.dumps(str(s),ensure_ascii=False)

def convert(src,dst,mid):
    meta,scripts,mitm,rules,rewrites=parse(src)
    name=meta.get('name',os.path.basename(src))
    out=['schema-version: 1','kind: module','','meta:',
         f'  id: uu1819.{mid}',f'  name: {q(name)}']
    if meta.get('desc'): out.append(f'  description: {q(meta["desc"])}')
    out.append('  author: Uu1819')
    out.append('  homepage: https://github.com/Uu1819/Uu1819')
    if meta.get('category'): out.append(f'  category: {q(meta["category"])}')
    if mitm:
        out += ['','mitm:','  hostnames:'] + [f'    - {q(h)}' for h in dict.fromkeys(mitm)]
    if rules:
        out += ['','rules:']
        for r in rules:
            r=re.sub(r',REJECT(-NO-DROP|-TINYGIF)?$',', reject',r)
            r=re.sub(r',DIRECT$',', direct',r)
            out.append(f'  - {q(r)}')
    if rewrites:
        out += ['','http-rewrites:']
        for sec,line in rewrites:
            m=re.match(r'(\S+)\s+(.+)$',line)
            if not m: continue
            pat,act=m.group(1),m.group(2).strip()
            if act.startswith('- reject'):
                resp='gif' if 'gif' in act else 'dict' if 'dict' in act else '200'
                out += [f'  - match: {q(pat)}','    action: reject',f'    response: {resp}']
            elif act.startswith('http'):
                parts=act.split()
                code=parts[1] if len(parts)>1 else '302'
                out += [f'  - match: {q(pat)}',f'    action: {code}',f'    target: {q(parts[0])}']
    if scripts:
        out += ['','scripts:']
        for i,(sname,kv) in enumerate(scripts):
            typ=kv.get('type','')
            on={'http-request':'http-request','http-response':'http-response','cron':'cron'}.get(typ)
            if not on: continue
            out.append(f'  - id: s{i+1}')
            out.append(f'    name: {q(sname)}')
            out.append(f'    on: {on}')
            out.append('    api: legacy')
            if kv.get('script-path'): out.append(f'    url: {q(kv["script-path"])}')
            if on in ('http-request','http-response') and kv.get('pattern'):
                out.append(f'    match: {q(kv["pattern"])}')
                if kv.get('requires-body') in ('1','true'): out.append('    body: text')
            if on=='cron':
                out.append(f'    cron: {q(kv.get("cronexp","0 8 * * *"))}')
                if kv.get('wake-system')=='1': out.append('    wake: true')
            if kv.get('timeout'): out.append(f'    timeout: {kv["timeout"]}')
            if kv.get('argument'):
                out.append(f'    args: {{ argument: {q(kv["argument"])} }}')
    os.makedirs(os.path.dirname(dst),exist_ok=True)
    open(dst,'w',encoding='utf-8').write('\n'.join(out)+'\n')
    return len(scripts)

if __name__=='__main__':
    total=0
    for src in sorted(glob.glob('modules/*.sgmodule')):
        base=os.path.splitext(os.path.basename(src))[0]
        convert(src,f'modules/reka/{base}.rkmod',base); total+=1
    for src in sorted(glob.glob('modules/paperclip/*.sgmodule')):
        base=os.path.splitext(os.path.basename(src))[0]
        convert(src,f'modules/reka/paperclip/{base}.rkmod',f'paperclip.{base}'); total+=1
    print(f'converted {total} modules')
