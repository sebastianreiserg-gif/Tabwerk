/* Software mixer: game-style voices, GBA samples and a plucked guitar, all rendered here so nothing has to be downloaded. */
const TW={};
function prepareInsts(s,b){ // copy what playback needs out of the ROM
  if(!s.insts||s.ready)return;const m=new Map();
  s.insts=s.insts.map(v=>{const x={type:v.type,fixed:v.fixed,rhythm:v.rhythm,base:v.base,adsr:v.adsr,duty:v.ptr&3};
    if(v.type===0){if(!m.has(v.ptr)){const q=mpSample(b,v.ptr);m.set(v.ptr,q&&{freq:q.freq,loop:q.loop,data:q.data.slice()})}x.smp=m.get(v.ptr)}
    if(v.type===3){const o=rom(v.ptr);x.wave=o>=0?Array.from({length:32},(_,i)=>(i&1?b[o+(i>>1)]&15:b[o+(i>>1)]>>4)/7.5-1):null}return x});s.ready=1}
class Mixer{
  constructor(rate){this.sr=rate;this.pluck=new Map();this.voices=[];this.ev=[];this.i=0;this.pos=0;this.muted=new Set();this.rateMul=1}
  load(song,ev){ // ev: [{t (ticks), d, kind, p, v, tr, ...}]
    this.song=song;const T=song.tempos;let acc=0;this.map=T.map((x,i)=>{const e={t:x.t,s:acc,k:60/x.bpm/song.tpq};if(T[i+1])acc+=(T[i+1].t-x.t)*e.k;return e});
    this.ev=ev.map(e=>({...e,s:this.sec(e.t),e:this.sec(e.t+e.d)})).sort((a,b)=>a.s-b.s);
    this.end=this.sec(song.length);this.ls=song.loop?this.sec(song.loop.start):null;this.seek(0)}
  sec(t){let m=this.map[0];for(const x of this.map)if(x.t<=t)m=x;return m.s+(t-m.t)*m.k}
  tick(s){let m=this.map[0];for(const x of this.map)if(x.s<=s)m=x;return m.t+(s-m.s)/m.k}
  seek(s){this.pos=Math.max(0,s);this.voices=[];this.i=this.ev.findIndex(e=>e.s>=this.pos-1e-4);if(this.i<0)this.i=this.ev.length}
  guitar(p){let b=this.pluck.get(p);if(b)return b;const f=440*2**((p-69)/12),sr=this.sr,N=Math.max(2,sr/f),n=Math.floor(N),fr=N-n,L=new Float32Array(n+2),len=Math.floor(sr*2.6);b=new Float32Array(len);
    let sd=p*7919+1,lp=0;for(let i=0;i<n+2;i++){sd=(sd*1103515245+12345)&0x7fffffff;const w=sd/0x3fffffff-1;lp+=(w-lp)*(p>60?.75:.5);L[i]=lp}
    const pk=Math.floor(n*.18)||1,E=L.slice();for(let i=0;i<n;i++)L[i]=E[i]-E[(i+pk)%n]*.8;
    let k=0,last=0;const damp=.996-Math.max(0,p-52)*.00022;for(let i=0;i<len;i++){const a=L[k],c=L[(k+1)%n],y=a+(c-a)*fr;const o=(y*.5+last*.5)*damp;last=y;L[k]=o;b[i]=y*.75;k=(k+1)%n}
    this.pluck.set(p,b);return b}
  start(e){const v={e,ph:0,n:0,env:0,st:0,g:0,rel:0,lf:0x7FFF,nt:0,x:0};if(e.kind==='guitar')v.buf=this.guitar(e.p);this.voices.push(v)}
  render(n){const L=new Float32Array(n),R=new Float32Array(n),sr=this.sr,m=this.rateMul;
    const t0=this.pos,t1=t0+n/sr*m;while(this.i<this.ev.length&&this.ev[this.i].s<t1){const e=this.ev[this.i++];if(this.voices.length<40)this.start(e),this.voices[this.voices.length-1].off=Math.max(0,Math.floor((e.s-t0)/m*sr))}
    for(const v of this.voices){const e=v.e,mu=this.muted.has(e.tr),from=v.off||0,dur=Math.max(1,(e.e-e.s)/m*sr);v.off=0;this.voice(v,e,mu?null:L,R,from,n,dur)}
    this.voices=this.voices.filter(v=>!v.done);this.pos=t1;for(let i=0;i<n;i++){L[i]=Math.tanh(L[i]*1.1);R[i]=Math.tanh(R[i]*1.1)}return[L,R]}
  voice(v,e,L,R,from,n,dur){const sr=this.sr,pan=e.pan??64,gl=Math.min(1,(128-pan)/64),gr=Math.min(1,pan/64),amp=(e.v/127)*(e.gain??1);const out=(i,x)=>{if(L){L[i]+=x*gl;R[i]+=x*gr}};
    if(e.kind==='guitar'){const b=v.buf,rl=.06*sr;for(let i=from;i<n;i++){const k=v.n++;if(k>=b.length||k>dur+rl){v.done=1;return}out(i,b[k]*amp*.55*(k>dur?1-(k-dur)/rl:1))}return}
    if(e.kind==='drum'){const d=e.drum;for(let i=from;i<n;i++){const t=v.n++/sr;let x=0,w=Math.random()*2-1;
        if(d===35||d===36){if(t>.28){v.done=1;return}x=Math.sin(2*Math.PI*(48*t+16*(1-Math.exp(-t*28))))*Math.exp(-t*11)*.9}
        else if(d>=41&&d<=50&&d%2||d===48||d===50){if(t>.32){v.done=1;return}x=Math.sin(2*Math.PI*((60+(d-40)*9)*t+3*(1-Math.exp(-t*20))))*Math.exp(-t*9)*.6}
        else if(d===37||d===38||d===39||d===40){if(t>.2){v.done=1;return}x=(w*.5+Math.sin(2*Math.PI*185*t)*.35)*Math.exp(-t*20)}
        else{const o=d===46||d===49||d===57||d===51||d===55;if(t>(o?.5:.07)){v.done=1;return}const h=w-v.x;v.x=w;x=h*.22*Math.exp(-t*(o?7:55))}
        out(i,x*amp*.75)}return}
    const f0=440*2**((e.p-69)/12),smp=e.inst&&e.inst.smp;let bi=0;
    for(let i=from;i<n;i++){const k=v.n++,t=k/sr;let off=e.b0||0;
      if(e.bends)for(const b of e.bends)if(b.dt/e.d*dur<=k)off=b.s;
      if(e.vib&&t>.14)off+=.22*Math.sin(2*Math.PI*5.8*t);if(e.slideTo!=null)off+=(e.slideTo-e.p)*Math.min(1,k/(dur*.7));
      const f=off?f0*2**(off/12):f0;let x=0;
      if(e.kind==='pcm'&&e.inst){const I=e.inst,A=I.adsr,fr=sr/60;
        if(I.type===0){if(k>=dur&&!v.rel)v.rel=1;if(k%Math.floor(fr/4)===0){const q=1/4;if(v.rel){v.env*=(A[3]/256)**q;if(v.env<1.5){v.done=1;return}}else if(!v.st){v.env+=A[0]*q;if(k===0&&A[0]===255)v.env=255;if(v.env>=255){v.env=255;v.st=1}}else if(v.env>A[2])v.env=Math.max(A[2],v.env*(A[1]/256)**q)}
          if(!smp){v.done=1;return}const rt=I.fixed?1:2**(((I.rhythm?I.base:e.p)+off-60)/12);v.ph+=smp.freq*rt/sr;const D=smp.data;let z=v.ph;if(z>=D.length-1){if(smp.loop>=0&&!I.rhythm){const l=D.length-smp.loop;v.ph=smp.loop+(z-smp.loop)%l;z=v.ph}else{v.done=1;return}}
          const a=z|0,b=D[a+1<D.length?a+1:Math.max(0,smp.loop)];x=(D[a]+(b-D[a])*(z-a))/128*v.env/255*.42}
        else{const st=q=>q?q*sr/60:1;let lv;if(k<dur){const at=A[0]*15*sr/60/1;lv=k<at?k/at:Math.max(A[2]/15,A[1]?1-(k-at)/st(A[1])/15:A[2]/15);v.lv=lv}else{lv=A[3]?v.lv-(k-dur)/st(A[3])/15:0;if(lv<=0){v.done=1;return}}
          if(I.type===3){v.ph=(v.ph+f/sr/1)%1;x=I.wave?I.wave[v.ph*32|0]:0}else if(I.type===4){x=(v.nz=k%4?v.nz||0:Math.random()*2-1)}else{v.ph=(v.ph+f/sr)%1;x=v.ph<[.125,.25,.5,.75][I.duty]?1:-1}
          x*=lv*.16}
        x*=amp}
      else{ // Game Boy voices
        if(k>=dur-sr*.004&&k>=dur){v.done=1;return}const tail=Math.min(1,(dur-k)/(sr*.003));let vol=e.vol??12;const fd=e.fade||0;if(fd&7){const s=Math.floor(t*64/(fd&7));vol=fd&8?Math.min(15,vol+s):vol-s;if(vol<=0){v.done=1;return}}
        v.ph=(v.ph+f/sr)%1;if(e.kind==='wave'){const p=v.ph*32|0;x=(p<16?p:31-p)/7.5-1;x=x*.3}else x=(v.ph<[.125,.25,.5,.75][e.duty??2]?1:-1)*.14;x*=vol/15*tail}
      out(i,x)}
  }}
