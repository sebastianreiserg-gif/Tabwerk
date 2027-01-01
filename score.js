/* ---------- MIDI in and out ---------- */
function readMidi(b,name){
  if(ascii(b,0,4)!=='MThd')throw Error('Not a MIDI file.');
  const be=(o,n)=>{let v=0;for(let i=0;i<n;i++)v=v*256+b[o+i];return v},div=be(12,2);if(div&0x8000)throw Error('This MIDI file uses film time codes, which are not supported.');
  let o=8+be(4,4);const chans=new Map(),tempos=[];let end=0,ts=null,mk={},title='';
  for(let k=be(10,2);k>0&&o+8<=b.length;k--){const z=o+8+be(o+4,4),tk=ascii(b,o,4);o+=8;if(tk!=='MTrk'){o=z;k++;continue}
    let t=0,rs=0,nm='';const open={};const vl=()=>{let v=0,c;do{c=b[o++];v=v*128+(c&127)}while(c&128&&o<z);return v};
    while(o<z){t+=vl();let s=b[o];if(s&128){o++;if(s<0xF0)rs=s}else s=rs;
      if(s===0xFF){const ty=b[o++],n=vl(),tx=()=>ascii(b,o,n);if(ty===0x51)tempos.push({t,bpm:6e7/be(o,3)});else if(ty===0x58&&!ts)ts=[b[o],2**b[o+1]];else if(ty===3){nm=tx();if(!title)title=nm}else if(ty===6){const x=tx();if(x==='['||/loopstart/i.test(x))mk.s=t;if(x===']'||/loopend/i.test(x))mk.e=t}else if(ty===0x2F){}o+=n}
      else if(s===0xF0||s===0xF7){o+=vl()}
      else{const h=s>>4,c=s&15,a=b[o++],v=h===12||h===13?0:b[o++],key=k+':'+c;
        const T=()=>{if(!chans.has(key))chans.set(key,{c,nm,prog:0,notes:[]});return chans.get(key)};
        if(h===9&&v){const n={t,d:1,p:a,v};if(c===9)n.drum=a;T().notes.push(n);(open[c+':'+a]=open[c+':'+a]||[]).push(n)}
        else if(h===8||h===9){const q=open[c+':'+a];if(q&&q.length){const n=q.shift();n.d=Math.max(1,t-n.t)}}
        else if(h===12)T().prog=a}
      end=Math.max(end,t)}
    o=z}
  const tracks=[...chans.values()].filter(c=>c.notes.length).map((c,i)=>({name:c.nm||(c.c===9?'Drums':'Track '+(i+1)),ch:'midi',drum:c.c===9,prog:c.prog,notes:c.notes.sort((x,y)=>x.t-y.t||x.p-y.p)}));
  if(!tracks.length)throw Error('This MIDI file has no notes.');
  const tm=mergeTempos(tempos);if(!tm.length||tm[0].t>0)tm.unshift({t:0,bpm:120});
  const length=Math.max(...tracks.flatMap(t=>t.notes.map(n=>n.t+n.d)));
  const s={id:'file',name:title||name||'MIDI file',tpq:div,tempos:tm,loop:mk.e>mk.s?{start:mk.s,end:mk.e}:null,length,ts,tracks,warn:[],kind:'file',named:true};
  s.secs=songSeconds(s);s.count=tracks.reduce((a,t)=>a+t.notes.length,0);return s}
function writeMidi(s,only){
  const out=[],vl=v=>{const r=[v&127];while(v>>=7)r.unshift(v&127|128);return r},be=(v,n)=>Array.from({length:n},(_,i)=>v>>>8*(n-1-i)&255),str=x=>[...new TextEncoder().encode(x)];
  const trk=ev=>{ev.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const d=[];let l=0;for(const[t,,m]of ev){d.push(...vl(t-l),...m);l=t}d.push(0,255,47,0);const h=[77,84,114,107,...be(d.length,4)];return h.concat(d)};
  const meta=(ty,d)=>[255,ty,...vl(d.length),...d],R=Math.round,ts=s.ts||[4,4];
  const ev=[[0,0,meta(3,str(s.name))],[0,0,meta(0x58,[ts[0],Math.log2(ts[1]),24,8])]];
  for(const t of s.tempos)ev.push([R(t.t),0,meta(0x51,be(R(6e7/t.bpm),3))]);
  if(s.loop)ev.push([R(s.loop.start),0,meta(6,str('loopStart'))],[R(s.loop.end),0,meta(6,str('loopEnd'))]);
  out.push(trk(ev));let c=0;
  for(const t of s.tracks){if(only&&!only.includes(t))continue;const ch=t.drum?9:c%15<9?c%15:c%15+1;if(!t.drum)c++;
    const e=[[0,0,meta(3,str(t.name))]];if(!t.drum)e.push([0,1,[0xC0|ch,t.prog??({p1:80,p2:80,wave:38}[t.ch]??0)]]);
    for(const n of t.notes){const p=Math.max(0,Math.min(127,t.drum?n.drum:n.p)),on=R(n.t),of=Math.max(on+1,R(n.t+n.d)),v=Math.max(1,Math.min(127,R(n.v)));e.push([on,3,[0x90|ch,p,v]],[of,2,[0x80|ch,p,64]]);
      if(!t.drum&&(n.bends||n.b0)){const w=x=>{const q=Math.max(0,Math.min(16383,8192+R(x*4096)));return[0xE0|ch,q&127,q>>7]};if(n.b0)e.push([on,2.5,w(n.b0)]);for(const b of n.bends||[])if(b.dt<n.d)e.push([on+R(b.dt),4,w(b.s)]);e.push([of,2.2,w(0)])}}
    out.push(trk(e))}
  return new Uint8Array([77,84,104,100,0,0,0,6,0,1,...be(out.length,2),...be(s.tpq,2),...out.flat()])}

