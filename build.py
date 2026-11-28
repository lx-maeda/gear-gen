import json
t=open('src/page_template.html').read()
core=open('src/gearcore.js').read()
cat={}
for f in ('src/catalog_G_fine.json','src/catalog_S_fine.json'):
    for k,v in json.load(open(f)).items():
        v.pop('min_s',None); cat[k]=v
t=t.replace('/*GEARCORE*/',core).replace('/*CATALOG*/',json.dumps(cat,ensure_ascii=False,separators=(',',':')))
open('src/page.html','w').write(t)
# 単体で開ける版(GitHub Pages / ファイル渡し用)
full='<!doctype html>\n<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'+t.replace('<div class="wrap">','</head><body>\n<div class="wrap">',1)+'\n</body></html>\n'
open('index.html','w').write(full)
print(len(t))