/* events for the original sound and for the written guitar parts */
function gameEvents(s){return s.tracks.flatMap((t,tr)=>t.notes.map(n=>{const inst=s.insts&&n.inst!=null?s.insts[n.inst]:null;
  if(t.drum&&!(inst&&inst.smp))return{t:n.t,d:n.d,kind:'drum',drum:n.drum,v:n.v,tr};
  return{...n,tr,kind:inst?'pcm':t.ch==='wave'?'wave':t.ch==='midi'?'guitar':t.ch==='pcm'?'pulse':'pulse',inst,p:n.p,v:n.v,gain:n.gain!=null?1:undefined}}))}
function partEvents(E){const k=E.k,tabs=E.parts.some(p=>!p.plain&&!p.drum);return E.parts.flatMap((p,i)=>tabs&&p.plain?[]:p.evs.flatMap(v=>v.flatMap(e=>e.notes.map((n,j)=>p.drum?{t:e.u/k,d:(e.end-e.u)/k,kind:'drum',drum:n.drum,v:n.v,tr:'p'+i}:{t:e.u/k+j*.0,d:(e.end-e.u)/k,kind:'guitar',p:n.p,v:Math.min(120,n.v+15),tr:'p'+i}))))}
function wavBytes(mix,secs){const sr=mix.sr,N=Math.floor(secs*sr),o=new Uint8Array(44+N*4),d=new DataView(o.buffer),W=(p,s)=>[...s].forEach((c,i)=>o[p+i]=c.charCodeAt(0));
  W(0,'RIFF');d.setUint32(4,36+N*4,true);W(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,2,true);d.setUint32(24,sr,true);d.setUint32(28,sr*4,true);d.setUint16(32,4,true);d.setUint16(34,16,true);W(36,'data');d.setUint32(40,N*4,true);
  mix.seek(0);for(let i=0;i<N;i+=4096){const n=Math.min(4096,N-i),[L,R]=mix.render(n);for(let j=0;j<n;j++){d.setInt16(44+(i+j)*4,L[j]*32000,true);d.setInt16(46+(i+j)*4,R[j]*32000,true)}}return o}
