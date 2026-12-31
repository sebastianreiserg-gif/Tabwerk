/* ROM identification and static music parsers.
   Song = {id,name,tpq,tempos:[{t,bpm}],loop:{start,end}|null,length,tracks,warn,kind}
   Track = {name,ch,drum,notes:[{t,d,p,v,vib,slide,drum,inst,bends}]}  p = MIDI pitch, v = 0..127 */
const u16=(b,o)=>b[o]|b[o+1]<<8,u32=(b,o)=>(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;
const ascii=(b,o,n)=>{let s='';for(let i=0;i<n;i++){const c=b[o+i];if(!c)break;s+=c>31&&c<127?String.fromCharCode(c):''}return s.trim()};
function find(b,pat,from=0,to=b.length){ // pat: array of byte or -1 for any
  const n=pat.length,f=pat[0];to-=n;
  outer:for(let i=b.indexOf(f,from);i>=0&&i<=to;i=b.indexOf(f,i+1)){for(let j=1;j<n;j++)if(pat[j]>=0&&b[i+j]!==pat[j])continue outer;return i}
  return -1}
const hex=s=>s.split(' ').map(x=>x==='??'?-1:parseInt(x,16));

const CRCT=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^n>>>1:n>>>1;return n>>>0}),crc32=b=>{let c=~0;for(let i=0;i<b.length;i++)c=CRCT[(c^b[i])&255]^c>>>8;return~c>>>0};
function identify(b){
  if(b.length>=4&&b[0]===0x47&&b[1]===0x42&&b[2]===0x53)return{sys:'gbs',title:ascii(b,0x10,32)||'GBS file',count:b[4],first:b[5]};
  if(b.length>0xC0&&b[0xB2]===0x96)return{sys:'gba',title:ascii(b,0xA0,12)||'GBA game',code:ascii(b,0xAC,4)};
  if(b.length>=0x8000){let x=0;for(let i=0x134;i<0x14D;i++)x=x-b[i]-1&255;
    const logo=b[0x104]===0xCE&&b[0x105]===0xED;
    if(x===b[0x14D]||logo)return{sys:'gb',cgb:!!(b[0x143]&0x80),title:ascii(b,0x134,b[0x143]&0x80?11:16)||'Game Boy game',mbc:b[0x147]}}
  return null}

/* ---------- shared: put channels with their own loop lengths onto one song timeline ---------- */
const gcd=(a,b)=>b?gcd(b,a%b):a;
function unify(chs){
  const L=chs.filter(c=>c.loop),out={loop:null,length:0};
  if(L.length){
    const start=Math.max(...L.map(c=>c.loop.start)),lens=L.map(c=>c.loop.end-c.loop.start),mx=Math.max(...lens);
    let len=lens.reduce((a,b)=>a/gcd(a,b)*b);if(len>mx*4)len=mx;
    out.loop={start,end:start+len};out.length=start+len;
  }else out.length=Math.max(0,...chs.map(c=>c.end));
  for(const c of chs){
    if(!c.loop)continue;
    const s=c.loop.start,e=c.loop.end,P=e-s,body=c.notes.filter(n=>n.t>=s&&n.t<e),ns=c.notes.filter(n=>n.t<e);
    for(let k=1;s+k*P<out.length;k++)for(const n of body)ns.push({...n,t:n.t+k*P});
    c.notes=ns.filter(n=>n.t<out.length);
    for(const n of c.notes)if(n.t+n.d>out.length)n.d=out.length-n.t;
  }
  return out}
function mergeTempos(list){list.sort((a,b)=>a.t-b.t);const o=[];for(const x of list){const l=o[o.length-1];if(l&&l.t===x.t)l.bpm=x.bpm;else if(!l||Math.abs(l.bpm-x.bpm)>.01)o.push({...x})}return o}