/* ---------- musical analysis ---------- */
const KEYS=[['C',0],['G',1],['D',2],['A',3],['E',4],['B',5],['Gb',-6],['Db',-5],['Ab',-4],['Eb',-3],['Bb',-2],['F',-1]];
const MAJ=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],MIN=[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
function detectKey(notes){const h=new Array(12).fill(0);for(const n of notes)if(!n.drum)h[(n.p%12+12)%12]+=n.d;const m=h.reduce((a,b)=>a+b)/12;let best={r:-9,f:0,minor:false};
  const cor=(P,k)=>{const pm=P.reduce((a,b)=>a+b)/12;let x=0,y=0,z=0;for(let i=0;i<12;i++){const a=h[(i+k)%12]-m,b=P[i]-pm;x+=a*b;y+=a*a;z+=b*b}return x/Math.sqrt(y*z||1)};
  for(let k=0;k<12;k++){const a=cor(MAJ,k),b=cor(MIN,k);if(a>best.r)best={r:a,f:fifths(k),minor:false,tonic:k};if(b>best.r)best={r:b,f:fifths((k+3)%12),minor:true,tonic:k}}return best}
const fifths=k=>{const f=k*7%12;return f>6?f-12:f};
const keyName=f=>KEYS.find(k=>k[1]===f)?.[0]||(f===6?'F#':'C');
function spell(p,f){ // -> {step,alter,oct}
  const pc=(p%12+12)%12,S=f>=0?['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']:['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];let n=S[pc];
  if(f>=6&&pc===5)n='E#';if(f<=-6&&pc===11)n='Cb';
  if(f===0&&pc===10)n='Bb';if(f===0&&pc===3)n='Eb';if(f===-1&&pc===1)n='C#';if(f===-1&&pc===6)n='F#';if(f===-2&&pc===6)n='F#';if(f===1&&pc===10)n='Bb';
  let o=Math.floor(p/12)-1;if(n==='Cb')o++;return{step:n[0],alter:n[1]==='#'?1:n[1]==='b'?-1:0,oct:o}}
function detectMeter(s){if(s.ts)return s.ts;const q=s.tpq,W=new Map();
  for(const t of s.tracks)for(const n of t.notes){const k=Math.round(n.t/q*4);(W.get(k)||W.set(k,new Set).get(k)).add(t.ch+(n.drum||n.p))}
  const sim=b=>{let a=0,n=0;for(const[k,v]of W){const o=W.get(k+b*4);if(!o)continue;for(const x of v){n++;if(o.has(x))a++}}return n>20?a/n:0};
  const dur=s.loop?(s.loop.end-s.loop.start)/q:0,a4=(sim(4)+sim(8)+sim(16))/3+(dur&&dur%4===0?.06:0),a3=(sim(3)+sim(6)+sim(12))/3+(dur&&dur%3===0?.06:0);
  // 12 beats fits both; require 3 to win clearly
  return a3>a4*1.18+.03?[3,4]:[4,4]}

/* ---------- quantize: 24 units per quarter ---------- */
const UQ=24;
function quantizer(s,noteScale,groups){ // choose straight or triplet per beat from all onsets
  const k=UQ/s.tpq*noteScale,beats=new Map();
  for(const g of groups)for(const n of g){const u=n.t*k,b=Math.floor((u+1)/UQ);(beats.get(b)||beats.set(b,[]).get(b)).push(u-b*UQ)}
  const G=new Map();
  for(const[b,on]of beats){let best=6,bc=1e9;for(const[g,pen]of[[6,0],[8,.9],[3,2.2],[4,3.2]]){let e=pen;const used=new Set();for(const x of on){const q=Math.round(x/g)*g;e+=Math.abs(x-q)*(1.4/Math.sqrt(on.length))+0;used.add(q)}
      const dist=new Set(on.map(x=>Math.round(x*2)/2)).size;e+=Math.max(0,dist-used.size)*1.1;if(e<bc-1e-6){bc=e;best=g}}G.set(b,best)}
  return{k,at:t=>{const u=t*k,b=Math.floor((u+1)/UQ),g=G.get(b)||6;return b*UQ+Math.round((u-b*UQ)/g)*g},grid:b=>G.get(b)||0,end:(u,min)=>{const b=Math.floor(u/UQ),g=G.get(b)||6;let e=b*UQ+Math.round((u-b*UQ)/g)*g;if(e<=min){const c=Math.floor(min/UQ),h=G.get(c)||6;e=c*UQ+(Math.floor((min-c*UQ)/h)+1)*h}return e}}}

/* ---------- arrangement for one player ---------- */
const TUNINGS={standard:{n:'Standard (E A D G B E)',t:[64,59,55,50,45,40]},eb:{n:'Half step down',t:[63,58,54,49,44,39]},dropd:{n:'Drop D',t:[64,59,55,50,45,38]},d:{n:'Whole step down',t:[62,57,53,48,43,38]},dadgad:{n:'DADGAD',t:[62,57,55,50,45,38]},openg:{n:'Open G',t:[62,59,55,50,43,38]},seven:{n:'7 string',t:[64,59,55,50,45,40,35]},bass:{n:'Bass (4 string)',t:[43,38,33,28]},bass5:{n:'Bass (5 string)',t:[43,38,33,28,23]}};
const med=a=>{const s=a.slice().sort((x,y)=>x-y);return s[s.length>>1]??0};
function rankTracks(s){ // guess the roles
  const m=s.tracks.filter(t=>!t.drum&&t.notes.length).map(t=>{const p=med(t.notes.map(n=>n.p)),set=new Set(t.notes.map(n=>n.p)).size,cov=new Set(t.notes.map(n=>Math.floor(n.t/s.tpq))).size/(s.length/s.tpq||1);const on=new Map();for(const n of t.notes)on.set(n.t,(on.get(n.t)||0)+1);const mono=on.size/t.notes.length;
    return{t,p,lead:p/12*.9+Math.min(set,14)*.09+Math.min(1,cov)*2+mono*1.5+(t.ch==='p1'?.3:0)+t.notes.reduce((a,n)=>a+n.v,0)/t.notes.length/60}});
  const bass=m.slice().sort((a,b)=>a.p-b.p)[0],lead=m.filter(x=>x!==bass||m.length===1).sort((a,b)=>b.lead-a.lead)[0];
  return{lead:lead?.t,bass:m.length>1&&bass.p<62?bass.t:null,rest:m.map(x=>x.t).filter(t=>t!==lead?.t&&t!==bass?.t)}}
function octaveShift(notes,tun,maxFret,capo=0,center){const lo=Math.min(...tun)+capo,hi=Math.max(...tun)+maxFret;let best=0,bc=1e9;const mid=center??(lo+hi)/2-3;
  const avg=notes.reduce((a,n)=>a+n.p,0)/(notes.length||1);for(let k=-4;k<=4;k++){const sh=k*12;let out=0;for(const n of notes)if(n.p+sh<lo||n.p+sh>hi)out++;const c=out/notes.length*60+Math.abs(avg+sh-mid)*.35+Math.abs(k)*1.2;if(c<bc){bc=c;best=sh}}return best}

/* fingering: Viterbi over the playable shapes of every onset */
function shapes(ps,tun,maxFret,capo,held){ // ps: pitches; returns [{f:[[string,fret]..],lo,hi,cost}]
  const opts=ps.map(p=>tun.map((o,s)=>[s,p-o-capo]).filter(x=>x[1]>=0&&x[1]<=maxFret-capo)),out=[];
  const rec=(i,used,cur,lo,hi)=>{if(out.length>400)return;if(i===ps.length){let c=0;const span=hi?hi-lo:0;
      for(const[,f]of cur)c+=f===0?-.6:.19*f+(f>12?1.2*(f-12):0);c=c/ps.length+(ps.length>1?.35*span+(span>4?8*(span-4):0):0);
      const ss=cur.map(x=>x[0]).sort((a,b)=>a-b);for(let k=1;k<ss.length;k++)c+=.35*(ss[k]-ss[k-1]-1);
      if(cur.filter(x=>x[1]>0).length>4&&new Set(cur.filter(x=>x[1]===lo).map(x=>x[1])).size&&cur.filter(x=>x[1]===lo).length<2)c+=30;
      out.push({f:cur.slice(),pos:hi?lo:0,open:!hi,cost:c});return}
    for(const[s,f]of opts[i]){if(used>>s&1)continue;const l=f?Math.min(lo||99,f):lo,h=f?Math.max(hi,f):hi;if(h&&h-l>(l>9?6:5))continue;cur.push([s,f]);rec(i+1,used|1<<s,cur,l,h);cur.pop()}};
  rec(0,0,[],0,0);return out.sort((a,b)=>a.cost-b.cost).slice(0,28)}
function finger(events,o){ // events: [{u,notes:[{p,end,pri}],held:[]}]
  const{tun,maxFret,capo}=o;let prev=null,dropped=0,folded=0;const lo=Math.min(...tun)+capo,hi=Math.max(...tun)+maxFret,memo=new Map();
  const col=[];let holding=[];
  for(const e of events){
    for(const n of e.notes){while(n.p<lo){n.p+=12;n.fold=1}while(n.p>hi){n.p-=12;n.fold=1}if(n.fold)folded++}
    const seen=new Set();e.notes=e.notes.filter(n=>{if(seen.has(n.p)){n.drop=1;return false}seen.add(n.p);return true});
    holding=holding.filter(n=>n.end>e.u&&!seen.has(n.p));let S,hs=holding.slice();
    for(;;){const ps=[...e.notes.map(n=>n.p),...hs.map(n=>n.p)],k=ps.join();S=memo.get(k)||shapes(ps,tun,maxFret,capo);memo.set(k,S);if(S.length)break;
      if(hs.length){const h=hs.pop();h.end=Math.min(h.end,e.u);holding=holding.filter(x=>x!==h);h.cut=e.u;continue}
      if(e.notes.length<2){break}
      let i=0;for(let j=1;j<e.notes.length;j++)if(e.notes[j].pri<e.notes[i].pri)i=j;e.notes[i].drop=1;e.notes.splice(i,1);dropped++}
    e.hs=hs;if(!S.length){e.notes.forEach(n=>n.drop=1);dropped+=e.notes.length;e.notes=[];continue}
    const cur=S.map(x=>({x,c:1e9,b:null}));
    for(const q of cur){if(!prev){q.c=q.x.cost+q.x.pos*.05;continue}
      for(const r of prev.cur){const a=q.x,b=r.x,pa=a.open?null:a.pos,pb=r.pos;let t=0;
        if(pa!=null&&pb!=null){let d=0;const top=Math.max(...a.f.map(f=>f[1]));if(pa<pb)d=pb-pa;else if(top>pb+3)d=top-pb-3;t=1.15*d+(d>5?4*(d-5):0);const gap=e.u-prev.u;if(gap<12)t*=1.4}
        for(let i=0;i<hs.length;i++){const s=a.f[e.notes.length+i][0],w=prev.str.get(hs[i]);const ps=prev.idx(hs[i]);if(ps>=0&&b.f[ps]&&b.f[ps][0]!==s)t+=25}
        if(a.f.length===1&&b.f.length===1){const ds=Math.abs(a.f[0][0]-b.f[0][0]);t+=ds>1?.5*(ds-1):0}
        const c=r.c+t+a.cost;if(c<q.c){q.c=c;q.b=r}}}
    for(const q of cur)q.pos=q.x.open?(q.b?q.b.pos:null):q.b&&q.b.pos!=null&&q.x.pos>=q.b.pos&&Math.max(...q.x.f.map(f=>f[1]))<=q.b.pos+3?q.b.pos:q.x.pos;
    const all=[...e.notes,...hs];prev={cur,u:e.u,str:new Map(),idx:n=>all.indexOf(n)};col.push({cur,e});
    holding=[...hs,...e.notes]}
  if(col.length){let q=col[col.length-1].cur.reduce((a,b)=>b.c<a.c?b:a);for(let i=col.length-1;i>=0;i--){const{e}=col[i];e.notes.forEach((n,j)=>{n.s=q.x.f[j][0];n.f=q.x.f[j][1]});q=q.b}}
  return{dropped,folded}}

/* Optimized fingering. The first pass above settles which notes are playable; this one then weighs every
   shape together with where the hand sits (hp = the fret under the index finger) and how long there is to move. */
function handShapes(ps,tun,maxFret,capo,cache){const k=ps.join();let S=cache.get(k);if(S)return S;const opts=ps.map(p=>tun.map((o,s)=>[s,p-o-capo]).filter(x=>x[1]>=0&&x[1]<=maxFret-capo)),out=[];
  const rec=(i,used,cur,lo,hi)=>{if(out.length>900)return;if(i===ps.length){addHands(cur.slice(),out);return}
    for(const[s,f]of opts[i]){if(used>>s&1)continue;const l=f?Math.min(lo||99,f):lo,h=f?Math.max(hi,f):hi;if(h-l>5)continue;cur.push([s,f]);rec(i+1,used|1<<s,cur,l,h);cur.pop()}};
  rec(0,0,[],0,0);S=out.sort((a,b)=>a.cost-b.cost).slice(0,90);cache.set(k,S);return S}
function addHands(f,out){const fr=f.map((x,i)=>[x[1],x[0],i]).filter(x=>x[0]).sort((a,b)=>a[0]-b[0]||b[1]-a[1]);let c=0;for(const[,x]of f)c+=x===0?-.25:x>12?.3*(x-12):0;
  const ss=f.map(x=>x[0]).sort((a,b)=>a-b);for(let k=1;k<ss.length;k++)c+=.3*(ss[k]-ss[k-1]-1);
  if(!fr.length){out.push({f,hp:0,fg:f.map(()=>0),cost:c,span:0});return}
  const lo=fr[0][0],hi=fr[fr.length-1][0];
  for(let hp=Math.max(1,hi-4);hp<=lo;hp++){for(const barre of fr.filter(x=>x[0]===lo).length>1?[0,1]:[0]){const fg=f.map(()=>0);let last=0,ok=1,x=c+.03*hp;
      for(const[a,,i]of fr){const g=barre&&a===lo?1:Math.max(last+1,Math.min(4,a-hp+1));if(g>4||barre&&lo!==hp){ok=0;break}fg[i]=g;last=g;if(g===4)x+=.15;if(a-hp>3)x+=lo<5?3:1.6}
      if(barre)x+=.6;if(ok)out.push({f,hp,fg,cost:x+(fr.length>1?.25*(hi-lo):0),span:hi-lo})}}}
function handPath(evs,get,sec){ // cheapest walk through the shapes; returns {cost,moves,picks}
  let prev=null;const col=[];
  for(const e of evs){if(!e.notes.length)continue;const all=[...e.notes,...(e.hs||[])],S=get(e,all);if(!S.length)continue;const cur=S.map(x=>({x,c:1e9,b:null,hp:x.hp}));
    if(!prev)for(const q of cur)q.c=q.x.cost;
    else{const gap=Math.max(.03,(e.u-prev.u)*sec),speed=Math.min(3,Math.max(.4,.22/gap)),hold=(e.hs||[]).map((n,i)=>[prev.all.indexOf(n),e.notes.length+i]).filter(x=>x[0]>=0),one=all.length===1&&prev.all.length===1,leg=one&&(all[0].leg||all[0].after||prev.all[0].slide);
      for(const q of cur)for(const r of prev.cur){const a=q.x,b=r.x;let t=0,hp=a.hp||r.hp;if(a.hp&&r.hp&&a.hp!==r.hp)t+=(1+.45*Math.abs(a.hp-r.hp))*speed*(b.hp?1:.5);
        for(const[i,j]of hold)if(b.f[i][0]!==a.f[j][0])t+=30;else if(b.fg[i]!==a.fg[j])t+=4;
        if(one){const d=Math.abs(a.f[0][0]-b.f[0][0]);if(d>1)t+=.3*(d-1)*Math.min(1.5,speed);if(leg&&d)t+=2.5;if(d&&a.fg[0]&&a.fg[0]===b.fg[0]&&a.hp===r.hp)t+=.35*speed}
        const c=r.c+t+a.cost;if(c<q.c){q.c=c;q.b=r;q.hp=hp}}}
    prev={cur,u:e.u,all};col.push({cur,e})}
  if(!col.length)return{cost:0,moves:0,picks:[],high:0,span:0};
  let q=col[col.length-1].cur.reduce((a,b)=>b.c<a.c?b:a);const cost=q.c,picks=[];for(let i=col.length-1;i>=0;i--){picks.unshift({e:col[i].e,x:q.x});q=q.b}
  let moves=0,h=0,high=0,span=0;for(const{x}of picks){if(x.hp){if(h&&h!==x.hp)moves++;h=x.hp}for(const f of x.f)high=Math.max(high,f[1]);span=Math.max(span,x.span)}
  return{cost,moves,picks,high,span}}
function measureHands(evs,sec){return handPath(evs,(e,all)=>{return ownHands(all)},sec)}
function ownHands(all){const out=[],f=all.map(n=>[n.s,n.f]);addHands(f,out);if(!out.length){const fr=f.map(x=>x[1]).filter(Boolean);out.push({f,hp:Math.min(...fr),fg:f.map(()=>0),cost:8,span:Math.max(...fr)-Math.min(...fr)})}return out}
function optimizeHands(evs,o,sec){const cache=new Map(),was=measureHands(evs,sec);let r=handPath(evs,(e,all)=>[...ownHands(all),...handShapes(all.map(n=>n.p),o.tun,o.maxFret,o.capo,cache)],sec);if(r.cost>was.cost)r=was;
  for(const{e,x}of r.picks)e.notes.forEach((n,j)=>{n.s=x.f[j][0];n.f=x.f[j][1];n.fg=x.fg[j]});return r}

/* ---------- one guitar for several tracks ----------
   The melody is always kept. Bass and harmony are offered at each moment, and the cheapest path through all
   hand shapes decides which of them one hand can really hold. Harmony may change octave to fall under the hand.
   mel, bass: [{u,end,notes}]; harm: list of such lists; level 1 easy, 2 balanced, 3 full */
function arrangeSolo(mel,bass,harm,o,sec,level,barPos){
  const lo=Math.min(...o.tun)+o.capo,hi=Math.max(...o.tun)+o.maxFret,cap=level===1?2:level===2?3:4,fit=x=>{while(x<lo)x+=12;while(x>hi)x-=12;return x};
  const act=(L,u)=>{let i=0,j=L.length-1;if(j<0||L[0].u>u)return null;while(i<j){const m=i+j+1>>1;if(L[m].u<=u)i=m;else j=m-1}return L[i].end>u?L[i]:null};
  const M=mel.map(e=>({u:e.u,end:e.end,n:e.notes[0]})),T=new Map(),at=u=>T.get(u)||T.set(u,{u,mel:null,bass:null,pc:[],fill:false}).get(u);
  // while the melody rests for a beat or more, the next track takes over the tune
  const rest=u=>{const a=M.filter(m=>m.u<=u).pop(),b=M.find(m=>m.u>u);return(a?a.end:-1e9)<=u&&(b?b.u:1e9)-(a?a.end:-1e9)>=24};
  for(const m of M)at(m.u).mel=m;let fills=0;
  if(harm.length)for(const e of harm[0])if(rest(e.u)&&!T.has(e.u)){const nx=M.find(m=>m.u>e.u);at(e.u).mel={u:e.u,end:Math.min(e.end,nx?nx.u:1e9),n:e.notes[0],sub:1};fills++}
  const lead=[...T.values()].filter(t=>t.mel).map(t=>t.mel).sort((a,b)=>a.u-b.u),near=u=>{let d=1e9;for(const[k]of T)if(k!==u)d=Math.min(d,Math.abs(k-u));return d*sec};
  const bt=bass.length,strong=u=>barPos(u)%48===0,beat=u=>barPos(u)%24===0;let ht=0;for(const h of harm)for(const e of h)ht+=e.notes.length;
  for(const e of bass){const on=T.has(e.u);if(level===1?strong(e.u)||on&&beat(e.u):level===2?beat(e.u)||on||e.end-e.u>=24:true)if(on||near(e.u)>=.13)at(e.u).bass=e}
  if(level>1)for(const h of harm)for(const e of h){if(T.has(e.u))continue;const m=act(lead.map(x=>x),e.u);if(m&&m.end-e.u<6)continue;
      if(near(e.u)>=(level===2?.17:.12)&&(level===3||!m||m.end-m.u>=24))at(e.u).fill=true}
  const evs=[...T.values()].sort((a,b)=>a.u-b.u),cache=new Map();
  for(const e of evs){const held=!e.mel&&act(lead,e.u);e.held=held&&held.u<e.u?held:null;e.pcs=[];
    if(level>1&&(e.fill||beat(e.u)||level===3&&(e.mel||e.bass)))for(const h of harm){const a=act(h,e.u);if(a&&(a.u===e.u||beat(e.u)))for(const n of a.notes)if(!e.pcs.some(x=>x.pc===n.p%12)&&!(e.mel&&e.mel.n===n))e.pcs.push({pc:n.p%12,n,now:a.u===e.u,end:a.end})}}
  // shapes for one moment, each carrying the notes it plays
  const get=e=>{const top=e.mel?fit(e.mel.n.p):e.held?fit(e.held.n.p):null,bp=e.bass?fit(e.bass.notes[e.bass.notes.length-1].p):null,out=[],base=[];
    if(e.mel)base.push({p:top,k:'mel',n:e.mel.n,end:e.mel.end});else if(e.held)base.push({p:top,k:'held',n:e.held.n,end:e.held.end});
    const roof=top??hi,bs=[[base,0]];if(bp!=null&&!base.some(x=>x.p===bp)&&(top==null||bp<top))bs.unshift([[...base,{p:bp,k:'bass',n:e.bass.notes[e.bass.notes.length-1],end:e.bass.end}],0]);
    const miss=bp!=null?(strong(e.u)?4.5:beat(e.u)?3:1.8):0;
    for(const[b]of bs){const hasB=b.some(x=>x.k==='bass'),pen=(bp!=null&&!hasB?miss:0),floor=hasB?bp+3:lo,hs=[];
      for(const c of e.pcs){for(let q=c.pc;q<=roof-2;q+=12)if(q>=floor&&q>=45&&roof-q<=19&&!b.some(x=>x.p%12===c.pc&&x.k!=='held'))hs.push({p:q,k:'harm',n:c.n,end:c.end,w:(c.now?1.5:.9)*(beat(e.u)?1.25:1)*(e.fill?1.6:1)})}
      hs.sort((a,c)=>c.p-a.p);const sets=[[]];for(const x of hs.slice(0,6)){sets.push([x]);if(cap>2)for(const y of hs.slice(0,6))if(y.p<x.p&&y.p%12!==x.p%12)sets.push([x,y])}
      const want=e.pcs.length?Math.min(cap-1,e.pcs.length):0,most=e.pcs.reduce((a,c)=>Math.max(a,c.now?1.5:.9),0)*(beat(e.u)?1.25:1)*(e.fill?1.6:1);
      for(const h of sets){const l=[...b,...h];if(l.length>cap)continue;const gain=Math.max(0,want*most-h.reduce((a,x)=>a+x.w,0));
        if(!l.length){out.push({f:[],hp:0,fg:[],cost:pen+gain,span:0,l});continue}
        for(const x of handShapes(l.map(x=>x.p),o.tun,o.maxFret,o.capo,cache).slice(0,l.length===1?24:12))out.push({...x,l,cost:x.cost+pen+gain})}}
    const solo=out.filter(x=>x.l.length<=1).slice(0,24);out.sort((a,b)=>a.cost-b.cost);return[...new Set([...out.slice(0,70),...solo])]};
  let prev=null;const col=[];
  for(const e of evs){const S=get(e);if(!S.length)continue;const cur=S.map(x=>({x,c:1e9,b:null,hp:x.hp}));const gap=prev?Math.max(.03,(e.u-prev.u)*sec):1,speed=Math.min(3,Math.max(.4,.22/gap));
    for(const q of cur){const a=q.x,own=a.cost+(a.l.length>1?.35*(a.l.length-1)*Math.max(0,speed-1):0);if(!prev){q.c=own;continue}
      for(const r of prev.cur){const b=r.x;let t=0,hp=a.hp||r.hp;const moved=a.hp&&r.hp&&a.hp!==r.hp;if(moved)t+=(1+.45*Math.abs(a.hp-r.hp))*speed*(b.hp?1:.5);
        for(let i=0;i<b.l.length;i++){const y=b.l[i];if(y.end<=e.u)continue;const[st,fr]=b.f[i],j=a.l.findIndex(z=>z.k==='held'&&z.n===y.n);
          if(j>=0){if(a.f[j][0]!==st)t+=30;else if(a.fg[j]!==b.fg[i])t+=3;continue}
          // would this move or shape silence a note that should ring on?
          if(a.f.some(z=>z[0]===st)||fr&&(moved||a.fg.some((g,k)=>g&&g===b.fg[i]&&a.f[k][1]!==fr)))t+=(y.k==='bass'?.9:.3)*Math.min(1.5,(y.end-e.u)/24)}
        if(a.l.length===1&&b.l.length===1){const d=Math.abs(a.f[0][0]-b.f[0][0]);if(d>1)t+=.3*(d-1)*Math.min(1.5,speed);if(d&&(a.l[0].n.leg||a.l[0].n.after||b.l[0].n.slide))t+=2.5;if(d&&a.fg[0]&&a.fg[0]===b.fg[0]&&a.hp===r.hp)t+=.35*speed}
        const c=r.c+t+own;if(c<q.c){q.c=c;q.b=r;q.hp=hp}}}
    prev={cur,u:e.u};col.push({cur,e})}
  const V1=[],V2=[];let moves=0,h=0,high=0,span=0,most=0;const kept={mel:0,bass:0,harm:0,fills:0};if(!col.length)return{vs:[V1,V2],cost:0,moves,high,span,kept,total:{mel:0,bass:bt,harm:ht},most};
  let q=col[col.length-1].cur.reduce((a,b)=>b.c<a.c?b:a);const cost=q.c,path=[];for(let i=col.length-1;i>=0;i--){path.unshift({u:col[i].e.u,x:q.x});q=q.b}
  let ring=[];const stop=(r,u)=>{if(r.ev.end>u)r.cut=u};
  for(const{u,x}of path){const fresh=[];if(x.hp){if(h&&h!==x.hp){moves++;ring=ring.filter(r=>r.f&&r.k!=='held'&&!x.l.some(z=>z.k==='held'&&z.n===r.src)?(stop(r,u),false):true)}h=x.hp}span=Math.max(span,x.span);
    ring=ring.filter(r=>r.end>u);
    x.l.forEach((l,i)=>{const[st,f]=x.f[i];high=Math.max(high,f);if(l.k==='held')return;
      ring=ring.filter(r=>r.s===st||r.fg&&r.fg===x.fg[i]&&r.f!==f?(stop(r,u),false):true);
      const n={...l.n,p:l.p,s:st,f,fg:x.fg[i],src:l.n.src,slide:l.k==='mel'?l.n.slide:0,vib:l.k==='mel'?l.n.vib:0,slideFrom:l.k==='mel'?l.n.slideFrom:null};
      fresh.push({n,k:l.k,end:l.end});kept[l.k]++});
    const a=fresh.filter(z=>z.k==='mel'),b=fresh.filter(z=>z.k!=='mel');
    for(const[g,V]of[[a,V1],[b,V2]])if(g.length){const ev={u,end:Math.max(...g.map(z=>z.end)),notes:g.map(z=>z.n).sort((p,q)=>q.p-p.p)};V.push(ev);for(const z of g)ring.push({ev,s:z.n.s,f:z.n.f,fg:z.n.fg,end:ev.end,src:l0(x,z),k:z.k,get cut(){return 0},set cut(v){ev.cuts=(ev.cuts||[]);ev.cuts.push(v)}})}
    most=Math.max(most,x.l.length)}
  function l0(x,z){return x.l.find(l=>l.p===z.n.p)?.n}
  for(const V of[V1,V2])V.forEach((e,i)=>{const nx=V[i+1]?V[i+1].u:1e9;if(e.cuts)e.end=Math.min(e.end,...e.cuts);e.end=Math.min(nx,e.end);if(nx-e.end>0&&nx-e.end<=6&&!e.cuts)e.end=nx;if(e.end<=e.u)e.end=Math.min(nx,e.u+6);delete e.cuts;
    // a shortened accompaniment note gets a plain, readable length
    if(V===V2&&e.end<nx){const d=e.end-e.u,t=e.u%24%6||d%3?[96,72,48,24,16,8,4]:[96,72,48,36,24,18,12,6,3],g=t.find(x=>x<=d&&((e.u+x)%6===0||t[4]===16));if(g)e.end=e.u+g}});
  kept.fills=fills;return{vs:[V1,V2],cost,moves,high,span,kept,total:{mel:lead.length,bass:bt,harm:ht},most}}

/* ---------- build the written score ----------
   opts: {mode:'lead'|'solo'|'band'|'track', track, tuning, capo, maxFret, transpose, octave:'auto'|n, scale:.5|1|2, meter, tab, staff} */
function engrave(s,opts={}){
  const o={mode:'lead',tuning:'standard',capo:0,maxFret:15,transpose:0,octave:'auto',scale:1,...opts},info=[];
  let sc=o.scale;if(sc==='auto'){const b=s.tempos[0].bpm;sc=1;if(b>190)sc=.5;else if(b<58)sc=2}
  const role=rankTracks(s),parts=[];const pt=(name,vs,x)=>vs.some(v=>v&&v.notes.length)&&parts.push({name,voices:vs.filter(Boolean),...x});
  const gt=o.tuning,isBass=/bass/.test(gt);
  const solo=(name,ts)=>{const r=rankTracks({...s,tracks:ts}),l=r.lead||ts[0],rest=ts.filter(t=>t!==l&&t!==r.bass).sort((a,b)=>med(b.notes.map(n=>n.p))-med(a.notes.map(n=>n.p)));pt(name,[l,r.bass||{notes:[]},...rest],{tun:isBass?'standard':gt,arr:1})};
  if(o.mode==='whole'){const ch=o.parts||[],pick=s.tracks.map((t,i)=>({t,w:ch[i]||'score'})),tb=pick.filter(x=>x.w==='guitar'&&!x.t.drum);
    if(o.combine&&tb.length>1)solo('One guitar',tb.map(x=>x.t));
    for(const{t,w}of pick){if(w==='hide')continue;if(t.drum)pt(t.name,[t],{drum:true});
      else if(w==='bass')pt(t.name+(o.optimize?' (bass, optimized)':' (bass)'),[t],{tun:gt==='bass5'?'bass5':'bass'});else if(w==='guitar'&&!(o.combine&&tb.length>1))pt(t.name+(o.optimize?' (guitar, optimized)':' (guitar)'),[t],{tun:isBass?'standard':gt});else pt(t.name,[t],{plain:1})}
    if(!parts.length)pt(s.tracks[0].name,[s.tracks[0]],s.tracks[0].drum?{drum:true}:{plain:1})}
  else if(o.mode==='track'){const t=s.tracks[o.track]||s.tracks[0];pt(t.name,[t],{drum:t.drum,tun:gt})}
  else if(o.mode==='solo'){const ts=s.tracks.filter(t=>!t.drum);solo('Solo guitar',ts.length?ts:s.tracks)}
  else if(o.mode==='band'){pt('Lead guitar',[role.lead],{tun:isBass?'standard':gt});role.rest.forEach((t,i)=>pt(role.rest.length>1?'Guitar '+(i+2):'Second guitar',[t],{tun:isBass?'standard':gt}));if(role.bass)pt('Bass guitar',[role.bass],{tun:gt==='bass5'?'bass5':'bass'});const dr=s.tracks.filter(t=>t.drum);if(dr.length)pt('Drums',[{drum:true,notes:dr.flatMap(t=>t.notes)}],{drum:true})}
  else{const t=isBass&&role.bass?role.bass:role.lead||s.tracks[0];pt(t.drum?'Drums':isBass?'Bass guitar':'Lead guitar',[t],{drum:t.drum,tun:gt})}
  for(const p of parts)p.qz=quantizer(s,sc,p.voices.map(v=>v.notes));const qk=UQ/s.tpq*sc,[tn,td]=o.meter||detectMeter(s),BAR=UQ*4*tn/td;
  // bar lines: a loop start that is off the bar grid makes the opening bars a pickup
  const U=t=>Math.round(t*qk);let total=Math.max(U(s.length),1),ls=s.loop?Math.round(U(s.loop.start)/6)*6:null,le=s.loop?Math.round(U(s.loop.end)/6)*6:null;
  if(s.loop&&le-ls<BAR){ls=le=null}
  const first=Math.min(...parts.flatMap(p=>p.voices.flatMap(v=>v.notes.map(n=>p.qz.at(n.t))))),bars=[];let z=0;
  if(ls!=null&&ls%BAR){z=0;bars.push({u:0,len:ls%BAR});z=ls%BAR}
  if(ls!=null)total=le;
  while(z<total){let len=BAR;if(ls!=null&&z<le&&z+len>le)len=le-z;bars.push({u:z,len});z+=len}
  // skip empty bars before the music starts
  let cut=0;while(cut<bars.length-1&&bars[cut].u+bars[cut].len<=first&&(ls==null||bars[cut+1].u<=ls))cut++;
  if(cut)bars.splice(0,cut);
  const bi=u=>{let a=0,b=bars.length-1;while(a<b){const m=a+b+1>>1;if(bars[m].u<=u)a=m;else b=m-1}return a};
  if(ls!=null){const a=bars.find(b=>b.u===ls),e=bars.find(b=>b.u+b.len===le);if(a&&e){a.ro=1;e.rc=2}}
  for(const t of s.tempos){const u=U(t.t),b=bars[bi(u)];if(b.bpm==null||u<=b.u)b.bpm=t.bpm*sc}
  if(bars[0].bpm==null)bars[0].bpm=s.tempos[0].bpm*sc;
  let lt='';for(const b of bars){let n=b.len/UQ,d=4;while(n%1&&d<32){n*=2;d*=2}b.bad=n%1!==0;b.ts=[n,d];if(td===8&&d===4){b.ts=[n*2,8]}b.showTs=b.ts.join()!==lt;lt=b.ts.join()}
  const allN=parts.filter(p=>!p.drum).flatMap(p=>p.voices.flatMap(v=>v.notes)),key=detectKey(allN.length?allN:[{p:60,d:1}]);
  const kf=((x)=>{let f=key.f+7*o.transpose;f=((f%12)+18)%12-6;return f})();
  let dropped=0,folded=0,shiftInfo=[];
  for(const p of parts){const qz=p.qz;
    let vs=p.voices.map((v,vi)=>{const ns=v.notes.map(n=>{const a=qz.at(n.t),e=Math.max(a+1,qz.at(n.t+n.d));return{u:a,e,p:n.p+o.transpose,v:n.v,vib:n.vib,slideTo:n.slideTo!=null?n.slideTo+o.transpose:null,slideFrom:n.slideFrom!=null?n.slideFrom+o.transpose:null,leg:n.leg,drum:n.drum,src:n,bend:n.bends&&Math.max(...n.bends.map(b=>b.s))}}).filter(n=>n.u<total&&n.u>=bars[0].u);
      ns.sort((a,b)=>a.u-b.u||b.p-a.p);
      // expand slides from the driver into two notes
      const ex=[];for(const n of ns){if(n.slideTo!=null&&n.slideTo!==n.p&&n.e-n.u>=12&&Math.abs(n.slideTo-n.p)<13){const h=n.e-n.u>=24?(n.e-n.u)/2:6,m=qz.end(n.u+h,n.u);if(m>=n.e){ex.push(n);continue}ex.push({...n,e:m,slide:1,slideTo:null},{...n,u:m,p:n.slideTo,slideTo:null,after:1})}else ex.push(n)}
      // one voice: notes that start together are a chord; every note lasts until the next one at most
      const ev=[];for(const n of ex){const l=ev[ev.length-1];if(l&&l.u===n.u)l.notes.push(n);else ev.push({u:n.u,notes:[n]})}
      ev.forEach((e,i)=>{const nx=i+1<ev.length?ev[i+1].u:total;let end=Math.max(...e.notes.map(n=>n.e));const min=p.drum?6:3;end=Math.min(nx,Math.max(end,e.u+min));
        // a short silence before the next note reads better as a held note
        const gap=nx-end;if(gap>0&&(p.drum||gap<=6||gap<(end-e.u)*.51)){const b=Math.floor(e.u/UQ)*UQ+UQ;end=p.drum?Math.min(nx,Math.max(b,end)):nx}
        else if(gap>0){const g=qz.grid(Math.floor(end/UQ))%4===0?4:6;end=Math.min(nx,Math.max(e.u+Math.min(6,nx-e.u),Math.round(end/g)*g))}
        e.end=Math.min(nx,qz.end(end,e.u));const seen=new Set();e.notes=e.notes.filter(n=>{const k=p.drum?n.drum:n.p;if(seen.has(k))return false;seen.add(k);return true})});
      return ev});
    if(p.plain){p.shift=[0];const m=med(vs.flatMap(v=>v.flatMap(e=>e.notes.map(n=>n.p))));p.clef=m<57?'F':'G';p.ott=m>=86?1:m<34?-1:0;
      vs.forEach(v=>v.forEach((e,i)=>{const nx=v[i+1];if(nx&&e.notes.length===1&&nx.notes.length===1&&nx.u===e.end&&e.notes[0].slide)e.notes[0].tech='sl'}))}
    else if(p.arr){
      p.tuning=TUNINGS[p.tun].t;p.capo=o.capo;const sec=60/((s.tempos[0].bpm*sc)||120)/UQ,ns=v=>v.flatMap(e=>e.notes),fo={tun:p.tuning,maxFret:o.maxFret,capo:o.capo};
      const t0=o.octave!=='auto'?+o.octave*12:octaveShift(ns(vs[0]),p.tuning,o.maxFret,o.capo,70),b0=vs[1].length?(o.octave!=='auto'?+o.octave*12:octaveShift(ns(vs[1]),p.tuning,o.maxFret,o.capo,45)):0;
      const run=(a,b)=>{const mv=(v,x)=>v.map(e=>({u:e.u,end:e.end,notes:e.notes.map(n=>({...n,p:n.p+x,slideFrom:n.slideFrom!=null?n.slideFrom+x:null}))}));return arrangeSolo(mv(vs[0],a),mv(vs[1],b),vs.slice(2).map(v=>mv(v,0)),fo,sec,o.level||2,u=>u-bars[bi(u)].u)};
      let best=null;for(const x of o.octave==='auto'?[0,-12,12]:[0]){const ps=ns(vs[0]).map(n=>n.p+t0+x),lo=Math.min(...p.tuning)+o.capo,hi=Math.max(...p.tuning)+o.maxFret,bad=ps.filter(q=>q<lo||q>hi).length,r=run(t0+x,b0),sc2=(r.cost+10*bad)/Math.max(1,r.total.mel)+(x?.4:0)+Math.max(0,63-med(ps))*.15;if(!best||sc2<best.sc)best={r,sc:sc2,x,bad}}
      const r=best.r,k=r.kept,t=r.total,sh=t0+best.x;vs=r.vs;p.shift=[sh,b0];folded+=best.bad;const af={cost:r.cost,moves:r.moves,high:r.high,span:r.span};p.opt={before:af,after:af,score:best.sc};
      info.push('Arranged for one hand: all '+k.mel+' melody notes'+(t.bass?', '+k.bass+' of '+t.bass+' bass notes':'')+(t.harm?' and '+k.harm+' harmony notes picked from the other tracks':'')+'. Never more than '+r.most+(r.most===1?' note':' notes')+' at once, with '+r.moves+(r.moves===1?' hand move.':' hand moves.')+(k.fills?' Where the melody rests, the next track carries the tune.':''));
      if(sh)shiftInfo.push('melody '+(sh>0?'up ':'down ')+Math.abs(sh)/12+(Math.abs(sh)===12?' octave':' octaves'));if(b0)shiftInfo.push('bass '+(b0>0?'up ':'down ')+Math.abs(b0)/12+(Math.abs(b0)===12?' octave':' octaves'));
      vs[0].forEach((e,i)=>{const nx=vs[0][i+1];if(!nx||nx.u!==e.end)return;const a=e.notes[0],b=nx.notes[0];if(a.s!==b.s||a.f===b.f)return;if((a.slide||b.slideFrom!=null&&Math.sign(b.slideFrom-b.p)===Math.sign(a.p-b.p))&&a.f&&b.f)a.tech='sl';else if(b.leg&&Math.abs(a.f-b.f)<=4)a.tech='h'});
      if(!vs[1].length)vs=[vs[0]]}
    else if(!p.drum){
      p.tuning=TUNINGS[p.tun].t;const cap=/bass/.test(p.tun)?0:o.capo;p.capo=cap;const all=vs.flatMap(v=>v.flatMap(e=>e.notes));
      let sh;if(o.octave!=='auto')sh=[+o.octave*12,+o.octave*12];else if(p.solo&&vs.length>1){const top=octaveShift(vs[0].flatMap(e=>e.notes),p.tuning,o.maxFret,cap,68),bot=octaveShift(vs[1].flatMap(e=>e.notes),p.tuning,o.maxFret,cap,48);sh=[top,bot]}else{const x=octaveShift(all,p.tuning,o.maxFret,cap,/bass/.test(p.tun)?38:64);sh=[x,x]}
      vs.forEach((v,i)=>v.forEach(e=>e.notes.forEach(n=>{n.p+=sh[i];if(n.slideFrom!=null)n.slideFrom+=sh[i]})));p.shift=sh;
      shiftInfo.push(...sh.slice(0,vs.length).filter(x=>x).map(x=>p.name.replace(/,? optimized/,'')+(x>0?' up ':' down ')+Math.abs(x)/12+(Math.abs(x)===12?' octave':' octaves')));
      const src=vs.map(v=>v.map(e=>({notes:e.notes.slice(),end:e.end}))),fo={tun:p.tuning,maxFret:o.maxFret,capo:cap},sec=60/((s.tempos[0].bpm*sc)||120)/UQ;
      const pass=ex=>{const m=new Map();vs.forEach((v,vi)=>v.forEach((e,i)=>{e.notes=src[vi][i].notes.slice();e.end=src[vi][i].end;const x=m.get(e.u)||m.set(e.u,{u:e.u,notes:[]}).get(e.u);
          e.notes.forEach((n,j)=>{if(n.p0===undefined)n.p0=n.p;n.p=n.p0+ex;n.end=e.end;delete n.drop;delete n.cut;delete n.fold;delete n.fg;
            // keep the melody first, then the lowest note, then what lies between
            n.pri=vi===0?20-j:j===e.notes.length-1?9:5-j*.1;x.notes.push(n)})}));
        const evs=[...m.values()].sort((a,b)=>a.u-b.u),r=finger(evs,fo);return{evs,r}};
      let{evs,r}=pass(0);
      if(o.optimize){const before=measureHands(evs,sec),N=all.length||1,tries=[];
        for(const ex of o.octave==='auto'?[0,-12,12]:[0]){const t=pass(ex),q=optimizeHands(t.evs,fo,sec);tries.push({ex,score:(q.cost+40*t.r.dropped+12*t.r.folded)/N+(ex?.35:0)})}
        const best=tries.reduce((a,b)=>b.score<a.score?b:a);({evs,r}=pass(best.ex));const after=optimizeHands(evs,fo,sec);sh=sh.map(x=>x+best.ex);p.shift=sh;p.opt={before,after,score:best.score};
        if(best.ex)shiftInfo.push(p.name.replace(/,? optimized/,'')+(best.ex>0?' up ':' down ')+'1 more octave for easier fingering')}
      dropped+=r.dropped;folded+=r.folded;
      vs.forEach(v=>v.forEach(e=>{e.notes=e.notes.filter(n=>!n.drop)}));
      // held notes that had to be let go
      vs.forEach(v=>v.forEach(e=>{const c=Math.min(...e.notes.map(n=>n.cut||1e9));if(c<e.end&&c>e.u)e.end=c}));
      // techniques
      vs.forEach(v=>v.forEach((e,i)=>{const nx=v[i+1];if(!nx||e.notes.length!==1||nx.notes.length!==1||nx.u!==e.end)return;const a=e.notes[0],b=nx.notes[0];if(a.s!==b.s||a.f===b.f)return;
        if(a.slide||b.slideFrom!=null&&Math.sign(b.slideFrom-b.p)===Math.sign(a.p-b.p)){if(a.f&&b.f)a.tech='sl'}else if(b.leg&&Math.abs(a.f-b.f)<=4)a.tech='h'}));
    }else p.shift=[0];
    p.evs=vs;p.bars=bars.map((b,i)=>vs.map(v=>[]));
    vs.forEach((v,vi)=>fillBars(p,v,vi,bars,bi,qz));
  }
  const op=parts.filter(p=>p.opt),oq=op.filter(p=>!p.arr);if(oq.length){const t=(k,f)=>oq.reduce((a,p)=>f(a,p.opt[k]),0),mv=k=>t(k,(a,x)=>a+x.moves),hi=k=>t(k,(a,x)=>Math.max(a,x.high));const cb=t('before',(a,x)=>a+x.cost),ca=t('after',(a,x)=>a+x.cost),pc=Math.round((1-ca/cb)*100);info.push((pc>0?'Fingering optimized, about '+pc+'% easier by Tabwerk’s estimate (moves, stretches and speed together).':'The fingering was already as easy as Tabwerk can make it.')+' Hand moves: '+mv('before')+' before, '+mv('after')+' now. Highest fret: '+hi('before')+' before, '+hi('after')+' now.')}
  if(shiftInfo.length)info.push('Moved to fit the instrument: '+shiftInfo.join(', ')+'.');
  if(folded)info.push(folded+(folded===1?' note was':' notes were')+' outside the fretboard and moved by an octave.');
  if(dropped)info.push(dropped+(dropped===1?' note was':' notes were')+' left out because no hand shape reaches '+(dropped===1?'it':'them')+'.');
  return{title:s.name,sub:o.sub||'',bars,parts,key:kf,minor:key.minor,score:op.reduce((a,p)=>a+p.opt.score,0)/(op.length||1),fingers:!!o.fingers&&op.length>0,meter:[tn,td],scale:sc,info,k:qk,loop:ls!=null?[ls,le]:null}}

/* split a voice into writable note values with ties */
function fillBars(p,evs,vi,bars,bi,qz){
  const put=(b,u,d,ev,tie)=>{for(const x of pieces(u,d,bars[b],qz)){p.bars[b][vi].push({u:x.u,d:x.d,tu:x.tu,ev,tie:tie&&ev});tie=true}};
  let cur=bars[0].u;const span=(u,e,ev)=>{let tie=false;while(u<e){const b=bi(u),z=Math.min(e,bars[b].u+bars[b].len);put(b,u,z-u,ev,tie);tie=true;u=z}};
  for(const e of evs){if(!e.notes.length)continue;if(e.u>cur)span(cur,e.u,null);if(e.end>e.u){span(Math.max(cur,e.u),e.end,e);cur=Math.max(cur,e.end)}}
  const end=bars[bars.length-1];if(cur<end.u+end.len)span(cur,end.u+end.len,null)}
function pieces(u,d,bar,qz){const out=[];let g=0;
  while(d>0&&g++<200){const r=u-bar.u,in4=((r%UQ)+UQ)%UQ,left=UQ-in4,trip=in4%3!==0||Math.min(d,left)%3!==0;let v=0,tu=0;
    if(!in4&&d>=UQ){for(const c of[96,72,48,36,24]){if(c>d)continue;if(c===96&&r%96)continue;if(c===72&&r%96&&r%72)continue;if(c===48&&r%96===24&&bar.len%72)continue;if(c===36&&(d-36)%6)continue;if(c===36&&d-36>0&&d<48&&d!==36&&(d-36)%12)continue;v=c;break}}
    else if(trip&&(in4%4===0||d%4===0)){tu=1;for(const c of[16,8,4,2])if(c<=d&&c<=left){v=c;break}if(!v){v=Math.min(d,left);tu=0}}
    else if(in4===12&&d>=24&&r%96!==36&&r%96!==84){v=d>=36&&r%96===12&&false?36:24}
    else{const m=Math.min(d,left);for(const c of[18,12,9,6,4.5,3,1.5])if(c<=m&&(c!==18||in4===0||in4===6)&&(c!==9||in4%12===0)){v=c;break}if(!v)v=m}
    if(!v)v=Math.min(d,left);out.push({u,d:v,tu});u+=v;d-=v}
  return out}
const VAL=new Map([[96,[1,0]],[72,[2,1]],[48,[2,0]],[36,[4,1]],[24,[4,0]],[18,[8,1]],[12,[8,0]],[9,[16,1]],[6,[16,0]],[4.5,[32,1]],[3,[32,0]],[1.5,[64,0]]]),TV=new Map([[16,4],[8,8],[4,16],[2,32]]);
const beatVal=b=>b.tu?[TV.get(b.d)||32,0]:VAL.get(b.d)||[64,0];

/* ---------- alphaTex, for the on-screen score ---------- */
const PN=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],pname=p=>PN[p%12]+(Math.floor(p/12)-1);
const DRUM_IDS=new Set([35,36,37,38,39,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57]);
const DRUM_TEX=d=>'n'+(DRUM_IDS.has(d)?d:({40:38,41:43,59:51,60:48,61:45,62:48,63:48,64:45,65:50,66:47,69:42,70:42,75:37,76:37,77:37,80:53,81:53}[d]||(d<35?36:42)));
function toTex(E,view='both'){const q=x=>'"'+String(x).replace(/["\\]/g,"'")+'"',L=['\\title '+q(E.title)];if(E.sub)L.push('\\subtitle '+q(E.sub));
  E.parts.forEach(p=>{const bass=/bass/.test(p.tun||''),two=p.evs.length>1;
    L.push('\\track '+q(p.name)+' '+q(p.name.split(' ').map(w=>w[0]).join('')),p.drum||p.plain?'\\staff {score}':'\\staff {'+(view==='tab'?'tabs':view==='score'?'score':'score tabs')+'}');
    if(p.drum){L.push('\\instrument percussion');for(const d of new Set(p.evs.flatMap(v=>v.flatMap(e=>e.notes.map(n=>DRUM_TEX(n.drum))))))L.push('\\articulation ('+d+' '+d.slice(1)+')')}else if(p.plain)L.push('\\tuning none','\\instrument 0');else L.push('\\tuning ('+p.tuning.map(pname).join(' ')+')','\\instrument '+(bass?33:25));if(p.capo)L.push('\\capo '+p.capo);
    for(let v=0;v<p.evs.length;v++){if(two)L.push('\\voice');
      E.bars.forEach((b,i)=>{let h='';if(v===0){if(b.showTs)h+='\\ts ('+b.ts.join(' ')+') ';if(!i&&!p.drum)h+='\\clef '+(bass||p.clef==='F'?'F4':'G2')+' '+(p.ott?'\\ottava '+(p.ott>0?'8va':'8vb')+' ':'');if(!i&&!p.drum)h+='\\ks '+keyName(E.key).replace('F#','F#')+' ';if(b.bpm!=null)h+='\\tempo '+Math.round(b.bpm)+' ';if(b.ro)h+='\\ro ';if(b.rc)h+='\\rc '+b.rc+' '}
        const bt=p.bars[i][v].map(x=>{const[d,dot]=beatVal(x),pr=(dot?'d ':'')+(x.tu?'tu 3 ':'');let s;
          if(!x.ev)s='r';else{const ns=x.ev.notes.map(n=>{if(p.drum)return DRUM_TEX(n.drum);if(p.plain){const z=spell(n.p,E.key),e=[];if(x.tie)e.push('t');if(n.vib&&x.d>=24&&!x.tie)e.push('v');return z.step+(z.alter>0?'#':z.alter<0?'b':'')+z.oct+(e.length?'{'+e.join(' ')+'}':'')}const st=n.s+1,last=x===lastPiece(p,v,x),e=[];if(n.vib&&x.d>=24&&!x.tie)e.push('v');if(last&&n.tech==='sl')e.push('sl');if(last&&n.tech==='h')e.push('h');return(x.tie?'-':n.f)+'.'+st+(e.length?' {'+e.join(' ')+'}':'')});if(p.drum&&x.tie)s='r';else s=ns.length>1?'('+(p.drum?[...new Set(ns)]:ns).join(' ')+')':ns[0]}
          return s+'.'+d+(pr?' {'+pr.trim()+'}':'')});
        L.push(h+(bt.length?bt.join(' '):'r.1')+(i<E.bars.length-1?' |':''))})}});
  return L.join('\n')}
function lastPiece(p,v,x){if(!x.ev._l){for(const b of p.bars)for(const y of b[v])if(y.ev)y.ev._l=y}return x.ev._l}

/* ---------- MusicXML ---------- */
function toMusicXML(E){const X=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),DIV=48,TY={1:'whole',2:'half',4:'quarter',8:'eighth',16:'16th',32:'32nd',64:'64th'};
  const DR={35:['F',4],36:['F',4],37:['C',5,'x'],38:['C',5],40:['C',5],41:['A',4],43:['A',4],45:['D',5],47:['D',5],48:['E',5],50:['E',5],42:['G',5,'x'],44:['D',4,'x'],46:['G',5,'circle-x'],49:['A',5,'x'],51:['F',5,'x'],57:['A',5,'x'],81:['A',5,'x']};
  const o=['<?xml version="1.0" encoding="UTF-8"?>','<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">','<score-partwise version="4.0">','<work><work-title>'+X(E.title)+'</work-title></work>','<identification><encoding><software>Tabwerk</software></encoding></identification>','<part-list>'];
  E.parts.forEach((p,i)=>o.push(`<score-part id="P${i+1}"><part-name>${X(p.name)}</part-name><score-instrument id="P${i+1}-I1"><instrument-name>${X(p.name)}</instrument-name></score-instrument><midi-instrument id="P${i+1}-I1"><midi-channel>${p.drum?10:i%9+1}</midi-channel><midi-program>${p.drum?1:p.plain?1:/bass/.test(p.tun)?34:26}</midi-program></midi-instrument></score-part>`));
  o.push('</part-list>');
  E.parts.forEach((p,pi)=>{o.push(`<part id="P${pi+1}">`);const bass=/bass/.test(p.tun||'');
    E.bars.forEach((b,i)=>{o.push(`<measure number="${i+1}"${b.len<E.meter[0]*96/E.meter[1]?' implicit="yes"':''}>`);if(b.ro)o.push('<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>');
      if(!i||b.showTs){o.push('<attributes>');if(!i)o.push(`<divisions>${DIV}</divisions>`,`<key><fifths>${p.drum?0:E.key}</fifths>${E.minor&&!p.drum?'<mode>minor</mode>':''}</key>`);o.push(`<time><beats>${b.ts[0]}</beats><beat-type>${b.ts[1]}</beat-type></time>`);
        if(!i){if(!p.drum&&!p.plain)o.push('<staves>2</staves>');o.push(p.plain?`<clef><sign>${p.clef}</sign><line>${p.clef==='F'?4:2}</line>${p.ott?`<clef-octave-change>${p.ott}</clef-octave-change>`:''}</clef>`:p.drum?'<clef><sign>percussion</sign></clef>':`<clef number="1"><sign>${bass?'F':'G'}</sign><line>${bass?4:2}</line><clef-octave-change>-1</clef-octave-change></clef><clef number="2"><sign>TAB</sign><line>5</line></clef>`);
          if(!p.drum&&!p.plain)o.push(`<staff-details number="2"><staff-lines>${p.tuning.length}</staff-lines>`+p.tuning.slice().reverse().map((t,k)=>{const s=spell(t,-1);return`<staff-tuning line="${k+1}"><tuning-step>${s.step}</tuning-step>${s.alter?`<tuning-alter>${s.alter}</tuning-alter>`:''}<tuning-octave>${s.oct}</tuning-octave></staff-tuning>`}).join('')+(p.capo?`<capo>${p.capo}</capo>`:'')+'</staff-details>')}
        o.push('</attributes>')}
      if(b.bpm!=null&&!pi)o.push(`<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${Math.round(b.bpm)}</per-minute></metronome></direction-type><sound tempo="${b.bpm.toFixed(2)}"/></direction>`);
      let first=true;for(const st of p.drum||p.plain?[1]:[1,2])for(let v=0;v<p.evs.length;v++){if(!first)o.push(`<backup><duration>${Math.round(b.len*2)}</duration></backup>`);first=false;const vo=(st-1)*4+v+1;let grp=0;const B=p.bars[i][v];
        B.forEach((x,k)=>{const[d,dot]=beatVal(x),dur=Math.round(x.d*2),tail=`<voice>${vo}</voice><type>${TY[d]}</type>${dot?'<dot/>':''}`,tm=x.tu?'<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>':'';let tup='';
          if(x.tu){if(!grp)tup='<tuplet type="start" bracket="yes"/>';grp+=x.d;if(grp>=24||!B[k+1]||!B[k+1].tu){tup+='<tuplet type="stop"/>';grp=0}}
          const sf=p.drum||p.plain?'':`<staff>${st}</staff>`;
          if(!x.ev||(p.drum&&x.tie)){o.push(`<note><rest/><duration>${dur}</duration>${tail}${tm}${sf}${tup?`<notations>${tup}</notations>`:''}</note>`);return}
          const last=lastPiece(p,v,x)===x,prv=x.ev.prevTech;
          x.ev.notes.forEach((n,j)=>{let pit;if(p.drum){const r=DR[n.drum]||['G',5,'x'];pit=`<unpitched><display-step>${r[0]}</display-step><display-octave>${r[1]}</display-octave></unpitched>`}else{const s=spell(n.p,E.key);pit=`<pitch><step>${s.step}</step>${s.alter?`<alter>${s.alter}</alter>`:''}<octave>${s.oct}</octave></pitch>`}
            const ts=!last&&!p.drum,te=x.tie;let no=(te?'<tied type="stop"/>':'')+(ts?'<tied type="start"/>':'')+(j?'':tup);
            if(st===2){let t=`<string>${n.s+1}</string><fret>${n.f}</fret>`;if(n.tech==='h'&&last)t+='<hammer-on number="1" type="start">H</hammer-on>';if(n.hs&&!x.tie)t+='<hammer-on number="1" type="stop"/>';if(E.fingers&&n.fg&&!x.tie)t='<fingering>'+n.fg+'</fingering>'+t;no+=`<technical>${t}</technical>`}
            if(n.tech==='sl'&&last)no+='<slide type="start" number="1" line-type="solid"/>';if(n.ss&&!x.tie)no+='<slide type="stop" number="1" line-type="solid"/>';
            if(n.vib&&!x.tie&&x.d>=24&&st===1)no+='<ornaments><wavy-line type="start" number="1"/><wavy-line type="stop" number="1"/></ornaments>';
            const nh=p.drum&&(DR[n.drum]||[0,0,'x'])[2];
            o.push(`<note>${j?'<chord/>':''}${pit}<duration>${dur}</duration>${te?'<tie type="stop"/>':''}${ts?'<tie type="start"/>':''}${tail}${tm}${nh?`<notehead>${nh}</notehead>`:''}${sf}${no?`<notations>${no}</notations>`:''}</note>`)})})}
      if(b.rc)o.push('<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>');o.push('</measure>')});
    o.push('</part>')});
  o.push('</score-partwise>');return o.join('\n')}

/* ---------- alphaTab score -> Song, used for MusicXML and Guitar Pro uploads ---------- */
function fromAlphaScore(sc,name){const tracks=[],tempos=[];let len=0;const starts=[];let t=0,ts=null,loop=null,ro=null;
  for(const m of sc.masterBars){starts.push(t);const q=m.calculateDuration();if(!ts)ts=[m.timeSignatureNumerator,m.timeSignatureDenominator];for(const a of m.tempoAutomations||[])tempos.push({t:t+a.ratioPosition*q,bpm:a.value});t+=q}
  if(!tempos.length||tempos[0].t>0)tempos.unshift({t:0,bpm:sc.tempo||120});
  for(const tr of sc.tracks){const had=[];for(const st of tr.staves){const notes=[],drum=st.isPercussion;
    for(const bar of st.bars)for(const v of bar.voices)for(const b of v.beats){if(b.graceType)continue;for(const n of b.notes){const at=starts[bar.index]+b.displayStart,d=b.displayDuration;if(n.isTieDestination){const p=notes.filter(x=>x.p===n.realValue).pop();if(p){p.d=at+d-p.t;continue}}
        let dr=0;if(drum){const a=tr.percussionArticulations[n.percussionArticulation];dr=a?a.outputMidiNumber:n.percussionArticulation}
        notes.push({t:at,d,p:drum?60:n.realValue,v:90,...(drum?{drum:dr}:{}),...(n.vibrato?{vib:1}:{})})}}
    const sig=notes.map(n=>n.t+':'+n.p+':'+(n.drum||'')).sort().join();if(had.includes(sig))continue;had.push(sig); // a tab staff that repeats the notation staff
    if(notes.length)tracks.push({name:tr.name||'Part '+(tracks.length+1),ch:'midi',drum,prog:tr.playbackInfo?.program??0,notes:notes.sort((a,b)=>a.t-b.t)})}}
  if(!tracks.length)throw Error('No notes were found in this file.');
  len=t;const s={id:'file',name:sc.title||name,tpq:960,tempos,loop,length:len,ts,tracks,warn:[],kind:'file',named:true};s.secs=songSeconds(s);s.count=tracks.reduce((a,x)=>a+x.notes.length,0);return s}
