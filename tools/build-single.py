#!/usr/bin/env python3
"""Собирает офлайн-версию игры одним файлом: dist/svoya-igra.html (можно открыть двойным кликом)."""
import pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'index.html').read_text(encoding='utf-8')
import base64
def css(m):
    t = (root / m.group(1).split('?')[0]).read_text(encoding='utf-8')
    t = re.sub(r'url\(\.\./(fonts/[^)]+)\)', lambda f: 'url(data:font/woff2;base64,' + base64.b64encode((root / f.group(1)).read_bytes()).decode() + ')', t)
    return '<style>' + t + '</style>'
html = re.sub(r'<link rel="preload"[^>]*>\n?', '', html)
html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', css, html)
def inline(m):
    src = (root / m.group(1).split('?')[0]).read_text(encoding='utf-8').replace('</script', '<\\/script')
    return '<script>' + src + '</script>'
html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
out = root / 'dist' / 'svoya-igra.html'; out.parent.mkdir(exist_ok=True); out.write_text(html, encoding='utf-8')
print(out, len(html))