/* ---------- Game Freak engine, Pokémon Gen 1 and Gen 2 ---------- */
const FPS=4194304/70224;
const GF_PITCH=hex('2C F8 9D F8 07 F9 6B F9 CA F9 23 FA 77 FA C7 FA 12 FB 58 FB 9B FB DA FB');
const D={snare:38,kick:36,hat:42,open:46,crash:49,tri:81,tom:45,stick:37};
const GF1_DRUM=[0,38,38,38,38,49,81,81,42,38,38,38,42,46,37,42,42,38,38,38];
const GF2_KITS=[[0,38,38,38,38,49,81,81,42,38,38,38,42],[0,42,38,38,38,42,46,37,81,81,38,38,38],[0,38,38,38,38,49,81,81,42,38,38,38,42],
 [0,38,38,38,36,81,45,45,45,45,45,36,49],[0,45,38,38,36,45,81,45,45,45,45,36,49],[0,38,38,38,36,81,45,45,45,45,45,36,49]];
function gfChannel(b,base,ptr,ch,gen){
  // base: file offset of the bank; pointers are 0x4000-0x7FFF
  const at=a=>b[base+(a-0x4000)];
  let pc=ptr,t=0,speed=1,oct=4,ret=0,cnt=gen===2?-1:1,tr=0,vol=12,fade=0,duty=2,vib=0,slide=null,kit=0,cond=0,off=0,tempo=256;
  const notes=[],tempos=[],seen=new Map(),r={ch,notes,tempos,loop:null,end:0,ok:true};
  const inR=a=>a>=0x4000&&a<0x8000;
  const word=()=>{const v=at(pc)|at(pc+1)<<8;pc+=2;return v},big=()=>{const v=at(pc)<<8|at(pc+1);pc+=2;return v};
  const jump=a=>{const k=a+':'+ret;if(seen.has(k)){const s=seen.get(k);if(t>s)r.loop={start:s,end:t};return true}pc=a;return!inR(a)};
  const push=(p,len,extra)=>{const d=len*speed;notes.push({t,d,p,v:Math.round(40+vol/15*80),vol,fade,duty,...(vib&&d>=12?{vib:1}:{}),...extra});t+=d};
  for(let step=0;step<60000&&t<48*4*600;step++){
    if(!inR(pc)){r.ok=false;break}
    const k=pc+':'+ret;if(cnt===(gen===2?-1:1)&&!seen.has(k))seen.set(k,t);
    const c=at(pc++);
    if(c===0xFF){if(ret){pc=ret;ret=0;continue}break}
    const noise=ch===3;
    if(gen===1){
      if(c<0xC0){const n=c>>4,len=(c&15)+1;
        if(noise){const id=n===0xB?at(pc++):n;push(60,len,{drum:GF1_DRUM[id]||38})}
        else{let p=36+12*(oct-1)+n-(ch===2?12:0);push(p,len,slide!=null?{slide}:null);slide=null}}
      else if(c<0xD0)t+=((c&15)+1)*speed;
      else if(c<0xE0){speed=c&15;if(!noise){const v=at(pc++);if(ch===2){vol=[0,15,8,4][v>>4&3];fade=0}else{vol=v>>4;fade=v&15}}}
      else if(c<0xE8)oct=8-(c&7);
      else if(c===0xE8);
      else if(c===0xEA){pc++;vib=at(pc++)}
      else if(c===0xEB){pc++;const v=at(pc++);slide=36+12*(7-(v>>4&7))+(v&15)-(ch===2?12:0)}
      else if(c===0xEC)duty=at(pc++)&3;
      else if(c===0xED){tempo=big();tempos.push({t,bpm:60*FPS*256/(48*tempo)})}
      else if(c===0xEE||c===0xEF||c===0xF0)pc++;
      else if(c===0xF8);
      else if(c===0xFC)duty=at(pc++)&3;
      else if(c===0xFD){const a=word();ret=pc;pc=a}
      else if(c===0xFE){const n=at(pc++),a=word();if(!n){if(jump(a))break}else if(cnt===n)cnt=1;else{cnt++;pc=a}}
      else{r.ok=false;break}
    }else{
      if(c<0xD0){const n=c>>4,len=(c&15)+1;
        if(!n)t+=len*speed;
        else if(noise)push(60,len,{drum:(GF2_KITS[kit]||GF2_KITS[0])[n]||38});
        else{const st=Math.min(7,(8-oct)+(tr>>4));let p=36+12*(7-st)+n-1+(tr&15)-(ch===2?12:0);push(p,len,slide!=null?{slide}:null);slide=null}}
      else if(c<0xD8)oct=8-(c&7);
      else switch(c){
        case 0xD8:speed=at(pc++);if(!noise)setv(at(pc++));break;
        case 0xD9:tr=at(pc++);break;
        case 0xDA:tempo=big();tempos.push({t,bpm:60*FPS*256/(48*tempo)});break;
        case 0xDB:duty=at(pc++)&3;break;
        case 0xDC:setv(at(pc++));break;
        case 0xDE:duty=at(pc++)&3;break;
        case 0xDD:case 0xE2:case 0xE4:case 0xE5:case 0xE7:case 0xE8:case 0xEF:pc++;break;
        case 0xE0:{pc++;const v=at(pc++);slide=36+12*(7-Math.min(7,(v>>4&7)+(tr>>4)))+((v&15)||12)-1+(tr&15)-(ch===2?12:0);break}
        case 0xE1:pc++;vib=at(pc++);break;
        case 0xE3:case 0xF0:if(!r.tn){kit=at(pc++);r.tn=1}else r.tn=0;break;
        case 0xE6:off=big();break;
        case 0xE9:{const v=at(pc++);tempo+=v<128?v:v-256;tempos.push({t,bpm:60*FPS*256/(48*tempo)});break}
        case 0xEA:pc=word();break;
        case 0xEB:case 0xEE:pc+=2;break;
        case 0xFA:cond=at(pc++);break;
        case 0xFB:{const v=at(pc++),a=word();if(v===cond&&jump(a)){r.end=t;return r}break}
        case 0xFC:if(jump(word())){r.end=t;return r}break;
        case 0xFD:{const n=at(pc++),a=word();if(!n){if(jump(a)){r.end=t;return r}}else{if(cnt<0)cnt=n-1;if(!cnt)cnt=-1;else{cnt--;pc=a}}break}
        case 0xFE:{const a=word();ret=pc;pc=a;break}
        case 0xDF:case 0xEC:case 0xED:case 0xF1:case 0xF2:case 0xF3:case 0xF4:case 0xF5:case 0xF6:case 0xF7:case 0xF8:case 0xF9:break;
      }
    }
  }
  function setv(v){if(ch===2){vol=[0,15,8,4][v>>4&3];fade=0}else{vol=v>>4;fade=v&15}}
  r.end=t;return r}