class Player{ // schedules short rendered blocks ahead of the audio clock
  constructor(on){this.on=on;this.playing=false;this.loop=true;this.q=[]}
  ctx(){if(!this.ac){this.ac=new (window.AudioContext||window.webkitAudioContext)();this.gain=this.ac.createGain();this.gain.connect(this.ac.destination);this.mix=new Mixer(this.ac.sampleRate)}if(this.ac.state==='suspended')this.ac.resume();return this.ac}
  load(song,ev,keep){const s=keep&&this.mix&&this.song===song?this.time():0;this.song=song;this.evs=ev;if(this.mix){this.mix.load(song,ev);this.mix.seek(s);this.cut();this.cur=s;this.next=this.ac.currentTime+.05}else this.cur=s}
  cut(){for(const x of this.q)try{x.src.stop()}catch(e){}this.q=[]}
  play(){this.ctx();if(this.mix.song!==this.song||this.mix.src!==this.evs){this.mix.load(this.song,this.evs);this.mix.src=this.evs;this.mix.seek(this.cur||0)}if(this.mix.pos>=this.mix.end-.01)this.mix.seek(0);this.playing=true;this.next=this.ac.currentTime+.06;clearInterval(this.tm);this.tm=setInterval(()=>this.fill(),60);this.fill();this.on()}
  pause(){this.cur=this.time();this.playing=false;clearInterval(this.tm);this.cut();if(this.mix)this.mix.seek(this.cur);this.on()}
  seek(s){this.cur=s;if(this.mix&&this.mix.song===this.song){this.mix.seek(s);this.cut();this.next=this.ac.currentTime+.04;if(this.playing)this.fill()}this.on()}
  fill(){const c=this.ac,M=this.mix;if(this.next<c.currentTime)this.next=c.currentTime+.03;
    while(this.next<c.currentTime+.38){let n=4096;const left=Math.ceil((M.end-M.pos)/M.rateMul*M.sr);let wrap=false;if(left<=n){n=Math.max(1,left);wrap=true}
      const p0=M.pos,[L,R]=M.render(n),b=c.createBuffer(2,n,M.sr);b.copyToChannel(L,0);b.copyToChannel(R,1);const s=c.createBufferSource();s.buffer=b;s.connect(this.gain);s.start(this.next);this.q.push({src:s,at:this.next,p:p0,z:this.next+n/M.sr});this.next+=n/M.sr;
      if(wrap){if(this.loop){const vs=M.voices;M.seek(M.ls??0);M.voices=vs}else{clearInterval(this.tm);const at=(this.next-c.currentTime)*1000;setTimeout(()=>{if(this.playing&&!this.loop){this.playing=false;this.cur=0;M.seek(0);this.on()}},at);break}}}
    this.q=this.q.filter(x=>x.z>c.currentTime-.1)}
  time(){if(!this.playing||!this.ac)return this.cur||0;const t=this.ac.currentTime;let x=this.q[0];for(const y of this.q)if(y.at<=t)x=y;return x?x.p+Math.max(0,Math.min(t,x.z)-x.at)*this.mix.rateMul:this.cur||0}
  total(){return songSeconds(this.song)}
}
