/* Turn a per-frame recording of the four Game Boy channels into a Song. */
const mp=(f,i)=>69+12*Math.log2((i===2?65536:131072)/(2048-f)/440);
function drumKind(f,env,frames){const s=f>>4,r=f&7,clk=524288/(r||.5)/2**(s+1);if(f&8)return clk>30000?42:clk>9000?81:36;
  if(clk>90000)return frames>14?46:42;if(clk>9000)return frames>30?49:38;return 36}
function channelNotes(log,i){
  const N=log.length,out=[];
  if(i===3){let cur=null,quiet=0;
    for(let t=0;t<N;t++){const c=log[t][3];
      if(c&&c.trig&&c.vol>0&&(!cur||t-cur.t>=3||c.vol>=(log[t-1][3]?.vol||0)+4)){if(cur)out.push(cur);cur={t,d:1,p:60,v:40+c.vol*5,f:c.f,env:c.env}}
      else if(cur&&c&&c.vol>0)cur.d=t-cur.t+1;else if(cur&&(!c||!c.vol)){out.push(cur);cur=null}}
    if(cur)out.push(cur);for(const n of out)n.drum=drumKind(n.f,n.env,n.d);return out}
  const P=new Float32Array(N),V=new Uint8Array(N),T=new Uint8Array(N);
  for(let t=0;t<N;t++){const c=log[t][i];if(c&&c.vol>0){const p=mp(c.f,i);if(p>20&&p<115){P[t]=p;V[t]=c.vol;T[t]=c.trig}}}
  // arpeggio effect: the pitch cycles through 2-4 semitone values with a short period
  const arp=new Uint8Array(N);
  // a pitch that falls quickly from the attack is a drum hit made on a tone channel
  for(let t=0;t<N;t++){if(!T[t]||!P[t])continue;let e=t+1;while(e<N&&P[e]&&!T[e]&&P[e]<=P[e-1]+.1)e++;const n=e-t;if(n<3||n>16)continue;
    const low=P[e-1];let k=t;while(P[k]>low+.4)k++;if(P[t]-low>=7&&k-t<=8&&e-k<=6){out.push({t,d:n,p:Math.round(low),drum:low<50?36:45,v:40+V[t]*5,vol:V[t]});arp.fill(1,t,e);t=e-1}}
  for(let t=0;t<N;t++){if(!P[t]||arp[t])continue;
    for(const per of[2,3,4,6,8]){let e=t+per;while(e<N&&P[e]&&Math.abs(P[e]-P[e-per])<.3)e++;
      if(e-t<per*2.5+1)continue;const set=[...new Set(Array.from(P.subarray(t,t+per)).map(x=>Math.round(x)))].sort((a,b)=>a-b);
      let chg=0;for(let k=t+1;k<e;k++)if(Math.abs(P[k]-P[k-1])>.8)chg++;
      if(set.length<2||set.length>4||set[set.length-1]-set[0]<2||chg<(e-t)/4)continue;
      // stop before a fresh, louder trigger that starts another note
      out.push({t,d:e-t,p:set[0],chord:set,v:40+V[t]*5,vol:V[t],arp:1});arp.fill(1,t,e);break}}
  let cur=null;const close=t=>{if(cur){cur.d=t-cur.t;const s=cur.ps.slice().sort((a,b)=>a-b),m=s[s.length>>1];cur.p=Math.round(m);cur.dev=s[s.length*.9|0]-s[s.length*.1|0];
      if(cur.d>=12&&cur.dev>.12&&cur.dev<2)cur.vib=1;delete cur.ps;out.push(cur);cur=null}};
  for(let t=0;t<N;t++){
    if(!P[t]||arp[t]){close(t);continue}
    const jump=cur&&Math.abs(P[t]-cur.last)>=.75,up=t&&V[t]>V[t-1]+1,re=T[t]&&cur&&(jump||up||(V[t]===cur.vol&&t-cur.t>=4&&(V[t-1]<V[t]||!T[t-1])));
    // a move without a trigger counts as a new note once it holds for 2+ frames
    const held=jump&&(t+1>=N||!P[t+1]||Math.abs(P[t+1]-P[t])<.4),far=cur&&Math.abs(P[t]-cur.ps[0])>=.75;
    if(!cur||re||(held&&far)){const leg=cur&&!T[t],pr=cur&&cur.ps[0];close(t);cur={t,ps:[],v:40+V[t]*5,vol:V[t],duty:log[t][i].duty,fade:log[t][i].env&15};if(leg)cur.leg=1}
    cur.last=P[t];cur.ps.push(P[t])}
  close(N);
  out.sort((a,b)=>a.t-b.t);
  // very short untriggered or grace fragments become slides into the next note
  const res=[];for(let k=0;k<out.length;k++){const n=out[k],x=out[k+1];
    if(n.d<=3&&x&&x.t-n.t-n.d<=0&&x.leg&&!n.arp){x.slide=n.p;x.d+=x.t-n.t;x.t=n.t;delete x.leg;continue}
    if(n.d>=2||n.arp)res.push(n)}
  return res}

