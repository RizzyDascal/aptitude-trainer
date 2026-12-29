// Aptitude Trainer engine: ability model, question selection, session building. Pure logic (no DOM) so it can be tested in Node.
(function(root){
const CATS=[['seq','Number sequences'],['odd','Odd one out'],['verb','Verbal reasoning'],['logic','Logical deduction'],['abstract','Abstract reasoning'],['spatial','Spatial reasoning'],['compare','Picture comparison'],['math','Maths & arithmetic'],['code','Coding & symbols'],['rebus','Rebus puzzles']];
// Rebus is a bonus category: practised and screened like the others, but left out of the timed assessment and the overall level.
const EXTRA=new Set(['rebus']);const CORE=CATS.filter(([c])=>!EXTRA.has(c));
const CATNAME=Object.fromEntries(CATS);
const LEVELS=['','Basic','Intermediate','Advanced','Hard','Elite','Legendary'];
const MAXL=6;
// format weights: <1 makes a format come up less often (letter codes kept rare by request)
const FW={cipher:0.25,oddimg:0.5,match:0.5,alphaorder:0.6};
const FMT={rebus:'Rebus',rebuspick:'Rebus — pick the picture',raven:'Raven matrices',setmatrix:'Matrigma matrices',balance:'Balance scales',venn:'Venn diagrams',precise:'Most precise word',sense:'Word meaning in context',ctxsyn:'Synonym in context',ctxant:'Opposite in context',rotodd:'Rotated odd one out',next:'What comes next',missing:'Missing number',wrong:'Find the wrong number',rows:'Row rules',pyramid:'Number pyramids',num:'Numbers',pairs:'Number pairs',words:'Word categories',anagram:'Anagram sets',alpha:'Letter order',letters:'Letter groups',symbols:'Symbol patterns',shapes:'Shapes',analogy:'Analogies',isa:'Category analogies',synonym:'Synonyms',antonym:'Antonyms',oppanalogy:'Opposite analogies',compound:'Compound words',makeword:'Word building',anagcat:'Anagrams',alphaorder:'Alphabetical order',rank:'Ordering',seat:'Seating',syllogism:'Syllogisms',conditional:'If–then logic',calendar:'Calendar',liars:'Truth-tellers & liars',matching:'Matching puzzles',series:'Figure series',matrix:'Matrices',overlay:'Overlay matrices',rotate:'Rotation',mirror:'Reflection',gridrot:'Grid rotation',netfold:'Cube nets',netopp:'Cube faces',punch:'Paper folding',compass:'Directions',clock:'Clocks',oddimg:'Spot the difference',match:'Exact match',rotmatch:'Rotated match',strings:'Clerical checking',griddiff:'Grid differences',arith:'Mental arithmetic',operators:'Missing operators',word:'Word problems',cipher:'Letter codes',numcode:'Number codes',letterseq:'Letter series',symmath:'Symbol equations',codelang:'Code language',symseq:'Symbol transformations',groupfit:'Best fit with group',relation:'Similar / opposite / unrelated',meaning:'Meaning odd one out',twomissing:'Two missing numbers',grid:'Number grids',algebra:'Algebraic reasoning',marked:'Marked figure series'};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function newState(){const ab={},st={};for(const [c] of CATS){ab[c]=1.4;st[c]={n:0,c:0,t:0,d:{},f:{}};}
  return {v:1,created:Date.now(),updated:Date.now(),ability:ab,stats:st,seen:{},sessions:[],hist:[],flags:{},settings:{qtimer:true}};}
function normState(s){const b=newState();if(!s||typeof s!=='object')return b;for(const k of Object.keys(b))if(s[k]===undefined)s[k]=b[k];const ex=CORE.map(([c])=>s.ability[c]).filter(x=>x!==undefined);const avg=ex.length?ex.reduce((x,y)=>x+y,0)/ex.length:1.4;
  for(const [c] of CATS){if(s.ability[c]===undefined)s.ability[c]=EXTRA.has(c)?Math.max(1.4,Math.min(3.5,avg-1)):1.4;/* a new bonus category starts a level below the person's overall level, capped at Advanced */if(!s.stats[c])s.stats[c]={n:0,c:0,t:0,d:{},f:{}};}return s;}
// probability of success; target ~70% when ability == difficulty
const pCorrect=(th,d)=>1/(1+Math.exp(-(1.5*(th-d)+0.85)));
function score(correct,ms,tt){if(!correct)return 0;const r=ms/1000/(tt||40);return r<=1?1:clamp(1-0.25*(r-1),0.75,1);}
function update(S,q,correct,ms,opt){opt=opt||{};const c=q.c,st=S.stats[c];const th=S.ability[c];const P=pCorrect(th,q.d);const s=score(correct,ms,q.tt);
  // streaks: 3+ right (or wrong) in a row in a category moves the level faster, so easy/hard runs don't drag on
  st.sk=correct?Math.max(0,st.sk||0)+1:Math.min(0,st.sk||0)-1;const run=Math.abs(st.sk);const up=s-P>0;let boost=run>=3&&(up===(st.sk>0))&&!(up&&th>=ELITE)?1+0.6*Math.min(run-2,4):1;
  // Elite and Legendary are earned slowly: upward moves are damped above 4.5 and more so above 5.5
  if(up&&th>=ELITE)boost*=th>=LEGEND?0.5:0.65;
  const K=Math.max(0.1,0.55/Math.sqrt(1+st.n/10))*boost;if(!opt.noab)S.ability[c]=clamp(th+K*(s-P),1,6.5);
  st.n++;if(correct)st.c++;st.t+=ms;const dd=st.d[q.d]||(st.d[q.d]=[0,0,0]);dd[0]++;if(correct)dd[1]++;dd[2]+=ms;const ff=st.f[q.f]||(st.f[q.f]=[0,0,0]);ff[0]++;if(correct)ff[1]++;ff[2]+=ms;
  const sn=S.seen[q.id]||[0,0,0,0];sn[0]++;if(correct)sn[1]++;sn[2]=Math.floor(Date.now()/1000);sn[3]=correct?1:0;S.seen[q.id]=sn;S.updated=Date.now();
  return {before:th,after:S.ability[c],P};}
// index: cat -> level -> [questions]
function buildIndex(bank){const ix={},byId={};for(const [c] of CATS){ix[c]={1:[],2:[],3:[],4:[],5:[],6:[]};}for(const q of bank){if(ix[q.c])ix[q.c][q.d].push(q);byId[q.id]=q;}return {ix,byId,bank};}
function rnd(a){return a[Math.floor(Math.random()*a.length)];}
// weighted pick: each format gets equal share regardless of how many questions it has, scaled by FW
function wpick(pool){const byF={};for(const q of pool)(byF[q.f]=byF[q.f]||[]).push(q);const fs=Object.keys(byF);const w=fs.map(f=>FW[f]===undefined?1:FW[f]);let t=Math.random()*w.reduce((a,b)=>a+b,0);for(let i=0;i<fs.length;i++){t-=w[i];if(t<=0)return rnd(byF[fs[i]]);}return rnd(byF[fs[fs.length-1]]);}
// Pick one question: unseen first (target level, then nearest levels), then spaced review of seen ones (wrong + oldest first).
function pick(I,S,c,d,ctx){ctx=ctx||{};const used=ctx.used||new Set(),avoidF=ctx.avoidF||[];const order=[d,d+1,d-1,d+2,d-2].filter(x=>x>=1&&x<=MAXL);
  for(const lv of order){const pool=I.ix[c][lv].filter(q=>!S.seen[q.id]&&!used.has(q.id)&&!S.flags[q.id]);if(pool.length){const fresh=pool.filter(q=>!avoidF.includes(q.f));return wpick(fresh.length?fresh:pool);}}
  // pool exhausted at nearby levels: review seen questions, prioritising previous mistakes and the longest-unseen
  for(const lv of order){const pool=I.ix[c][lv].filter(q=>!used.has(q.id)&&!S.flags[q.id]);if(!pool.length)continue;
    pool.sort((a,b)=>{const sa=S.seen[a.id]||[0,0,0,1],sb=S.seen[b.id]||[0,0,0,1];return (sa[3]-sb[3])||(sa[2]-sb[2]);});return wpick(pool.slice(0,Math.max(1,Math.ceil(pool.length*0.15))));}
  return null;}
function targetLevel(th){const u=Math.random();const off=u<0.15?-1:u<0.68?0:1;return clamp(Math.round(th-0.25+off),1,MAXL);}
// adaptive category choice: weaker and less-practised categories weighted up; avoid long runs of one category
function chooseCat(S,recent,allowed){const cs=(allowed&&allowed.length?allowed:CATS.map(x=>x[0]));if(cs.length===1)return cs[0];const ths=cs.map(c=>S.ability[c]);const mx=Math.max(...ths),mn=Math.min(...ths);
  const w=cs.map(c=>{let x=1+1.6*(mx-S.ability[c])/(mx-mn+0.6)+0.8/Math.sqrt(1+S.stats[c].n/15);const last=recent.slice(-6);if(!last.includes(c))x+=0.6;if(recent.slice(-2).every(y=>y===c))x*=0.15;return x;});
  let t=Math.random()*w.reduce((a,b)=>a+b,0);for(let i=0;i<cs.length;i++){t-=w[i];if(t<=0)return cs[i];}return cs[cs.length-1];}
function nextAdaptive(I,S,opt){opt=opt||{};const recent=opt.recent||[];const c=opt.cat||chooseCat(S,recent,opt.cats);const d=opt.level||targetLevel(S.ability[c]);
  const lastF=(opt.recentF||[]).slice(-3);return pick(I,S,c,d,{used:opt.used,avoidF:lastF});}
// timed assessment: 50 questions spread over all categories; difficulty either a standard recruitment-style mix or centred on ability
function buildAssessment(I,S,opt){opt=opt||{};const N=opt.n||50;const cs=CORE.map(x=>x[0]);const per={};cs.forEach(c=>per[c]=Math.floor(N/cs.length));let rem=N-cs.length*Math.floor(N/cs.length);
  const order=cs.slice().sort(()=>Math.random()-0.5);for(let i=0;i<rem;i++)per[order[i]]++;
  const mix=[1,1,2,2,2,3,3,3,4,4,5,6];const used=new Set(),qs=[];
  for(const c of cs){const lastF=[];for(let k=0;k<per[c];k++){const d=opt.adaptive?targetLevel(S.ability[c]):rnd(mix);const q=pick(I,S,c,d,{used,avoidF:lastF.slice(-2)});if(q){used.add(q.id);qs.push(q);lastF.push(q.f);}}}
  // interleave so categories are mixed, roughly easier-first like real tests
  qs.sort((a,b)=>(a.d+Math.random()*2.2)-(b.d+Math.random()*2.2));return qs;}

// ---------- Screening: ~30 questions, Bayesian estimate of each category's level ----------
const ELITE=4.5,LEGEND=5.5,SCREEN_MAX=4.0,SCREEN_MAXQ=5;// screening never places above the top of Hard
const GRID=[];for(let t=1;t<=6.5001;t+=0.25)GRID.push(+t.toFixed(2));
// Each category keeps its own likelihood; its prior is centred on the overall level estimated from ALL answers so far
// (abilities across categories are correlated), so 3 questions per category are enough for a usable estimate.
const gauss=(m,sd)=>GRID.map(t=>Math.exp(-((t-m)**2)/(2*sd*sd)));
function newScreen(n){const lik={},cnt={};for(const [c] of CATS){lik[c]=GRID.map(()=>1);cnt[c]=0;}return {lik,cnt,n:n||30};}
function statsOf(p){const z=p.reduce((a,b)=>a+b,0);const m=GRID.reduce((a,t,i)=>a+t*p[i],0)/z;const v=GRID.reduce((a,t,i)=>a+(t-m)*(t-m)*p[i],0)/z;return {m,sd:Math.sqrt(v)};}
function scrOverall(sc){const g=gauss(3.5,3);for(const [c] of CATS)sc.lik[c].forEach((x,i)=>g[i]*=x);return statsOf(g);}
function scrPost(sc,c){const o=scrOverall(sc);const pr=gauss(o.m,1.25);return pr.map((x,i)=>x*sc.lik[c][i]);}
function scrStats(sc,c){return statsOf(scrPost(sc,c));}
function screenNext(I,S,sc,ctx){ctx=ctx||{};const cs=CATS.map(x=>x[0]);const per=Math.floor(sc.n/cs.length);
  let cand=cs.filter(c=>sc.cnt[c]<per);const phase2=!cand.length;if(phase2)cand=cs;const minc=Math.min(...cand.map(c=>sc.cnt[c]));cand=cand.filter(c=>sc.cnt[c]===minc);
  if(cand.length>1&&ctx.last)cand=cand.filter(c=>c!==ctx.last);
  const c=phase2?cand.slice().sort((a,b)=>scrStats(sc,b).sd-scrStats(sc,a).sd)[0]:rnd(cand);
  const {m}=scrStats(sc,c);const d=clamp(Math.round(m+0.5),1,SCREEN_MAXQ);// aim where the answer is least predictable
  return pick(I,S,c,d,{used:ctx.used,avoidF:(ctx.recentF||[]).slice(-3)});}
function screenUpdate(sc,q,correct,ms){const s=score(correct,ms,q.tt);const p=sc.lik[q.c];
  for(let i=0;i<GRID.length;i++){const P=0.15+0.82*pCorrect(GRID[i],q.d);p[i]*=correct?Math.pow(P,s)*Math.pow(1-P,1-s):1-P;}
  const mx=Math.max(...p);for(let i=0;i<p.length;i++)p[i]/=mx;sc.cnt[q.c]++;}
function screenApply(S,sc){const out={};for(const [c] of CATS){if(sc.cnt[c]<2)continue;const {m,sd}=scrStats(sc,c);const th=clamp(m,1,SCREEN_MAX);out[c]={th,sd,raw:m};out[c].kept=S.ability[c]>=ELITE;if(!out[c].kept)S.ability[c]=th;/* an Elite/Legendary level earned in practice is never taken away by a screening */S.stats[c].sk=0;}S.screened=Date.now();return out;}
function overall(S){const v=CORE.map(([c])=>S.ability[c]);return v.reduce((a,b)=>a+b,0)/v.length;}
function levelName(th){return LEVELS[clamp(Math.round(th),1,MAXL)];}
function poolInfo(I,S,c){let tot=0,seen=0;for(let d=1;d<=MAXL;d++)for(const q of I.ix[c][d]){tot++;if(S.seen[q.id])seen++;}return {tot,seen};}
const API={CORE,EXTRA,newScreen,screenNext,screenUpdate,screenApply,scrStats,MAXL,FW,CATS,CATNAME,LEVELS,FMT,newState,normState,pCorrect,score,update,buildIndex,pick,targetLevel,chooseCat,nextAdaptive,buildAssessment,overall,levelName,poolInfo,clamp};
if(typeof module!=='undefined'&&module.exports)module.exports=API;else root.Engine=API;
})(typeof window!=='undefined'?window:globalThis);
