/*
 * Shows I've Seen: the page.
 *
 * Every show is one poster element that stays on the page and moves between
 * views: a stage you swipe through, a wall, and stacks by stars, year or
 * theater. `L` holds the layouts, `show()` switches views, `put()` moves a
 * poster. Data comes from firebase-runtime.js through claude.use().
 */
{
const $=i=>document.getElementById(i),B=document.body,root=document.documentElement;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const ro=()=>root.classList.contains('ro');
const RATES=[1,2,2.5,3,3.5,4,4.5,5],WORDS={1:'Bad',2:'Weak',2.5:'Weak+',3:'Good',3.5:'Good+',4:'Great',4.5:'Great+',5:'Masterpiece'};
const SEASONS={winter:'Winter',spring:'Spring',summer:'Summer',fall:'Fall'};
const HEART='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5S3 15 3 8.9A4.9 4.9 0 0 1 12 6.3 4.9 4.9 0 0 1 21 8.9c0 6.1-9 11.6-9 11.6z"/></svg>';
const stars=r=>r?'★'.repeat(r|0)+(r%1?'½':''):'';
const word=r=>WORDS[r]||(r?String(r):'Not rated');
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
const bare=t=>t.trim().replace(/\s+jr\.?$/i,'');            // Frozen Jr counts as Frozen
const base=t=>bare(t).toLowerCase();
const place=v=>v.replace(/\(.*?\)/g,'').replace(/,?\s*cast\s*\d+/i,'').trim()||'Not listed';
const year=s=>s.date.slice(0,4);
const monthSeason=m=>['winter','winter','spring','spring','spring','summer','summer','summer','fall','fall','fall','winter'][m-1];
const seasonOf=s=>s.season||(s.date.length>=7?monthSeason(+s.date.slice(5,7)):'');
const when=s=>s.date?(seasonOf(s)?SEASONS[seasonOf(s)]+' ':'')+year(s):'';
const whenKey=s=>s.date?year(s)+({winter:1,spring:2,summer:3,fall:4}[seasonOf(s)]||0):'0';
const today=()=>{const t=new Date;return`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`};
const isId=v=>typeof v==='string'&&/^[\w-]+$/.test(v);

/* ---------- state ---------- */
let S=[],ups=[],col=null,upCol=null,assets=null,load='loading',upLoad='loading',COLORS={};
let set=[],setName='',setAll=true,view='',idx=0,cur=null,query='',vw=0,vh=0,from='stage',keepY=0,lastList=[];
let ui={sort:'recent',f:'all',look:'wall'};
try{Object.assign(ui,JSON.parse(localStorage.getItem('showsLook')||'{}'))}catch{}
const keepUI=()=>{try{localStorage.setItem('showsLook',JSON.stringify(ui))}catch{}};
const el=new Map(),pos=new Map();

const clean=d=>({title:String(d.title||'Untitled'),venue:String(d.venue||''),n:+d.n||0,count:Math.max(1,+d.count||1),rating:Math.min(5,Math.max(0,+d.rating||0)),fav:!!d.fav,cover:isId(d.cover)?d.cover:'',review:typeof d.review==='string'?d.review.slice(0,5000):'',date:/^\d{4}(-\d{2}(-\d{2})?)?$/.test(d.date||'')?d.date:'',season:SEASONS[d.season]?d.season:'',dateNote:typeof d.dateNote==='string'?d.dateNote.slice(0,400):''});
const record=s=>({title:s.title,venue:s.venue,n:s.n,count:s.count,rating:s.rating,fav:s.fav,cover:s.cover,review:s.review,date:s.date,season:s.season,dateNote:s.dateNote});
const nextN=()=>S.reduce((m,s)=>Math.max(m,s.n),0)+1;

/* ---------- colors ---------- */
const lum=c=>{const f=c.map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*f[0]+.7152*f[1]+.0722*f[2]};
function rgb(h,s,l){const a=s*Math.min(l,1-l),f=n=>{const k=(n+h*12)%12;return l-a*Math.max(-1,Math.min(k-3,9-k,1))};return[f(0),f(8),f(4)]}
function dark(h,s){let l=.46;while(1.05/(lum(rgb(h,s,l))+.05)<6.4)l-=.01;return'#'+rgb(h,s,l).map(v=>Math.round(v*255).toString(16).padStart(2,'0')).join('')}
const plain=t=>{let h=7;for(const c of t.toLowerCase())h=(h*31+c.charCodeAt(0))|0;return dark(Math.abs(h)%360/360,.5)};
const colorOf=s=>COLORS[s.cover]||plain(s.title);
/* photos added on the site get their color here; the rest come from posters/colors.json */
function learn(img,s){
  const odd=img.naturalWidth/img.naturalHeight;img.classList.toggle('odd',odd<.56||odd>.86);
  if(!s.cover||COLORS[s.cover])return;
  try{const c=document.createElement('canvas');c.width=24;c.height=30;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0,24,30);const d=g.getImageData(0,6,24,22).data,bins={};
    for(let i=0;i<d.length;i+=4){const r=d[i]/255,G=d[i+1]/255,b=d[i+2]/255,M=Math.max(r,G,b),m=Math.min(r,G,b),C=M-m,l=(M+m)/2;let h=0;if(C)h=M===r?((G-b)/C+6)%6:M===G?(b-r)/C+2:(r-G)/C+4;const k=C<.08?'g':h*2|0,o=bins[k]||(bins[k]={n:0,h:0,s:0,c:0});o.n++;o.h+=h/6;o.s+=C?C/(1-Math.abs(2*l-1)||1):0;o.c+=C}
    const t=Object.values(bins).reduce((a,o)=>{const q=(o.c/o.n+.04)*Math.sqrt(o.n);return q>a.q?{q,o}:a},{q:-1}).o;
    COLORS[s.cover]=dark(t.h/t.n,t.c/t.n<.08?.1:Math.min(.72,Math.max(.12,t.s/t.n)));el.get(s.id)?.style.setProperty('--k',COLORS[s.cover]);if(cur===s&&(view==='stage'||view==='show'))light(s)}catch{}
}