const GBCH=['Pulse 1','Pulse 2','Wave','Drums'];
function gfSong(b,base,hdr,gen,id,name){
  const o=base+hdr-0x4000,n=(b[o]>>6)+1,chs=[];
  for(let i=0;i<n;i++){const ch=b[o+i*3]&15,p=u16(b,o+i*3+1);if(ch>3||p<0x4000||p>=0x8000)return null;chs.push(gfChannel(b,base,p,ch,gen))}
  const u=unify(chs),tempos=mergeTempos(chs.flatMap(c=>c.tempos));
  if(!tempos.length||tempos[0].t>0)tempos.unshift({t:0,bpm:60*FPS/48});
  const warn=[];if(chs.some(c=>!c.ok))warn.push('Part of this song could not be decoded.');
  // a slide command gives the landing pitch: split long notes into start and landing
  for(const c of chs)for(const x of c.notes)if(x.slide!=null){x.slideTo=x.slide;delete x.slide}
  return{id,name,tpq:48,tempos,...u,warn,kind:'gb',tracks:chs.filter(c=>c.notes.length).map(c=>({name:GBCH[c.ch],ch:['p1','p2','wave','noise'][c.ch],drum:c.ch===3,notes:c.notes}))}}

function detectGF(b){
  // Gen 2: "ld hl,Music / add hl,de x3 / ld a,[hli] / ld [nn],a / ld e,[hl] / inc hl / ld d,[hl]"
  const sig=hex('21 ?? ?? 19 19 19 2A EA ?? ?? 5E 23 56');
  for(let i=find(b,sig);i>=0;i=find(b,sig,i+1)){
    const bank=i>>14,tab=(bank<<14)+(u16(b,i+1)&0x3FFF),list=[];
    if(find(b,GF_PITCH,bank<<14,(bank+1)<<14)<0)continue;
    let bad=0;
    for(let k=0;k<256;k++){const o=tab+k*3,bk=b[o],p=u16(b,o+1);
      if(p<0x4000||p>=0x8000||(bk+1<<14)>b.length||!bk)break;
      const h=(bk<<14)+p-0x4000,n=(b[h]>>6)+1;let ok=1;
      for(let c=0;c<n;c++){const q=u16(b,h+c*3+1);if((b[h+c*3]&0x3F)>3||q<0x4000||q>=0x8000||(c&&b[h+c*3]>>6))ok=0}
      if(!ok){bad++;break}
      list.push({id:k,base:bk<<14,hdr:p})}
    if(list.length>=3)return{engine:'Game Freak (Pokémon Gen 2)',gen:2,list}}
  // Gen 1: banks that start with FF FF FF, then 3-byte channel headers; pitch table in the same bank
  const list=[];
  for(let bank=1;(bank+1<<14)<=b.length;bank++){const base=bank<<14;
    if(b[base]!==255||b[base+1]!==255||b[base+2]!==255||find(b,GF_PITCH,base,base+0x4000)<0)continue;
    for(let id=1;id<256;){const o=base+id*3,n=(b[o]>>6)+1;let ok=1;
      for(let c=0;c<n;c++){const q=u16(b,o+c*3+1);if((b[o+c*3]&0x3F)>7||q<0x4000||q>=0x8000||(c&&b[o+c*3]>>6))ok=0}
      if(!ok)break;
      if((b[o]&15)<4)list.push({id:bank+':'+id,base,hdr:0x4000+id*3});
      id+=n}}
  return list.length>=3?{engine:'Game Freak (Pokémon Gen 1)',gen:1,list}:null}

