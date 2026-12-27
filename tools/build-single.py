#!/usr/bin/env python3
"""Собирает офлайн-версии одним файлом (можно открыть двойным кликом):
dist/svoya-igra.html — «Своя игра», dist/kviz-blank.html — бланк ответов для квиза."""
import base64, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent

def css(m):
    t = (root / m.group(1).split('?')[0]).read_text(encoding='utf-8')
    t = re.sub(r'url\(\.\./(fonts/[^)]+)\)', lambda f: 'url(data:font/woff2;base64,' + base64.b64encode((root / f.group(1)).read_bytes()).decode() + ')', t)
    return '<style>' + t + '</style>'

def inline(m):
    src = (root / m.group(1).split('?')[0]).read_text(encoding='utf-8').replace('</script', '<\\/script')
    return '<script>' + src + '</script>'

def build(src, dst):
    html = (root / src).read_text(encoding='utf-8')
    html = re.sub(r'<link rel="preload"[^>]*>\n?', '', html)
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', css, html)
    html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
    out = root / 'dist' / dst; out.parent.mkdir(exist_ok=True); out.write_text(html, encoding='utf-8')
    print(out, len(html))

build('index.html', 'svoya-igra.html')
build('blank.html', 'kviz-blank.html')