/* ---------- posters ---------- */
const ready=s=>s.cover&&!s.cover.startsWith('fs-')&&COLORS[s.cover];
const src=(s,big)=>ready(s)?`./posters/${big?'l':'s'}/${s.cover}.jpg`:'/_blob/'+s.cover;
const face=s=>s.cover?`<img src="${src(s)}" alt="" draggable="false"${ready(s)?'':' data-learn'}>`:`<span class="bg"><b>${esc(s.title)}</b><small>${esc(s.venue)}</small></span>`;
const thumb=s=>`<span class="t" style="--k:${colorOf(s)}">${face(s)}</span>`;
const faceKey=s=>[s.cover,s.title,s.venue,s.rating].join('|');
document.addEventListener('load',e=>{const i=e.target;if(i.tagName!=='IMG'||!('learn'in i.dataset))return;const id=i.closest('[data-id]')?.dataset.id,s=S.find(s=>s.id===id);if(s)learn(i,s);else{const q=i.naturalWidth/i.naturalHeight;i.classList.toggle('odd',q<.56||q>.86)}},true);
function make(s){
  let b=el.get(s.id);const k=faceKey(s);if(b?.dataset.k===k)return;
  if(!b){b=document.createElement('button');b.className='p';b.dataset.id=s.id;b.onclick=()=>open(S.find(x=>x.id===b.dataset.id),true);$('house').append(b);el.set(s.id,b)}
  b.dataset.k=k;b.style.setProperty('--k',colorOf(s));b.innerHTML=face(s)+'<i class="shade"></i>';
  b.setAttribute('aria-label',`${s.title}, ${s.venue}${s.rating?', '+s.rating+' stars':''}`)
}
function sharp(s,w){const i=el.get(s.id).querySelector('img');if(i&&ready(s)&&w*devicePixelRatio>190&&!i.dataset.l){i.dataset.l=1;const h=new Image;h.onload=()=>i.src=h.src;h.src=src(s,true)}}
const T=(p,W)=>`translate(${p.x-W/2}px,${p.y-W/1.4}px) perspective(1100px) rotateY(${p.ry||0}deg) rotate(${p.a||0}deg) scale(${p.w/W})`;
function put(s,p,fly,i=0){
  const b=el.get(s.id),o=pos.get(s.id),W=p.W||p.w;
  b.style.width=W+'px';b.style.height=W/.7+'px';b.style.zIndex=p.z||1;b.style.transform=T(p,W);b.style.opacity=p.o??1;b.style.visibility=p.o===0?'hidden':'';
  b.lastChild.style.opacity=p.d||0;b.tabIndex=p.tab?0:-1;b.style.pointerEvents=p.tab?'':'none';
  if(p.o!==0)sharp(s,p.w);
  if(fly&&o&&!calm&&!(o.o===0&&p.o===0)&&(o.x!==p.x||o.y!==p.y||o.w!==p.w||(o.o??1)!==(p.o??1))){b.getAnimations().forEach(a=>a.cancel());
    b.animate([{transform:T(o,W),opacity:o.o??1,visibility:'visible'},{opacity:p.o??1,offset:.3},{transform:T(p,W),opacity:p.o??1,visibility:'visible'}],{duration:720,delay:Math.min(i*4,180),easing:'cubic-bezier(.3,.9,.25,1)',fill:'backwards'})}
  pos.set(s.id,p)
}
const gone=s=>{const o=pos.get(s.id)||{x:vw/2,y:vh/2,w:60};return{...o,w:o.w*.6,W:o.W&&o.W*.6,o:0,z:0,tab:0}};
const wing=(s,f)=>({x:s._i<0?vw/2:s._i<f?-stW*.6:vw+stW*.6,y:stY+(s._i%5-2)*stW*.12,w:stW*.5,o:0,z:0});

/* ---------- layouts: where each poster goes ---------- */
const bar=k=>parseFloat(getComputedStyle(document.querySelector('header'))[k])||0,gut=()=>bar('paddingLeft'),notch=()=>bar('paddingTop');
const L={
  wall(list){
    const g=gut(),W=vw-2*g,cols=vw<340?3:vw<500?4:Math.min(14,Math.round(vw/112)),gap=vw<500?6:9,w=(W-gap*(cols-1))/cols,h=w/.7,top=$('head').offsetTop+$('head').offsetHeight+18,occ={},out=new Map;let max=top,first=0;
    const free=(r,c,n)=>{for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(c+j>=cols||occ[(r+i)+'_'+(c+j)])return false;return true};
    for(const s of list){const n=s.rating===5?2:1;for(let k=first;;k++){const r=k/cols|0,c=k%cols;if(!free(r,c,n))continue;
      for(let i=0;i<n;i++)for(let j=0;j<n;j++)occ[(r+i)+'_'+(c+j)]=1;while(occ[(first/cols|0)+'_'+first%cols])first++;
      const pw=w*n+gap*(n-1),ph=h*n+gap*(n-1);out.set(s.id,{x:g+c*(w+gap)+pw/2,y:top+r*(h+gap)+ph/2,w:Math.min(pw,ph*.7),tab:1});max=Math.max(max,top+(r+n)*(h+gap));break}}
    return{out,h:max+20}},
  list(list){
    const g=gut(),cols=Math.max(1,Math.min(4,(vw-2*g)/320|0)),gap=28,W=(vw-2*g-gap*(cols-1))/cols,row=94,top=$('head').offsetTop+$('head').offsetHeight+14,out=new Map;
    list.forEach((s,i)=>{const x=g+(i%cols)*(W+gap),y=top+(i/cols|0)*row;out.set(s.id,{x:x+28,y:y+row/2,w:54,box:[x,y,W,row]})});
    return{out,h:top+Math.ceil(list.length/cols)*row+20}},
  bars(list,groups){
    const g=vw<600?10:gut(),top=$('head').offsetTop+$('head').offsetHeight+22,bot=Math.max(top+230,vh-150-($('dock').offsetHeight-54)),C=(vw-2*g)/Math.max(groups.length,vw<600?5:7),x0=(vw-C*groups.length)/2,w=Math.min(118,C*.86,Math.max(60,bot-top)*.32),h=w/.7,out=new Map;
    groups.forEach((G,c)=>{const x=x0+C*(c+.5),n=G.list.length,off=n>1?Math.min(h*.5,Math.max(2,(bot-top-h)/(n-1))):0;
      G.list.forEach((s,i)=>out.set(s.id,{x,y:bot-h/2-i*off,w,z:99-i}));G.box=[x-C/2+1,Math.max(top,bot-h-(n-1)*off)-6,C-2,bot+62]});
    return{out,h:Math.max(vh,bot+150)}},
  piles(list,groups){
    const g=gut(),cols=Math.max(2,Math.min(7,vw/190|0)),C=(vw-2*g)/cols,w=Math.min(104,C*.5),h=w/.7,row=h+92,top=$('head').offsetTop+$('head').offsetHeight+30,out=new Map;
    groups.forEach((G,k)=>{const x=g+C*(k%cols+.5),y=top+row*(k/cols|0),n=G.list.length,sp=n>1?Math.min(w*.32,(C-w-26)/(n-1)):0;
      G.list.forEach((s,i)=>{const m=i-(n-1)/2;out.set(s.id,{x:x+m*sp,y:y+h/2+Math.abs(m)*1.5,w,a:m*Math.min(5,24/n),z:n-i})});G.box=[x-C/2+4,y-10,C-8,y+h+62]});
    return{out,h:top+row*Math.ceil(groups.length/cols)}}
};
const group=(list,key)=>{const m=new Map;for(const s of list){const k=key(s);m.has(k)||m.set(k,[]);m.get(k).push(s)}return m};
const best=(a,b)=>b.rating-a.rating||a.n-b.n;
function groupsFor(v,list){
  if(v==='stars'){const m=group(list,s=>s.rating),R=RATES.filter(r=>r!==1||m.has(1));if(m.has(0))R.unshift(0);return R.map(r=>({k:r?String(r).replace('.5','½'):'–',star:!!r,name:r?String(r).replace('.5','½')+(r===1?' star':' stars'):'Not rated',list:m.get(r)||[]}))}
  if(v==='years'){const m=group(list,year);return[...m.keys()].sort((a,b)=>(a||'0').localeCompare(b||'0')).map(y=>({k:y||'No year',none:!y,name:y||'No year yet',list:m.get(y).sort(best)}))}
  const m=group(list,s=>place(s.venue).toLowerCase());return[...m.values()].map(l=>({k:place(l[0].venue),name:place(l[0].venue),list:l.sort(best)})).sort((a,b)=>b.list.length-a.list.length||a.k.localeCompare(b.k))}

