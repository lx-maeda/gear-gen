const G=require('./gearcore.js');
const cats=Object.assign({},require('./catalog_G.json'),require('./catalog_S.json'));
let ok=0,ng=[];const t0=Date.now();
for(const [id,d] of Object.entries(cats)){
  for(const nz of ["0.4","0.2"]){
    const m=G.minSize(d,nz); const e=d.min_d[nz];
    if(m===e) ok++; else ng.push(`${id} ${nz}: js=${m} py=${e}`);
  }
}
console.log("match",ok,"/",ok+ng.length,"time",(Date.now()-t0)/1000,"s");console.log(ng.join("\n"));