/* ---------- GBA MusicPlayer2000 (Sappy, m4a) ---------- */
const MP_LEN=[0,...Array.from({length:24},(_,i)=>i+1),28,30,32,36,40,42,44,48,52,54,56,60,64,66,68,72,76,78,80,84,88,90,92,96];
const rom=a=>a>=0x08000000&&a<0x0A000000?a&0x01FFFFFF:-1;
function mpHeader(b,o){ // 0 empty, -1 invalid, n tracks
  if(o<0||o+8>b.length||o&3)return-1;const n=b[o];if(n>16)return-1;if(!n)return 0;
  const vg=u32(b,o+4),v=rom(vg);if(v<0||v+12>b.length||v&3||o+8+n*4>b.length)return-1;
  for(let i=0;i<n;i++){const p=rom(u32(b,o+8+i*4));if(p<0||p>=b.length||b[p]<0x80)return-1}
  return n}
function mpTable(b,tab,max=4096){const list=[];let real=0,empty=0;
  for(let k=0;k<max;k++){const o=tab+k*8;if(o+8>b.length)break;const a=u32(b,o);
    if(a===0){if(++empty>32)break;list.push(null);continue}
    if(u16(b,o+4)>32||u16(b,o+6)>32)break;
    const n=mpHeader(b,rom(a));if(n<0)break;
    if(n)real++,empty=0;list.push(n?{id:k,off:rom(a),player:u16(b,o+4),n}:null)}
  return{list:list.filter(Boolean),real}}
const MP_SIGS=[hex('00 B5 00 04 07 4A 08 49 40 0B 40 18 83 88 59 00 C9 18 89 00 89 18 0A 68 01 68 10 1C 00 F0'),
 hex('00 B5 00 04 07 4B 08 49 40 0B 40 18 82 88 51 00 89 18 89 00 C9 18 0A 68 01 68 10 1C 00 F0')];
function gbaInfo(code,rev){ // built-in name, titles and song table address for a game code
  const g=GBA_GAMES[code],c3=(code||'').slice(0,3),sib=Object.keys(GBA_GAMES).filter(k=>k.slice(0,3)===c3),x=[g,...sib.map(k=>GBA_GAMES[k])].filter(Boolean),L=GBA_LABELS[c3];
  const t=x.find(y=>y[1]>=0),n=(g&&g[0])||(x.find(y=>y[0])||[])[0]?.replace(/ \(.*\)$/,'')||(L&&L[0])||'';
  return{name:n,titles:{...(SONG_NAMES[c3]||{}),...(L?L[1]:{}),...(t?GBA_TITLES[t[1]]:{})},tab:g?g[2][rev]??-1:-1}}