/* ---------- search, sort, filter ---------- */
const az=(a,b)=>a.title.localeCompare(b.title,undefined,{numeric:true})||a.n-b.n;
const SORTS={recent:['Newest first',(a,b)=>b.n-a.n],diary:['Diary order',(a,b)=>a.n-b.n],az:['A to Z',az],rating:['Highest rated',(a,b)=>b.rating-a.rating||az(a,b)],most:['Most seen',(a,b)=>b.count-a.count||az(a,b)],date:['Date seen',(a,b)=>whenKey(b).localeCompare(whenKey(a))||a.n-b.n]};
const FILTERS={all:['All shows',()=>true],fav:['Favorites',s=>s.fav],rated:['Rated',s=>s.rating>0],unrated:['Not rated',s=>!s.rating],review:['Reviewed',s=>!!s.review],repeat:['Seen 2+ times',s=>s.count>1],nocover:['No cover',s=>!s.cover],nodate:['No date',s=>!s.date]};
if(!SORTS[ui.sort])ui.sort='recent';if(!FILTERS[ui.f])ui.f='all';
const found=()=>{const q=query.toLowerCase();return S.filter(s=>!q||(s.title+' '+s.venue+' '+s.review).toLowerCase().includes(q))};
const KINDS=[['stats','All stats'],['stars','Stars'],['years','Years'],['theaters','Theaters']];
const isStat=v=>KINDS.some(k=>k[0]===v);
function tools(v){
  if(isStat(v))return KINDS.map(([k,n])=>`<a class="tab" href="#${k}"${k===v?' aria-current="page"':''}>${n}</a>`).join('');
  if(v!=='wall')return'';
  const sel=(id,name,o,on,base)=>`<select class="tab${on!==base?' on':''}" id="${id}" aria-label="${name}">${Object.entries(o).map(([k,x])=>`<option value="${k}"${k===on?' selected':''}>${x[0]}</option>`).join('')}</select>`;
  return sel('fSel','Show which shows',FILTERS,ui.f,'all')+sel('sSel','Sort',SORTS,ui.sort,'recent')+`<button class="tab" id="look" aria-pressed="${ui.look==='list'}">List</button>`}
$('tools').addEventListener('change',e=>{if(e.target.id==='fSel')ui.f=e.target.value;else ui.sort=e.target.value;const id=e.target.id;keepUI();show('wall',true);$(id)?.focus({preventScroll:true})});
$('tools').addEventListener('click',e=>{if(e.target.id!=='look')return;ui.look=ui.look==='list'?'wall':'list';keepUI();show('wall',true);$('look').focus({preventScroll:true})});
function words(v,list,G){
  const n=list.reduce((a,s)=>a+s.count,0),top=G?.filter(g=>!g.none&&g.k!=='–').reduce((a,g)=>g.list.length>a.list.length?g:a,{k:'',list:[]});
  if(!S.length)return['No shows yet',ro()?'':'Tap “Log a show” to add the first one.'];
  if(v==='upcoming')return['Want to see','Shows you plan to see. When you’ve been, tap “I saw it” to move one into your diary.'];
  if(v==='stats')return[`${S.reduce((a,s)=>a+s.count,0)} viewings and counting`,''];
  if(query)return[`${plural(list.length,'show')} for “${query}”`,''];
  if(v==='wall')return ui.f==='all'?[plural(n,'viewing')+' and counting',`${plural(list.length,'production')} of ${plural(new Set(list.map(s=>base(s.title))).size,'title')}.${ui.look==='wall'?' The biggest posters got 5 stars.':''}`]:[`${FILTERS[ui.f][0]}: ${list.length} of ${S.length}`,''];
  if(v==='stars'){const r=list.filter(s=>s.rating);return r.length?[`Most often, it’s ${top.name}`,`The average is ${(r.reduce((a,s)=>a+s.rating,0)/r.length).toFixed(1)} across ${plural(r.length,'show')}. Tap a stack to flip through it.`]:['Nothing rated yet','']}
  if(v==='years'){const u=list.filter(s=>!s.date).length;return top.k?[`${top.k} was the biggest year`,`${plural(top.list.length,'show')} logged.${u?` ${u} still need${u===1?'s':''} a year.`:''} Tap a stack to flip through it.`]:['No years yet','']}
  return[`${top.k} leads with ${plural(top.list.length,'production')}`,`Out of ${plural(G.length,'place')}. Tap a pile to flip through it.`]}

function light(s){const c=s?colorOf(s):'#7a1020';root.style.setProperty('--c',c);$('box').style.setProperty('--tc',c);document.querySelector('meta[name=theme-color]').content=c}

/* ---------- the stage ---------- */
let step=1,stW=0,stY=0,lock=0,tick=0,wheelAt=0;
function stageMetrics(){
  const low=vh<480,text=low?70:vh<620?108:vw<600?132:150,line=low?0:52,dock=$('dock').offsetHeight+32,top=72+notch()+(setName?52:0),avail=vh-top-dock-line-text-14;
  stW=Math.max(70,Math.min(avail*.7,vw*.76,390));stY=top+avail-stW/1.4;step=stW*.92;
  $('light').style.setProperty('--fl',(stY+stW/1.4)/vh*100+'%');
  $('bill').style.top=stY+stW/1.4+(low?8:18)+'px';$('bill').style.setProperty('--ph',stW/.7+'px');$('line').style.top=vh-dock-48+'px'
}
function drawStage(fly){const f=$('rail').scrollLeft/step;for(const s of S){const i=s._i;
  if(i>=0&&Math.abs(i-f)<=5.5){const d=i-f,a=Math.abs(d),k=Math.min(1,a);put(s,{x:vw/2+d*step,y:stY+k*stW*.1,w:stW*(1-.28*k),W:stW,ry:-Math.max(-1,Math.min(1,d))*24,z:50-Math.round(a*4),d:Math.min(.62,k*.42+Math.max(0,a-1)*.08)},fly,a*3)}
  else{const o=pos.get(s.id);if(!o||o.o!==0||(o.x<0)!==(i<f))put(s,wing(s,f),fly)}}}