function estimateGrid(ons,per=[ons]){ // returns frames per 16th-like unit
  if(ons.length<8)return{L:7.5,R:0};
  const T=ons[ons.length-1]-ons[0]||1,seg=ons.slice(0,900),span=Math.max(600,Math.min(T,seg[seg.length-1]-seg[0])),df=1/(6*span);let best=0;const R=[];
  for(let f=1/26;f<1/2.7;f+=df){let c=0,s=0;for(const t of seg){const a=2*Math.PI*f*(t+.5);c+=Math.cos(a);s+=Math.sin(a)}const r=Math.hypot(c,s)/seg.length;R.push([f,r,Math.atan2(s,c)]);if(r>best)best=r}
  // coarsest grid that explains the onsets and keeps notes of one channel apart
  const clash=f=>{let bad=0,n=0;const L=1/f;for(const c of per)for(let k=1;k<c.length&&k<400;k++){n++;if((c[k]-c[k-1])/L<.62)bad++}return n?bad/n:0};
  const peaks=[];for(let k=1;k<R.length-1;k++)if(R[k][1]>=R[k-1][1]&&R[k][1]>=R[k+1][1]&&R[k][1]>best*.45)peaks.push([...R[k],R[k][1]-1.6*clash(R[k][0])]);
  const top=Math.max(...peaks.map(p=>p[3]));let pick=peaks.find(p=>p[3]>=top-.2*Math.abs(top)&&p[1]>=Math.min(.5,best*.8));
  if(!pick)pick=R.reduce((a,b)=>b[1]>a[1]?b:a);
  return{L:1/pick[0],R:pick[1],off:pick[2]/(2*Math.PI*pick[0])-.5}}

function findLoop(ev,len){ // ev: Map unit -> signature; returns {start,end} in units
  const S=Array.from({length:len},(_,i)=>ev.get(i)||'');let best=null;
  for(let P=16;P<=len*.62;P++){let bad=0,i=len-1-P,run=0,lastGood=len;
    for(;i>=0;i--){if(S[i]===S[i+P]){run++;lastGood=i}else{bad++;if(bad>2+run*.03)break}}
    if(run>=Math.max(48,P*.6)&&lastGood+P<=len){let filled=0;for(let k=lastGood;k<lastGood+P;k++)if(S[k])filled++;if(filled<6)continue;best={start:lastGood,end:lastGood+P};break}}
  return best}

