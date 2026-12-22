#!/usr/bin/env python3
"""Собирает офлайн-версию игры одним файлом: dist/svoya-igra.html (можно открыть двойным кликом)."""
import pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'index.html').read_text(encoding='utf-8')
html = html.replace('<link rel="stylesheet" href="css/style.css?v=24">', '<style>' + (root / 'css/style.css').read_text(encoding='utf-8') + '</style>')
def inline(m):
    src = (root / m.group(1).split('?')[0]).read_text(encoding='utf-8').replace('</script', '<\\/script')
    return '<script>' + src + '</script>'
html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
out = root / 'dist' / 'svoya-igra.html'; out.parent.mkdir(exist_ok=True); out.write_text(html, encoding='utf-8')
print(out, len(html))
