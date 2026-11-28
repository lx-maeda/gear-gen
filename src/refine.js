// カタログの最小外径を1mm刻みに詰める(gear_gen の値より小さくなる所だけ、JS の判定でOKなら採用)
const G=require('./gearcore.js');const fs=require('fs');
const S=[4,5,6,7,8,9,10,11,12,14,16,18,20,22,25,30,35,40];
for(const f of ['catalog_G.json','catalog_S.json']){
  const c=JSON.parse(fs.readFileSync(f));let n=0;
  for(const [id,d] of Object.entries(c)) for(const nz of ['0.4','0.2']){
    const m=d.min_d[nz]; if(m==null) continue; const i=S.indexOf(m); if(i<=0) continue;
    for(let D=S[i-1]+1; D<m; D++){ if(G.check(d,D,nz).length===0){ d.min_d[nz]=D; n++; console.log(id,nz,m,'->',D); break; } }
  }
  fs.writeFileSync(f.replace('.json','_fine.json'),JSON.stringify(c));
  console.log(f,n,'refined');
}