function logToSong(log,fps,name,id){
  let a=0,z=log.length;const aud=f=>f.some(c=>c&&c.vol>0);while(a<z&&!aud(log[a]))a++;while(z>a&&!aud(log[z-1]))z--;log=log.slice(a,z);
  const chs=[0,1,2,3].map(i=>channelNotes(log,i));
  const ons=chs.flatMap(c=>c.map(n=>n.t)).sort((x,y)=>x-y);if(ons.length<3)return null;
  const g=estimateGrid(ons,chs.map(c=>c.map(n=>n.t))),L=g.L;let off=(g.off%L+L)%L;if(off>L*.6)off-=L;
  // how many units make a beat: tempo in a normal range, onsets favouring the beat
  let k=4,bs=-1;const U=ons.map(t=>Math.round((t-off)/L)),W=new Map();U.forEach(u=>W.set(u,(W.get(u)||0)+1));
  for(const c of[2,3,4,6,8]){const bpm=60*fps/(L*c);if(bpm<62||bpm>200)continue;let on=0,all=0;for(const[u,w]of W){all+=w;if(((u-U[0])%c)===0)on+=w}
    let ac=0,n=0;const mx=U[U.length-1];for(const[u]of W){if(u+c*4<=mx){n++;if(W.has(u+c*4))ac++}}
    const s=(on/all)*c**.35+(n?ac/n:0)*.6-Math.abs(Math.log2(bpm/120))*.45+(c===4?.12:c===3||c===6?-.12:0);if(s>bs){bs=s;k=c}}
  const tpq=48,q=tpq/k,bpm=60*fps/(L*k),u0=U[0];
  const tracks=[],sig=new Map();
  chs.forEach((c,i)=>{const ns=[];
    for(let j=0;j<c.length;j++){const n=c[j],sn=f=>{const x=(f-off)/L-u0,y=Math.round(x);return Math.max(0,Math.round((Math.abs(x-y)<.27?y:x)*q))},u=Math.round((n.t-off)/L)-u0,t=sn(n.t);let e=sn(n.t+n.d);const nx=c[j+1];if(nx)e=Math.min(e,sn(nx.t));if(e<=t)e=t+Math.ceil(q/2)
      for(const p of n.chord||[n.p]){const o={t,d:e-t,p,v:Math.min(127,n.v),vol:n.vol,duty:n.duty,fade:n.fade};if(n.drum)o.drum=n.drum;if(n.vib)o.vib=1;if(n.slide!=null)o.slideFrom=n.slide;if(n.leg)o.leg=1;if(n.chord)o.arp=1;ns.push(o)}
      sig.set(u,(sig.get(u)||'')+i+':'+(n.drum||n.p)+(n.chord?'c':'')+' ')}
    const hit=i<3?ns.filter(n=>n.drum):[],mel=i<3?ns.filter(n=>!n.drum):ns;if(mel.length)tracks.push({name:GBCH[i],ch:['p1','p2','wave','noise'][i],drum:i===3,notes:mel});if(hit.length)tracks.push({name:GBCH[i]+' drum hits',ch:'noise',drum:true,notes:hit})});
  let len=Math.max(...tracks.flatMap(t=>t.notes.map(n=>n.t+n.d))),loop=null;const lp=findLoop(sig,Math.round(len/q));
  if(lp){loop={start:lp.start*q,end:lp.end*q};len=loop.end;for(const t of tracks){t.notes=t.notes.filter(n=>n.t<len);for(const n of t.notes)if(n.t+n.d>len)n.d=len-n.t}}
  const warn=['Recorded from the sound chip: tempo and note lengths are worked out by ear, not read from the file.'];if(g.R<.6)warn.push('The beat was hard to find. Rhythm may need correcting.');
  const s={id,name,tpq,tempos:[{t:0,bpm:Math.round(bpm*10)/10}],loop,length:len,tracks,warn,kind:'gb',heard:true,fit:g.R};
  s.secs=songSeconds(s);s.count=tracks.reduce((x,t)=>x+t.notes.length,0);s.named=!!name;return s}

function splitLog(log,gap=40,min=300){const out=[];let s=-1,q=0;for(let t=0;t<=log.length;t++){const on=t<log.length&&log[t].some(c=>c&&c.vol>0);if(on){if(s<0)s=t;q=0}else if(s>=0&&(++q>=gap||t===log.length)){if(t-q-s>=min)out.push(log.slice(s,t-q+1));s=-1;q=0}}return out}