function detectMP2K(b,hint=-1){
  let best=null;
  if(hint>0){const r=mpTable(b,hint);if(r.real>=10)return{engine:'MusicPlayer2000 (Sappy)',list:r.list,tab:hint,how:'known game'}}
  for(const s of MP_SIGS)for(let i=find(b,s);i>=0;i=find(b,s,i+1)){const t=rom(u32(b,i+40));if(t<0)continue;const r=mpTable(b,t);
    if(r.real&&(!best||r.real>best.real))best={...r,tab:t,how:'engine code'}}
  if(!best){ // structural scan for a long run of valid 8-byte entries
    const w=new Uint32Array(b.buffer.slice(b.byteOffset,b.byteOffset+(b.length&~3)));
    for(let i=0;i<w.length-16;i++){
      const a=w[i];if(a<0x08000000||a>=0x0A000000||a&3||(w[i+1]&0xFFE0FFE0))continue;
      const c=w[i+2];if(c&&(c<0x08000000||c>=0x0A000000))continue;if(w[i+3]&0xFFE0FFE0)continue;
      if(mpHeader(b,rom(a))<1)continue;
      const r=mpTable(b,i*4);
      if(r.real>=6&&(!best||r.real>best.real))best={...r,tab:i*4,how:'table scan'};
      if(r.real>=6)i+=r.list[r.list.length-1].id*2}
  }
  return best&&best.real?{engine:'MusicPlayer2000 (Sappy)',list:best.list,tab:best.tab,how:best.how}:null}

function mpTrack(b,start){
  let pc=start,t=0,rs=0,key=60,vel=127,ksh=0,voice=0,vol=100,pan=64,bend=0,bendr=2,mod=0,modt=0,tune=0,rep=0;
  const stack=[],notes=[],tempos=[],open=[],seen=new Map(),r={notes,tempos,loop:null,end:0,warn:new Set()};
  const ptr=()=>{const a=rom(u32(b,pc));pc+=4;return a};
  const curBend=()=>(bend/64)*bendr+tune/64;
  const note=d=>{const n={t,d,p:key+ksh,v:vel,vol,pan,voice,key};const bd=curBend();if(Math.abs(bd)>.02)n.b0=bd;if(mod>1&&!modt)n.vib=1;notes.push(n);return n};
  const bendEv=()=>{const bd=curBend();for(const n of notes.slice(-6))if(n.d<0||n.t+n.d>t)(n.bends=n.bends||[]).push({dt:t-n.t,s:bd})};
  const goto=a=>{if(a<0||a>=b.length){r.warn.add('Bad jump.');return true}const k=a+':'+stack.join();if(seen.has(k)){const s=seen.get(k);if(t>s)r.loop={start:s,end:t};return true}pc=a;return false};
  for(let step=0;step<200000&&t<24*4*800;step++){
    if(pc<0||pc>=b.length)break;
    if(!rep){const k=pc+':'+stack.join();if(!seen.has(k)&&b[pc]>=0x80)seen.set(k,t)}
    let c=b[pc];if(c<0x80){if(!rs){pc++;continue}c=rs}else{pc++;if(c>=0xBD)rs=c}
    if(c<=0xB0)t+=MP_LEN[c-0x80];
    else if(c>=0xCF){
      if(b[pc]<0x80){key=b[pc++];if(b[pc]<0x80){vel=b[pc++];if(c>0xCF&&b[pc]<0x80){const g=b[pc++];note(MP_LEN[c-0xCF]+g);continue}}}
      if(c===0xCF)open.push(note(-1));else note(MP_LEN[c-0xCF])}
    else if(c===0xCE){if(b[pc]<0x80)key=b[pc++];
      let i=-1;for(let j=open.length-1;j>=0;j--)if(open[j].key===key){i=j;break}
      if(i>=0){open[i].d=Math.max(1,t-open[i].t);open.splice(i,1)}}
    else if(c===0xB1||c===0xB6)break;
    else if(c===0xB2){if(goto(ptr()))break}
    else if(c===0xB3){const a=ptr();if(a<0||stack.length>2)break;stack.push(pc);pc=a}
    else if(c===0xB4){if(stack.length)pc=stack.pop()}
    else if(c===0xB5){const n=b[pc++],a=ptr();if(!n){if(goto(a))break}else if(++rep<n){pc=a}else rep=0}
    else if(c===0xB9){const op=b[pc];pc+=3;if(op>=6&&op<=17)pc+=4;r.warn.add('This song changes with the state of the game. One path is shown.')}
    else if(c===0xBA)pc++;
    else if(c===0xBB)tempos.push({t,bpm:b[pc++]*2});
    else if(c===0xBC)ksh=b[pc++]<<24>>24;
    else{const a=b[pc++];switch(c){
      case 0xBD:voice=a;break;case 0xBE:vol=a;break;case 0xBF:pan=a;break;
      case 0xC0:bend=a-64;bendEv();break;case 0xC1:bendr=a;break;case 0xC4:mod=a;break;case 0xC5:modt=a;break;
      case 0xC8:tune=a-64;break;case 0xC2:case 0xC3:break;case 0xCC:pc++;break;
      case 0xCD:pc+=a===1||a===0xD?4:a===0xC?2:a===0||a===3?0:1;break;
      default:r.warn.add('Unknown command.');}}
  }
  for(const n of open)n.d=Math.max(1,t-n.t);
  r.end=t;return r}

