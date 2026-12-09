import json, subprocess, os
here = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(here, 'src')
t = open(os.path.join(src, 'page_template.html')).read()
core = open(os.path.join(src, 'gearcore.js')).read()
cat = json.load(open(os.path.join(src, 'catalog.json')))
# バージョン = コミット数(これから作るコミットを含める)
try:
    n = int(subprocess.check_output(['git', '-C', here, 'rev-list', '--count', 'HEAD']).decode().strip()) + 1
except Exception:
    n = 1
t = t.replace('/*GEARCORE*/', core).replace('/*CATALOG*/', json.dumps(cat, ensure_ascii=False, separators=(',', ':'))).replace('/*VERSION*/', str(n))
open(os.path.join(src, 'page.html'), 'w').write(t)
full = '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' + t.replace('<div class="wrap">', '</head><body>\n<div class="wrap">', 1) + '\n</body></html>\n'
open(os.path.join(here, 'index.html'), 'w').write(full)
# Cloudflare Pages はこのフォルダだけを公開する(出力フォルダ = public)
os.makedirs(os.path.join(here, 'public'), exist_ok=True)
open(os.path.join(here, 'public', 'index.html'), 'w').write(full)
# 検索に載せない:bot 向けの断り書きと、Cloudflare Pages が全ページに付ける見出し
open(os.path.join(here, 'public', 'robots.txt'), 'w').write('User-agent: *\nDisallow: /\n')
open(os.path.join(here, 'public', '_headers'), 'w').write('/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n')
print('v%d' % n)