function bill(anim){
  const s=set[idx],h=$('bT');if(!s){h.textContent=load==='ready'?'No shows yet':'';h.style.fontSize='56px';$('bM').textContent=load==='ready'&&!ro()?'Tap “Log a show” to add the first one.':'';light(null);return}
  cur=s;light(s);const W=vw-2*gut(),n=s.title.length,two=n>16&&vw<900||n>30,room=vh<620?44:vw<600?64:92;
  h.textContent=s.title;h.style.fontSize=Math.min(room*(two?.72:1.15),W*(two?1.7:1)/(n*.41))+'px';
  $('bM').innerHTML=`${esc(s.venue)}${when(s)?', '+esc(when(s)):''}${s.count>1?', seen '+s.count+' times':''} ${s.rating?`<span class="st" role="img" aria-label="${s.rating} stars">${stars(s.rating)}</span>`:''}`;
  if(anim&&!calm)for(const e of[h,$('bM')])e.animate([{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:320,easing:'ease-out'});
  $('scrub').value=idx;$('scrub').setAttribute('aria-valuetext',`${s.title}, ${s.venue}`);[...$('sky').children].forEach((e,i)=>e.classList.toggle('on',i===idx))
}
function buildStage(){
  S.forEach(s=>s._i=set.indexOf(s));const R=$('rail');
  R.style.scrollSnapType='none';R.style.paddingLeft=(vw-step)/2+'px';
  R.innerHTML=set.map((s,i)=>`<button data-i="${i}" style="width:${step}px" aria-label="${esc(s.title+', '+s.venue)}"></button>`).join('')+`<span style="flex:none;width:${(vw-step)/2}px"></span>`;
  $('sky').innerHTML=set.map(s=>`<i style="height:${s.rating?18+s.rating*13:14}%"></i>`).join('');$('line').style.maxWidth=Math.min(760,set.length*30)+'px';$('scrub').max=Math.max(0,set.length-1);
  $('line').style.visibility=set.length>1?'':'hidden';
  $('set').hidden=!setName;$('set').innerHTML=setName?`<button id="unset" aria-label="${esc(setName)}, ${plural(set.length,'show')}. Go back to all shows">${esc(setName)}, ${plural(set.length,'show')} &nbsp;✕</button>`:'';
  lock=1;R.scrollLeft=idx*step;requestAnimationFrame(()=>{R.style.scrollSnapType='';lock=0})
}
const goTo=(i,smooth=true)=>{i=Math.max(0,Math.min(set.length-1,i));$('rail').scrollTo({left:i*step,behavior:smooth&&!calm?'smooth':'instant'})};
$('rail').addEventListener('scroll',()=>{if(view!=='stage'||lock||tick)return;tick=requestAnimationFrame(()=>{tick=0;if(view!=='stage')return;for(const b of el.values())b.getAnimations().forEach(a=>a.finish());drawStage();const i=Math.max(0,Math.min(set.length-1,Math.round($('rail').scrollLeft/step)));if(i!==idx){idx=i;bill(true)}})},{passive:true});
$('rail').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const i=+b.dataset.i;i===idx?open(set[i]):goTo(i)});
$('rail').addEventListener('focusin',e=>{const b=e.target.closest('button');if(b?.matches(':focus-visible')&&+b.dataset.i!==idx)goTo(+b.dataset.i)});
$('rail').addEventListener('wheel',e=>{if(Math.abs(e.deltaY)<=Math.abs(e.deltaX))return;e.preventDefault();const n=performance.now();if(n-wheelAt<170||Math.abs(e.deltaY)<4)return;wheelAt=n;goTo(idx+Math.sign(e.deltaY))},{passive:false});
$('scrub').addEventListener('input',e=>goTo(+e.target.value,false));
$('set').addEventListener('click',()=>{pick(null,'',set[idx]);show('stage',true)});
/* the shows you're flipping through; null means all of them, in diary order */
function pick(list,name,s){setAll=!list;set=list?[...list]:[...S].sort(SORTS.diary[1]);setName=name;idx=Math.max(0,s?set.indexOf(s):0)}

