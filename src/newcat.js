// 新カタログ:注文済みの4つ + 15mm・0.4mmノズルできれいに刷れる新しい形20個(互いに似ないように選ぶ)
const fs=require('fs'); const GC=require(__dirname+'/gearcore.js');
const tpl=fs.readFileSync(__dirname+'/page_template.html','utf8');
const a=tpl.indexOf('// ---------- おまかせ'), b=tpl.indexOf('let ideaToken');
const getK=(o,k)=>k.split('.').reduce((x,y)=>x==null?x:x[y],o);
const clean=(d)=>JSON.parse(JSON.stringify(d));
let seed=20261129; Math.random=()=>{seed=(seed*1103515245+12345)%2147483648; return seed/2147483648;};
eval(tpl.slice(a,b).replace(/^const /gm,'var ').replace(/^function /gm,'function '));
const old=JSON.parse(fs.readFileSync(__dirname+'/catalog.json'));
const keep=['G-009','G-012','G-017','G-025'];
const cands=[];
for(let i=0;i<3000 && cands.length<150;i++){
  let d=fitToSize(randomDesign(false),15,"0.4");
  if(d.web==='solid') continue;
  // 窓がほとんど開いていない(ただの板に見える)形は除く
  const g=GC.build(d,15).base, area=g.reduce((t,r)=>t+require('clipper-lib').Clipper.Area(r),0)/1e6;
  if(area/(Math.PI*7.5*7.5) > 0.7) continue;
  if(GC.check(d,15,"0.4").length) continue;
  cands.push(d);
}
console.error('candidates',cands.length);
// 似ていない順に選ぶ:歯の形・模様・穴の組み合わせが重ならないものを優先
const key=(d)=>[d.tooth.kind,d.web,d.hole].join('/');
const used=new Map(); const pick=[];
for(const k of keep){const d=old[k]; used.set(d.tooth.kind+'/'+d.web,1);}
const score=(d)=>(used.get(d.tooth.kind+'/'+d.web)||0)*3+(used.get('t/'+d.tooth.kind)||0)+(used.get('w/'+d.web)||0)*4+((used.get('w/'+d.web)||0)>=3?100:0);
while(pick.length<20 && cands.length){
  cands.sort((x,y)=>score(x)-score(y));
  const d=cands.shift(); pick.push(d);
  for(const k of [d.tooth.kind+'/'+d.web,'t/'+d.tooth.kind,'w/'+d.web]) used.set(k,(used.get(k)||0)+1);
}
const SZ=[10,11,12,13,14,15,16,17,18,19,20,22,25,30,35,40];
const minOf=(d,nz)=>{for(const D of SZ) if(!GC.check(d,D,nz).length) return D; return null;};
const out={};
for(const k of keep){ const d=clean(old[k]); out[k]=d; }
pick.forEach((d,i)=>{ d.stack=null; d.rot=0; d.min_d={"0.4":minOf(d,"0.4"),"0.2":minOf(d,"0.2")}; out['G-'+String(49+i).padStart(3,'0')]=d; });
fs.writeFileSync(__dirname+'/catalog_new.json',JSON.stringify(out));
for(const [k,d] of Object.entries(out)) console.log(k,d.tooth.kind,d.tooth.n,d.web,d.count,d.hole,JSON.stringify(d.min_d));