function mpVoice(b,vg,idx,key){ // resolve key splits and drum kits
  let o=vg+idx*12;if(o+12>b.length)return null;let t=b[o],rhythm=false;
  if(t===0x40){const g=rom(u32(b,o+4)),m=rom(u32(b,o+8));if(g<0||m<0)return null;o=g+b[m+key]*12;t=b[o]}
  else if(t===0x80){const g=rom(u32(b,o+4));if(g<0)return null;o=g+key*12;t=b[o];rhythm=true}
  if(o+12>b.length||t&0xC0)return null;
  return{o,type:t&7,fixed:!!(t&8),flags:t,base:b[o+1],pan:b[o+3],ptr:u32(b,o+4),adsr:[b[o+8],b[o+9],b[o+10],b[o+11]],rhythm}}
function mpSample(b,ptr){const o=rom(ptr);if(o<0||o+16>b.length)return null;const size=u32(b,o+12);
  if(!size||size>4e6||o+16+size/2>b.length)return null;
  const freq=u32(b,o+4)/1024,loop=b[o+3]&0xC0?u32(b,o+8):-1;let d;
  if(b[o]===1){ // Game Freak delta-compressed: 33-byte blocks of 64 samples
    const T=[0,1,4,9,16,25,36,49,-64,-49,-36,-25,-16,-9,-4,-1];d=new Int8Array(size);
    for(let i=0,p=o+16;i<size;p+=33){let v=b[p]<<24>>24;d[i++]=v;for(let j=1;j<64&&i<size;j++){const x=b[p+1+(j>>1)];v=(v+T[j&1?x&15:x>>4])<<24>>24;d[i++]=v}}
  }else d=new Int8Array(b.buffer,b.byteOffset+o+16,Math.min(size,b.length-o-16));
  return{freq,loop:loop>=0&&loop<size?loop:-1,data:d}}