/* ---------- moving between views ---------- */
function show(v,force,stay){
  if(v===view&&!force)return;const oldY=scrollY,was=view,home=stay?oldY:was==='show'&&v===from?keepY:0;
  if(was==='show')flush();if(v==='show'&&was!=='show')keepY=oldY;
  view=v;B.dataset.v=v;vw=root.clientWidth;vh=innerHeight;
  if(oldY-home)for(const[k,p]of pos)pos.set(k,{...p,y:p.y-oldY+home});
  $('info').hidden=v!=='show';$('page').hidden=v!=='stats'&&v!=='upcoming';$('steps').hidden=v!=='show';$('dock').hidden=v==='show';
  document.querySelectorAll('.grp,.li,.none,.zoom').forEach(e=>e.remove());
  const H=$('house').style;H.minHeight=v==='show'||!$('page').hidden?'0':'';H.overflow=v==='show'?'visible':'';
  if(v==='stage'){
    clearFind();if(setAll)pick(null,'',set[idx]);H.height=vh+'px';scrollTo(0,0);stageMetrics();buildStage();bill(!!was&&was!=='stage');drawStage(!!was)
  }else if(v==='show'){
    const s=cur,wide=vw>=820,w=wide?Math.min(vw*.36,(vh-150)*.7,460):Math.min(vw*.56,vh*.33),x=wide?Math.max(gut(),vw*.07)+w/2:vw/2,y=(wide?104:84)+notch()+w/1.4;
    light(s);info(s,stay);$('info').style.setProperty('--px',x+w/2+'px');$('info').style.paddingTop=wide?'':y+w/1.4+26+'px';
    S.forEach(t=>t===s?put(t,{x,y,w,z:24},true):put(t,{...gone(t),y:Math.min(pos.get(t.id)?.y??0,vh*.7)},true));H.height='0';scrollTo(0,home);
    if(s.cover){const z=document.createElement('button');z.className='zoom';z.setAttribute('aria-label','See the whole program photo');z.style.cssText=`left:${x-w/2}px;top:${y-w/1.4}px;width:${w}px;height:${w/.7}px`;z.onclick=()=>{$('full').innerHTML=`<img src="/_blob/${s.cover}" alt="${esc(s.title)} program"><button>Close</button>`;$('full').onclick=()=>$('full').close();$('full').showModal()};$('house').append(z)}
    const i=set.indexOf(s);$('prev').disabled=i<1;$('next').disabled=i<0||i>=set.length-1
  }else{
    let list=found();if(v==='wall'&&!query)list=list.filter(FILTERS[ui.f][1]);
    const G=v==='wall'||!$('page').hidden?null:groupsFor(v,list),[a,b]=words(v,list,G);$('hl').textContent=a;$('sub').textContent=b;$('sub').hidden=!b;
    const x=$('tools').scrollLeft;$('tools').innerHTML=S.length&&!(query&&v==='wall')?tools(v):'';$('tools').scrollLeft=x;$('tools').querySelector('[aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'});
    if(!$('page').hidden){
      $('page').style.paddingTop=$('head').offsetTop+$('head').offsetHeight+26+'px';v==='stats'?stats():upcoming();H.height='0';S.forEach(s=>put(s,gone(s),true));scrollTo(0,home)
    }else{
      if(v==='wall')list.sort(SORTS[ui.sort][1]);lastList=list;const asList=v==='wall'&&ui.look==='list';
      const r=asList?L.list(list):v==='wall'?L.wall(list):v==='theaters'?L.piles(list,G):L.bars(list,G);
      H.height=Math.max(v==='wall'||v==='theaters'?vh-120:vh,r.h)+'px';scrollTo(0,home);
      let i=0;const at=new Map(list.map((s,i)=>[s,i]));S.forEach(s=>{const p=r.out.get(s.id);p?put(s,p,true,at.get(s)):put(s,gone(s),true)});
      if(!list.length&&S.length)$('house').insertAdjacentHTML('beforeend',`<p class="none" style="top:${$('head').offsetTop+$('head').offsetHeight+24}px">${query?'Nothing matches that. Try part of a title or a theater name.':'No shows here.'}</p>`);
      if(asList)$('house').insertAdjacentHTML('beforeend',list.map(s=>{const[x,y,w,h]=r.out.get(s.id).box;return`<button class="li" data-id="${esc(s.id)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;padding-left:72px"><b>${esc(s.title)}</b><span>${esc(s.venue)}${when(s)?', '+esc(when(s)):''}${s.count>1?', ×'+s.count:''}</span><span class="st">${s.rating?stars(s.rating):''}</span></button>`}).join(''));
      G?.forEach(g=>{if(!g.list.length&&v!=='stars')return;const b=document.createElement('button'),[x,y,w,y2]=g.box,narrow=v!=='theaters'&&w<80;b.className='grp';b.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${y2-y}px`;
        b.innerHTML=`<b${g.star?' class="s"':''} style="${narrow?'font-size:'+(g.k.length>5?16:22)+'px':''}">${esc(g.k)}${g.star&&!narrow?'★':''}</b><span>${narrow?g.list.length:plural(g.list.length,'show')}</span>`;b.setAttribute('aria-label',`${g.name}: ${plural(g.list.length,'show')}`);b.disabled=!g.list.length;
        b.onclick=()=>flip(g.list,g.name);$('house').append(b)})
    }
  }
  const key=v==='show'?'':isStat(v)?'stats':v;for(const a of $('dock').querySelectorAll('a')){const on=a.hash==='#'+key;a.classList.toggle('on',on);on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');if(on){$('pill').style.left=a.offsetLeft+'px';$('pill').style.width=a.offsetWidth+'px'}}
}
$('house').addEventListener('click',e=>{const b=e.target.closest('.li');if(b)open(S.find(s=>s.id===b.dataset.id),true)});
const nav=h=>{if(location.hash==='#'+h)route();else location.hash=h};
const flip=(list,name)=>{pick(list,name);nav('stage')};
function open(s,fromWall){if(!s)return;if(view!=='show')from=view;if(fromWall&&view==='wall')pick(lastList,query?`“${query}”`:ui.f==='all'?'':FILTERS[ui.f][0],s);else if(!set.includes(s))pick(null,'',s);cur=s;nav('show-'+s.id)}
const OLD={diary:'wall',rate:'wall'};
function route(){
  if(load!=='ready')return;const h=location.hash.slice(1);
  if(h.startsWith('show-')){const s=S.find(s=>s.id===h.slice(5));if(s){cur=s;if(!set.includes(s))pick(null,'',s);idx=set.indexOf(s);return show('show',true)}}
  const v=OLD[h]||h;show(['stage','wall','stats','stars','years','theaters'].includes(v)||v==='upcoming'&&!ro()?v:'stage',true)}
addEventListener('hashchange',route);
$('dock').addEventListener('click',e=>{const a=e.target.closest('a');if(!a)return;e.preventDefault();if(a.hash==='#stage'&&view==='stage'&&setName)pick(null,'',set[idx]);clearFind();nav(a.hash.slice(1))});
$('back').onclick=()=>nav(from);$('prev').onclick=()=>open(set[set.indexOf(cur)-1]);$('next').onclick=()=>open(set[set.indexOf(cur)+1]);

/* ---------- one show ---------- */
const starBox=(r,off)=>off?`<div><div class="stars" role="img" aria-label="${r?r+' stars':'Not rated'}" style="--w:${r*20}%;cursor:default">★★★★★<span aria-hidden="true">★★★★★</span></div><b class="word">${word(r)}</b></div>`
  :`<div><div class="stars" role="slider" tabindex="0" aria-label="Rating" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${r}" aria-valuetext="${word(r)}" style="--w:${r*20}%">★★★★★<span aria-hidden="true">★★★★★</span></div><b class="word">${r?word(r):'Slide to rate'}</b></div>`;
function wireStars(b,get,done){let v=get(),down=false;const near=x=>RATES.reduce((a,r)=>Math.abs(r-x)<Math.abs(a-x)?r:a);
  const paint=r=>{v=r;b.style.setProperty('--w',r*20+'%');b.setAttribute('aria-valuenow',r);b.setAttribute('aria-valuetext',word(r));b.nextElementSibling.textContent=r?word(r):'Slide to rate'};
  const at=e=>{const q=b.getBoundingClientRect();paint(near(Math.max(1,Math.ceil((e.clientX-q.left)/q.width*10)/2)))};
  b.onpointerdown=e=>{down=true;try{b.setPointerCapture(e.pointerId)}catch{}at(e)};b.onpointermove=e=>down&&at(e);b.onpointerup=()=>{if(down){down=false;done(v)}};b.onpointercancel=()=>{down=false;paint(get())};
  b.onkeydown=e=>{const d={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1}[e.key];if(!d)return;e.preventDefault();e.stopPropagation();paint(RATES[Math.max(0,Math.min(7,RATES.indexOf(v)+d))]);done(v)};return paint}
const seasons=v=>Object.entries(SEASONS).map(([k,n])=>`<option value="${k}"${k===v?' selected':''}>${n}</option>`).join('');
const years=v=>{const c=new Date().getFullYear();return Array.from({length:c-1984},(_,i)=>String(c-i)).map(y=>`<option${y===v?' selected':''}>${y}</option>`).join('')};
function info(s,still){
  const kin=S.filter(k=>base(k.title)===base(s.title)).sort(best),wide=vw>=820,W=wide?vw*.46:vw-40,off=ro(),times=()=>s.count===1?'Seen once':`Seen ${s.count} times`;
  const kinHTML=kin.length>1?`<h3>${off?'':'You’ve seen '}${kin.length} productions of this${off?' in the diary':''}</h3><div class="kin">${kin.map(k=>`<button data-id="${esc(k.id)}" ${k===s?'aria-current="true"':''}>${thumb(k)}${esc(k.venue)}<br><span class="st">${stars(k.rating)}</span></button>`).join('')}</div>`:'';
  $('info').innerHTML=`<h2 style="font-size:${Math.max(44,Math.min(wide?120:84,W*(s.title.length>14?1.9:1)/(s.title.length*.41)))}px">${esc(s.title)}</h2><p class="where">${esc(s.venue)}${when(s)?', '+esc(when(s)):''}</p>${starBox(s.rating,off)}`+(off?
  `<div class="acts">${s.fav?`<span class="pillb" aria-pressed="true">${HEART}Favorite</span>`:''}<span class="pillb">${times()}</span></div>${s.review?`<p class="review">${esc(s.review)}</p>`:''}${kinHTML}`:
  `<div class="acts"><button class="pillb" id="fav" aria-pressed="${s.fav}">${HEART}Favorite</button><span class="pillb seen"><button id="less" aria-label="One fewer time" ${s.count<2?'disabled':''}>−</button><span id="times">${times()}</span><button id="more" aria-label="One more time">+</button></span></div>
  <div class="dp"><select class="field" id="eS" aria-label="Season"><option value="">Season</option>${seasons(seasonOf(s))}</select><select class="field" id="eY" aria-label="Year"><option value="">Year</option>${years(year(s))}</select></div>${s.dateNote?`<p class="dnote">${esc(s.dateNote)}</p>`:''}
  <label class="lb" for="eReview">Review</label><textarea id="eReview" maxlength="5000" placeholder="What did you think? Standout performers, songs, moments…">${esc(s.review)}</textarea><p class="saved" id="saved" role="status"></p>${kinHTML}
  <details id="more2"><summary>Edit details, cover or delete</summary><form id="editForm"><input class="field" id="eTitle" value="${esc(s.title)}" aria-label="Show" required maxlength="200"><input class="field" id="eVenue" value="${esc(s.venue)}" aria-label="Theater or cast" maxlength="200"><button class="pillb white" style="justify-self:start">Save details</button></form>
  <div class="acts">${assets?`<label class="pillb filebtn"><span>${s.cover?'Change cover':'Add a cover'}</span><input type="file" id="coverFile" accept="image/*"></label>${s.cover?'<button class="pillb" id="nocover">Remove cover</button>':''}`:''}${s.rating?'<button class="pillb" id="clear">Clear rating</button>':''}<button class="pillb" id="del">Delete show</button></div></details>`);
  $('info').querySelectorAll('.kin button').forEach(b=>b.onclick=()=>open(S.find(k=>k.id===b.dataset.id)));
  if(!still){$('info').style.animation='none';void $('info').offsetWidth;$('info').style.animation=''}
  if(off)return;
  const again=()=>show('show',true,true),rate=r=>{const o=s.rating;if(o===r)return;s.rating=r;save(s);toast(r?`${s.title}: ${word(r)}`:'Rating cleared',()=>{s.rating=o;save(s);if(view==='show'&&cur===s)again()})};
  wireStars($('info').querySelector('.stars'),()=>s.rating,rate);
  $('fav').onclick=()=>{s.fav=!s.fav;$('fav').setAttribute('aria-pressed',s.fav);save(s)};
  const seen=d=>{s.count=Math.max(1,s.count+d);$('times').textContent=times();$('less').disabled=s.count<2;save(s)};$('less').onclick=()=>seen(-1);$('more').onclick=()=>seen(1);
  $('eS').onchange=$('eY').onchange=()=>{const y=$('eY').value;s.date=y;s.season=y?$('eS').value:'';save(s);$('info').querySelector('.where').textContent=s.venue+(when(s)?', '+when(s):'');if(!y&&$('eS').value)$('saved').textContent='Pick a year too, so the season can be saved.'};
  $('eReview').oninput=()=>{$('saved').textContent='';clearTimeout(revT);revT=setTimeout(flush,900)};$('eReview').onblur=flush;
  $('editForm').onsubmit=e=>{e.preventDefault();const t=$('eTitle').value.trim();if(!t)return;s.title=t;s.venue=$('eVenue').value.trim();make(s);save(s);again();toast('Details saved')};
  if($('coverFile'))$('coverFile').onchange=e=>addCover(s,e.target.files[0]);
  if($('nocover'))$('nocover').onclick=()=>{const old=s.cover;s.cover='';make(s);save(s).then(ok=>ok&&assets?.delete(old)?.catch(()=>{}));again()};
  if($('clear'))$('clear').onclick=()=>{rate(0);again()};
  $('del').onclick=e=>{const b=e.currentTarget;if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Tap again to delete';b.classList.add('white');return}
    clearTimeout(revT);$('eReview').value=s.review;col.doc(s.id).delete().then(()=>toast(s.title+' deleted'),()=>toast('That show could not be deleted. Try again.'))}
}
let revT;
function flush(){clearTimeout(revT);const t=$('eReview');if(!t||!cur||ro())return;const v=t.value.trim();if(v===cur.review||!S.includes(cur))return;cur.review=v;save(cur).then(ok=>{if(ok&&$('saved'))$('saved').textContent='Review saved.'})}
async function save(s){
  make(s);if(!col){toast('Saving is not available right now.');return false}
  try{await col.doc(s.id).set(record(s));return true}
  catch(e){toast(e?.code==='invalid_argument'?'You can view this diary but not change it.':'That change did not save. Try again.');return false}
}
async function fit(file){try{const b=await createImageBitmap(file),k=Math.min(1,1200/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*k);c.height=Math.round(b.height*k);const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(b,0,0,c.width,c.height);return await new Promise(r=>c.toBlob(r,'image/jpeg',.86))||file}catch{return file}}
async function upload(f){if(!f||!assets)return'';if(f.type&&!f.type.startsWith('image/')){toast('That file is not a picture.');return''}const r=await assets.upload(await fit(f));if(!isId(r.id))throw 0;return r.id}
async function addCover(s,f){if(!f)return;toast('Uploading photo…');try{const id=await upload(f);if(!id)return;const old=s.cover;s.cover=id;const ok=await save(s);if(ok&&old)assets.delete(old).catch(()=>{});if(view==='show'&&cur===s)show('show',true,true);if(ok)toast('Cover saved')}catch{toast('That photo did not upload. Try a different one.')}}
let toastT;function toast(m,undo){const t=$('toast');t.innerHTML=`<span>${esc(m)}</span>${undo?'<button>Undo</button>':''}`;t.classList.add('on');clearTimeout(toastT);const off=()=>t.classList.remove('on');toastT=setTimeout(off,4500);if(undo)t.querySelector('button').onclick=()=>{undo();off()}}

/* ---------- all stats ---------- */
function stats(){
  const total=S.reduce((n,s)=>n+s.count,0),rated=S.filter(s=>s.rating),num=(a,b)=>b.v-a.v||a.t.localeCompare(b.t,undefined,{numeric:true}),sets=[];
  const titles=[...group(S,s=>base(s.title)).values()].map(l=>({t:bare(l[0].title),casts:l.length,views:l.reduce((n,s)=>n+s.count,0),list:l.sort(best)}));
  const theaters=[...group(S,s=>place(s.venue).toLowerCase()).values()].map(l=>{const r=l.filter(s=>s.rating);return{t:place(l[0].venue),list:l.sort(best),views:l.reduce((n,s)=>n+s.count,0),n:r.length,avg:r.length?r.reduce((a,s)=>a+s.rating,0)/r.length:0}});
  const bars=(rows,max)=>{const m=max||Math.max(1,...rows.map(r=>r.v));return rows.map(r=>{sets.push(r);const p=r.pic;return`<button class="br${p?'':' no'}" data-set="${sets.length-1}"${p?` data-id="${esc(p.id)}" style="--k:${colorOf(p)}"`:' style="--k:#fff"'}>${p?thumb(p):''}<span><span class="nm">${esc(r.t)}${r.s?` <small>${esc(r.s)}</small>`:''}</span><span class="tr"><span class="fl" style="width:${(r.v/m*100).toFixed(1)}%"></span></span></span><span class="v">${esc(r.d??r.v)}</span></button>`}).join('')};
  const quiet=t=>`<p class="quiet">${t}</p>`,sec=(h,p,b)=>`<section class="sec"><h2>${h}</h2><p>${p}</p>${b}</section>`;
  const rep=S.filter(s=>s.count>1).map(s=>({t:s.title,s:s.venue,v:s.count,pic:s,list:[s]})).sort(num);
  const casts=titles.filter(o=>o.casts>1).map(o=>({t:o.t,v:o.casts,pic:o.list[0],list:o.list})).sort(num);
  const by=titles.filter(o=>o.views>1).map(o=>({t:o.t,v:o.views,pic:o.list[0],list:o.list})).sort(num);
  const yr=[...group(S.filter(s=>s.date),year)].map(([t,l])=>({t,v:l.length,list:l.sort(best)})).sort((a,b)=>b.t.localeCompare(a.t)),undated=S.length-S.filter(s=>s.date).length;
  const marks=[5,4.5,4,3.5,3,2.5,2,1].map(r=>{const l=rated.filter(s=>s.rating===r);return{t:word(r),s:stars(r),v:l.length,list:l}}).filter(r=>r.v);
  const avgs=theaters.filter(o=>o.n).map(o=>({t:o.t,s:o.n+' rated',v:o.avg,d:o.avg.toFixed(1),n:o.n,list:o.list})).sort((a,b)=>b.v-a.v||b.n-a.n||num(a,b)),main=avgs.filter(o=>o.n>=3),few=avgs.filter(o=>o.n<3);
  const places=theaters.map(o=>({t:o.t,v:o.views,list:o.list})).sort(num).slice(0,12);
  const big=[['sShows',S.length,'Productions (show + cast)'],['sViews',total,'Total viewings, repeats included'],['sTitles',titles.length,'Show titles (all casts combined)'],['sAvg',rated.length?(rated.reduce((n,s)=>n+s.rating,0)/rated.length).toFixed(1)+'<i>★</i>':'–','Average rating'],['sRated',rated.length,'Rated'],['sFav',S.filter(s=>s.fav).length,'Favorites']];
  $('page').innerHTML=`<div class="big">${big.map(([i,v,t])=>`<div><b id="${i}">${v}</b><span>${t}</span></div>`).join('')}</div>
  <p class="why">A production is one show with one cast or theater, so seeing the same musical at two theaters is 2 productions but 1 title. Frozen Jr counts as the title Frozen.</p><div class="cols">`+
  sec('Same show, same cast','Times seen with the same cast.',`<div id="aRepeat">${bars(rep)||quiet('No repeats yet.')}</div>${quiet(`${S.length-rep.length} of ${S.length} shows seen once.`)}`)+
  sec('Same show, different cast','How many different casts of each show. Frozen Jr counts as Frozen.',`<div id="aTitles">${bars(casts)||quiet('No show seen with more than one cast yet.')}</div>`)+
  sec('Total viewings by show','Every time each show was seen, whatever the cast.',`<div id="aByShow">${bars(by)||quiet('No show seen more than once yet.')}</div>${quiet(`${titles.length-by.length} of ${titles.length} shows seen once.`)}`)+
  sec('Shows by year',`Shows seen each year.${undated?` ${plural(undated,'show')} ${undated===1?'doesn’t':'don’t'} have a date yet.`:''}`,`<div id="aYears">${bars(yr)||quiet('No dates yet.')}</div>`)+
  sec(ro()?'Ratings':'Your ratings',`${rated.length} of ${S.length} shows rated.`,`<div id="aRates">${bars(marks)||quiet('Nothing rated yet.')}</div>`)+
  sec('Average rating by theater','Places with at least 3 rated shows, so one great night doesn’t top the list.',`<div id="aTheaterAvg">${bars(main,5)||quiet('No theater has 3 rated shows yet.')}</div>${few.length?`<details><summary>${plural(few.length,'place')} with fewer than 3 rated shows</summary><div id="aFew">${bars(few,5)}</div></details>`:''}`)+
  sec(ro()?'Most visited theaters':'Where you go most','Shows seen at each place, counting every viewing.',`<div id="aPlaces">${bars(places)}</div>`)+'</div>';
  $('page').onclick=e=>{const b=e.target.closest('[data-set]');if(!b)return;const r=sets[+b.dataset.set];r.list.length===1?open(r.list[0]):flip(r.list,r.t)}
}

/* ---------- Upcoming (owner only) ---------- */
const fmtDate=d=>{const[y,m,k]=d.split('-').map(Number);return new Date(y,m-1,k).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',year:y===new Date().getFullYear()?undefined:'numeric'})};
function upcoming(){
  if(!$('upForm')){$('page').onclick=null;$('page').innerHTML='<form id="upForm" class="upf"><input class="field" id="uTitle" required maxlength="200" autocomplete="off" placeholder="Show" aria-label="Show"><input class="field" id="uVenue" maxlength="200" autocomplete="off" placeholder="Theater" aria-label="Theater"><input class="field" id="uDate" type="date" aria-label="Date, optional"><button class="pillb white">Add</button></form><div class="ups" id="upList"></div>';
    $('upForm').onsubmit=async e=>{e.preventDefault();const t=$('uTitle').value.trim();if(!t||!upCol)return;try{await upCol.add({title:t,venue:$('uVenue').value.trim(),date:$('uDate').value||''});$('upForm')?.reset()}catch{toast('That show could not be added. Try again.')}};
    $('upList').onchange=async e=>{const i=e.target,u=ups.find(u=>u.id===i.dataset.cov);if(!u||!i.files[0])return;toast('Uploading photo…');try{const id=await upload(i.files[0]);if(!id)return;const old=u.cover;await upCol.doc(u.id).set({title:u.title,venue:u.venue,date:u.date,cover:id});if(old)assets.delete(old).catch(()=>{});toast('Program saved')}catch{toast('That photo did not upload. Try a different one.')}};
    $('upList').onclick=async e=>{const b=e.target.closest('button');if(!b)return;const u=ups.find(u=>u.id===b.dataset.id);if(!u)return;
      if(b.dataset.a==='rm'){if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Tap again to remove';return}upCol.doc(u.id).delete().catch(()=>toast('That could not be removed. Try again.'));return}
      b.disabled=true;const s=await create({title:u.title,venue:u.venue,cover:u.cover});if(!s){b.disabled=false;return}upCol.doc(u.id).delete().catch(()=>{});from='wall';keepY=0;pick(null,'',s);cur=s;nav('show-'+s.id)}}
  const L=[...ups].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||a.title.localeCompare(b.title)),t=today();
  $('upList').innerHTML=upLoad!=='ready'?`<p class="quiet">${upLoad==='error'?'This list could not be loaded. Reload the page to try again.':'Loading…'}</p>`:L.length?L.map(u=>{const past=u.date&&u.date<=t;return`<article class="uc">${thumb({title:u.title,venue:'',cover:u.cover})}<div><h2>${esc(u.title)}</h2><p>${esc(u.venue||'Theater not set')}, ${u.date?esc(fmtDate(u.date))+(past?'. Did you go?':''):'no date yet'}</p><div class="acts"><button class="pillb${past?' white':''}" data-a="seen" data-id="${esc(u.id)}">I saw it</button>${assets?`<label class="pillb filebtn"><span>${u.cover?'Change program':'Add program'}</span><input type="file" accept="image/*" data-cov="${esc(u.id)}" aria-label="Program photo for ${esc(u.title)}"></label>`:''}<button class="pillb" data-a="rm" data-id="${esc(u.id)}">Remove</button></div></div></article>`}).join(''):'<p class="quiet">Nothing here yet. Add a show you want to see.</p>'
}

/* ---------- search ---------- */
function clearFind(){query='';$('q').value='';$('find').classList.remove('on');$('findBtn').setAttribute('aria-expanded','false');$('q').tabIndex=-1}
function openFind(){$('find').classList.add('on');$('findBtn').setAttribute('aria-expanded','true');$('q').tabIndex=0;$('q').focus();if(view!=='wall')nav('wall')}
$('findBtn').onclick=()=>{if($('find').classList.contains('on')){clearFind();route()}else openFind()};
$('q').oninput=e=>{query=e.target.value.trim();if(view==='wall')show('wall',true);else nav('wall')};
$('q').onkeydown=e=>{if(e.key==='Enter')$('q').blur()};
addEventListener('keydown',e=>{if($('box').open||$('full').open)return;const typing=e.target.closest?.('input:not([type=range]),textarea,select');
  if(e.key==='Escape'){if($('find').classList.contains('on')){clearFind();route()}else if(view==='show')nav(from);return}
  if(typing||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==='/'){e.preventDefault();openFind()}
  const d={ArrowRight:1,ArrowLeft:-1}[e.key];if(!d||e.target.id==='scrub')return;
  if(view==='stage'){e.preventDefault();goTo(idx+d)}else if(view==='show'){const s=set[set.indexOf(cur)+d];if(s)open(s)}});

/* ---------- log a show: the ticket ---------- */
async function create(d){const ref=col.doc(),s={id:ref.id,...clean({n:nextN(),count:1,...d})};S.push(s);make(s);if(await save(s))return s;S=S.filter(x=>x!==s);drop(s.id);return null}
function drop(id){el.get(id)?.remove();el.delete(id);pos.delete(id)}
$('add').onclick=()=>{
  if(ro()||!col)return;
  const tops=S.length?groupsFor('theaters',S).slice(0,6).map(g=>g.k):[],now=new Date,D={rating:0,file:null,busy:false},box=$('box');
  box.innerHTML=`<form class="tk" id="tk"><div class="main"><input class="ti" id="nT" required maxlength="200" autocomplete="off" aria-label="Show" placeholder="What did you see?"><div class="chips" id="hint"></div>
  <label for="nV">Theater</label><input id="nV" maxlength="200" autocomplete="off" placeholder="Add “Cast 2” for a second cast"><div class="chips" id="tops">${tops.map(t=>`<button type="button" aria-pressed="false">${esc(t)}</button>`).join('')}</div>
  <span class="lb">When</span><div class="two"><select id="nS" aria-label="Season"><option value="">Season</option>${seasons(monthSeason(now.getMonth()+1))}</select><select id="nY" aria-label="Year"><option value="">Year</option>${years(String(now.getFullYear()))}</select></div></div>
  <div class="stub"><label class="pic"><span>Add the program</span><input type="file" id="nP" accept="image/*" aria-label="Photo of the program"></label>${starBox(0)}<button class="go" id="go">Tear and add</button><button type="button" class="x" id="nX">Cancel</button></div></form>`;
  const sync=()=>{for(const b of $('tops').children)b.setAttribute('aria-pressed',b.textContent===$('nV').value);hint()};
  const twin=()=>S.find(s=>s.title.toLowerCase()===$('nT').value.trim().toLowerCase()&&s.venue.toLowerCase()===$('nV').value.trim().toLowerCase());
  const hint=()=>{const q=$('nT').value.trim().toLowerCase(),w=twin();$('hint').innerHTML=w?`<button type="button" data-again="${esc(w.id)}">Same cast again? Make it ${w.count+1} times</button>`:q.length<2?'':[...new Set(S.map(s=>s.title))].filter(t=>t.toLowerCase().includes(q)&&t.toLowerCase()!==q).slice(0,3).map(t=>`<button type="button">${esc(t)}</button>`).join('')};
  $('tops').onclick=e=>{const b=e.target.closest('button');if(b){$('nV').value=b.textContent;sync()}};$('nV').oninput=sync;$('nT').oninput=hint;
  $('hint').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.again){const s=S.find(s=>s.id===b.dataset.again);s.count++;save(s);box.close();open(s);toast(`${s.title}: seen ${s.count} times`,()=>{s.count--;save(s);route()});return}$('nT').value=b.textContent;hint()};
  $('nP').onchange=e=>{const f=e.target.files[0];if(!f)return;if(f.type&&!f.type.startsWith('image/')){toast('That file is not a picture.');return}D.file=f;const i=new Image;i.src=URL.createObjectURL(f);i.alt='';e.target.parentNode.querySelector('img')?.remove();e.target.before(i)};
  wireStars(box.querySelector('.stars'),()=>D.rating,r=>D.rating=r);$('nX').onclick=()=>box.close();
  $('tk').onsubmit=async e=>{e.preventDefault();const title=$('nT').value.trim();if(!title||D.busy)return;D.busy=true;$('go').textContent='Adding…';
    let cover='';if(D.file)try{cover=await upload(D.file)}catch{D.file=null;D.busy=false;$('go').textContent='Add without the photo';box.querySelector('.pic img')?.remove();box.querySelector('.pic span').textContent='That photo didn’t upload';return}
    const y=$('nY').value,s=await create({title,venue:$('nV').value.trim(),rating:D.rating,date:y,season:y?$('nS').value:'',cover});
    if(!s){D.busy=false;$('go').textContent='Try again';return}
    $('tk').classList.add('torn');setTimeout(()=>{box.close();clearFind();pos.set(s.id,{x:vw/2,y:-300,w:stW||200,a:-14,z:60});pick(null,'',s);cur=s;nav('stage');toast(s.title+' is in your diary')},calm?0:480)};
  box.showModal();$('nT').focus()};

/* ---------- live data ---------- */
let resizeT;addEventListener('resize',()=>{if(load!=='ready'||root.clientWidth===vw&&Math.abs(innerHeight-vh)<120)return;clearTimeout(resizeT);resizeT=setTimeout(()=>{if(root.clientWidth===vw&&(document.activeElement?.matches('input,textarea,select')||$('box').open))return;show(view,true,true)},120)});
document.fonts?.ready.then(()=>{if(view&&view!=='show'&&view!=='upcoming')show(view,true,true)});
const curtain=()=>{const c=$('curtain');if(!c||c.classList.contains('open'))return;$('wait').remove();c.classList.add('open');setTimeout(()=>c.remove(),calm?0:1250)};
const wait=(t,retry)=>{if($('wait'))$('wait').innerHTML=esc(t)+(retry?'<button id="retry">Try again</button>':'');else if(retry)toast(t);if($('retry'))$('retry').onclick=subscribe};
let lastSig='',unsub=null;
function arrive(docs){
  const old=new Map(S.map(s=>[s.id,s])),ids=new Set,typing=view==='show'&&$('eReview')&&document.activeElement===$('eReview');
  S=docs.map(d=>{ids.add(d.id);return Object.assign(old.get(d.id)||{id:d.id},clean(d.data()||{}))});
  for(const id of [...el.keys()])if(!ids.has(id))drop(id);
  S.forEach(make);const sig=JSON.stringify(S.map(s=>[s.id,...Object.values(record(s))])),first=load!=='ready';load='ready';
  set=set.filter(s=>S.includes(s));
  if(first){const five=S.filter(s=>s.rating===5&&s.cover),pool=five.length?five:S;pick(null,'',pool[Math.random()*pool.length|0]);cur=set[idx];route();curtain()}
  else if(sig!==lastSig&&!$('box').open){
    if(view==='show'){if(!S.includes(cur)){pick(null,'');nav(from==='show'?'wall':from)}else if(!typing&&!$('info').contains(document.activeElement))show('show',true,true)}
    else if(view==='stage'){if(setAll)pick(null,'',cur&&S.includes(cur)?cur:set[0]);else idx=Math.max(0,set.indexOf(cur));if(!set.length)pick(null,'');show('stage',true)}
    else if(view!=='upcoming')show(view,true,true)}
  lastSig=sig
}
function subscribe(){
  try{unsub?.()}catch{}if(load!=='ready')wait('');
  const slow=setTimeout(()=>{if(load!=='ready')wait('Still loading the shows. Check your connection.')},8000);
  unsub=col.onSnapshot(q=>{if(q.empty&&q.metadata.fromCache)return;clearTimeout(slow);arrive(q.docs)},()=>{clearTimeout(slow);wait('The shows could not be loaded.',true)})
}
(async()=>{
  COLORS=await fetch('./posters/colors.json').then(r=>r.json()).catch(()=>({}));
  const db=await claude.use('db').catch(()=>null);if(!db){wait('The shows could not be loaded. Reload the page to try again.');return}
  assets=await claude.use('assets').catch(()=>null);col=db.collection('shows');upCol=db.collection('upcoming');
  if(!ro())upCol.onSnapshot(q=>{upLoad='ready';ups=q.docs.map(d=>{const x=d.data()||{};return{id:d.id,title:String(x.title||'Untitled'),venue:String(x.venue||''),date:/^\d{4}-\d{2}-\d{2}$/.test(x.date||'')?x.date:'',cover:isId(x.cover)?x.cover:''}});if(view==='upcoming')upcoming()},()=>{upLoad='error';if(view==='upcoming')upcoming()});
  subscribe()
})();
}