const DRUM_OK=k=>k>=27&&k<=87;
function mpSong(b,e,name){
  const o=e.off,vg=rom(u32(b,o+4)),chs=[];for(let i=0;i<e.n;i++)chs.push(mpTrack(b,rom(u32(b,o+8+i*4))));
  const u=unify(chs),tempos=mergeTempos(chs.flatMap(c=>c.tempos)),warn=new Set(chs.flatMap(c=>[...c.warn]));
  if(!tempos.length||tempos[0].t>0)tempos.unshift({t:0,bpm:150});
  const insts=[],im=new Map(),tracks=[];
  chs.forEach((c,i)=>{
    const mel=[],dr=[],kinds={};
    for(const n of c.notes){const k=n.voice+':'+n.key;let x=im.get(k);
      if(x===undefined){const v=mpVoice(b,vg,n.voice,n.key);x=v?insts.push(v)-1:-1;im.set(k,x)}
      const v=insts[x];n.inst=x;if(v){const nm=v.type===0?'Sample':v.type<3?'Pulse':v.type===3?'Wave':'Noise';kinds[nm]=(kinds[nm]||0)+1}
      n.gain=n.vol/127;n.v=Math.max(1,Math.round(n.v*(.35+.65*n.vol/127)));
      if(v&&(v.rhythm||v.type===4)){n.drum=DRUM_OK(n.key)?n.key:v.type===4?(n.key>70?42:38):n.key<27?36:46;dr.push(n)}else mel.push(n)}
    const kind=Object.entries(kinds).sort((a,b)=>b[1]-a[1])[0];
    if(mel.length)tracks.push({name:'Track '+(i+1)+(kind?' · '+kind[0].toLowerCase():''),ch:'pcm',drum:false,notes:mel});
    if(dr.length)tracks.push({name:'Track '+(i+1)+' · drums',ch:'pcm',drum:true,notes:dr})});
  return{id:e.id,name,tpq:24,tempos,...u,warn:[...warn],kind:'gba',insts,tracks}}

/* ---------- open a ROM: returns the song list, decoding every song once so length and size are known ---------- */
function songSeconds(s,to=s.length){let sec=0;for(let i=0;i<s.tempos.length;i++){const a=s.tempos[i].t,z=Math.min(to,i+1<s.tempos.length?s.tempos[i+1].t:to);if(z>a)sec+=(z-a)/s.tpq*60/s.tempos[i].bpm}return sec}
function openRom(b){
  const id=identify(b);if(!id)return null;
  const res={...id,header:id.title,songs:[],engine:null,notes:[]};
  if(id.sys==='gb'){const k=crc32(b).toString(36),nm=Object.keys(GAMES_GB).find(n=>GAMES_GB[n].split(' ').includes(k));if(nm)res.title=nm,res.known=1;const g=detectGF(b);if(g){res.engine=g.engine;
      const T=id.title.replace(/[^A-Z ]/g,''),nm=g.gen===1?(/YELLOW/.test(T)?SONG_NAMES.Y:/RED|BLUE/.test(T)?SONG_NAMES.RB:{}):(/CRYSTAL/.test(T)||/^PM CRYSTAL/.test(T)?SONG_NAMES.C:/GLD|SLV|GOLD|SILVER/.test(T)?SONG_NAMES.GS:[]);
      for(const e of g.list){const s=gfSong(b,e.base,e.hdr,g.gen,e.id,nm[e.id]||null);if(s&&s.tracks.length&&s.length)res.songs.push(s)}}}
  if(id.sys==='gba'){const info=gbaInfo(id.code||'',b[0xBC]);const known=GAMES_GBA[(id.code||'').slice(0,3)];if(info.name||known)res.title=info.name||known,res.known=1;const g=detectMP2K(b,info.tab);if(g){res.engine=g.engine;res.how=g.how;const nm=info.titles;
      for(const e of g.list){let s;try{s=mpSong(b,e,nm[e.id]||null)}catch(x){res.notes.push('Song '+e.id+' could not be read.');continue}if(s.tracks.length&&s.length)res.songs.push(s)}}
    else{const other=[['$Id: Krawall','Krawall'],['GAX Sound Engine','GAX (Shin’en)'],['MusyX','MusyX']].find(([s])=>find(b,[...s].map(c=>c.charCodeAt(0)))>=0);res.other=other?other[1]:null}}
  res.songs.forEach((s,i)=>{s.secs=songSeconds(s);s.count=s.tracks.reduce((a,t)=>a+t.notes.length,0);s.named=!!s.name;s.name=s.name||'Song '+(typeof s.id==='number'?s.id:i+1);
    s.sfx=!s.named&&(s.secs<6||s.count<12||(id.sys==='gb'&&res.songs.some(x=>x.named)))});
  res.songs.sort((a,b)=>b.named-a.named); // titled songs first, both groups stay in game order
  return res}
