{
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),mmss=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const S={rom:null,res:null,song:null,E:null,view:'open',sel:new Set(),shown:[]};
let web=false,dl=null,sample=null,hosted=!!(window.claude&&window.claude.use);
const player=new Player(()=>bar());
const nap=()=>new Promise(r=>setTimeout(r,30));
function say(t){$('msg').firstElementChild.textContent=t;$('msg').hidden=!t}
$('msg').lastElementChild.onclick=()=>say('');
function show(v){S.view=v;$('nOpen').hidden=$('nSongs').hidden&&$('nScore').hidden;for(const[k,b]of[['Open','nOpen'],['Songs','nSongs'],['Score','nScore'],['Play','nPlay']]){const on=k.toLowerCase()===v;$('v'+k).hidden=!on;on?$(b).setAttribute('aria-current','page'):$(b).removeAttribute('aria-current')}
  if(v!=='play')emu.stop();else{player.playing&&player.pause();emu.go()}$('bar').hidden=!S.song||v==='play'||v==='open';scrollTo(0,0);if(v==='score'&&S.dirty)draw()}
$('nOpen').onclick=()=>show('open');$('nSongs').onclick=()=>show('songs');$('nScore').onclick=()=>show('score');$('nPlay').onclick=()=>show('play');

/* ---- files ---- */
async function save(name,data,type='application/octet-stream'){name=name.replace(/[^\p{L}\p{N} ._-]+/gu,'').trim()||'song';
  if(dl){try{await dl.save({filename:name,data:new Blob([data],{type})})}catch(e){say('The file was not saved.')}return}
  if(hosted){say('Saving files is not available in this view. Use the GitHub copy of Tabwerk.');return}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
const crcT=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^n>>>1:n>>>1;return n>>>0}),crc=b=>{let c=~0;for(const x of b)c=crcT[(c^x)&255]^c>>>8;return~c>>>0};
function zip(files){const P=[],C=[];let o=0;const e=new TextEncoder();for(const f of files){const n=e.encode(f.name),h=new DataView(new ArrayBuffer(46)),c=crc(f.data),w=(p)=>{h.setUint16(p,0x800,true);h.setUint32(p+8,c,true);h.setUint32(p+12,f.data.length,true);h.setUint32(p+16,f.data.length,true);h.setUint16(p+20,n.length,true)};
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);w(6);h.setUint16(12,0x21,true);P.push(new Uint8Array(h.buffer.slice(0,30)),n,f.data);
    const g=new DataView(new ArrayBuffer(46));g.setUint32(0,0x02014b50,true);g.setUint16(4,20,true);g.setUint16(6,20,true);g.setUint16(8,0x800,true);g.setUint16(14,0x21,true);g.setUint32(16,c,true);g.setUint32(20,f.data.length,true);g.setUint32(24,f.data.length,true);g.setUint16(28,n.length,true);g.setUint32(42,o,true);C.push(new Uint8Array(g.buffer),n);o+=30+n.length+f.data.length}
  const cs=C.reduce((a,x)=>a+x.length,0),z=new DataView(new ArrayBuffer(22));z.setUint32(0,0x06054b50,true);z.setUint16(8,files.length,true);z.setUint16(10,files.length,true);z.setUint32(12,cs,true);z.setUint32(16,o,true);return new Blob([...P,...C,z.buffer])}
async function unzip(b){let e=b.length-22;while(e>=0&&u32(b,e)!==0x06054b50)e--;if(e<0)return null;let o=u32(b,e+16),best=null;for(let n=u16(b,e+10);n--;){const nm=new TextDecoder().decode(b.subarray(o+46,o+46+u16(b,o+28)));if(!best&&/\.(gbc?|gba|gbs|midi?)$/i.test(nm))best={nm,m:u16(b,o+10),cs:u32(b,o+20),off:u32(b,o+42)};o+=46+u16(b,o+28)+u16(b,o+30)+u16(b,o+32)}
  if(!best)return null;const h=best.off,s=h+30+u16(b,h+26)+u16(b,h+28),d=b.slice(s,s+best.cs);return{name:best.nm,data:best.m?new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()):d}}
async function open(file){say('');try{let b=new Uint8Array(await file.arrayBuffer()),name=file.name;
    if(b[0]===0x50&&b[1]===0x4B&&!/\.(mxl|gp)$/i.test(name)){const z=await unzip(b);if(!z){if(!/zip$/i.test(name))return await music(b,name);throw Error('No game or MIDI file was found inside this .zip.')}b=z.data;name=z.name}
    $('cart').querySelector('strong').textContent='Reading '+name.slice(0,40);await nap();
    const base=name.replace(/\.[^.]+$/,'');
    if(/\.(pdf|png|jpe?g|webp)$/i.test(name))throw Error(!$('photoL').hidden&&!/pdf$/i.test(name)?'Use “Read a photo of sheet music” for pictures.':'Pictures and PDFs have to be turned into MusicXML first. Audiveris (free, on a computer) does this. Then open the MusicXML file here.');
    if(ascii(b,0,4)==='MThd'){pick(readMidi(b,base),true);return}
    const r=openRom(b);if(!r)return await music(b,name);
    S.rom=b;S.res=r;S.file=base;S.sel.clear();S.nk2='tw-names:'+(r.sys==='gba'?r.code:r.header+'-'+crc(b.subarray(r.sys==='gb'?0x134:0,r.sys==='gb'?0x150:0x70)));S.ost=[];if(r.sys==='gbs')r.songs=Array.from({length:r.count},(_,i)=>({id:i,name:'Song '+(i+1),lazy:1}));
    applyNames();emu.close();$('nPlay').hidden=r.sys!=='gb';$('nSongs').hidden=false;list();show('songs');autoLook()}
  catch(e){console.error(e);say(e.message||'This file could not be read.')}finally{$('cart').querySelector('strong').textContent='Open a game or music file'}}
async function music(b,name){let sc;try{sc=alphaTab.importer.ScoreLoader.loadScoreFromBytes(b,new alphaTab.Settings())}catch(e){throw Error('Tabwerk does not recognise this file. It opens .gb, .gbc, .gba, .gbs, MIDI, MusicXML and Guitar Pro.')}pick(fromAlphaScore(sc,name.replace(/\.[^.]+$/,'')),true)}
$('file').onchange=e=>{const f=e.target.files[0];if(f)open(f);e.target.value=''};
for(const t of['dragover','dragleave','drop'])addEventListener(t,e=>{e.preventDefault();$('cart').classList.toggle('over',t==='dragover');if(t==='drop'&&e.dataTransfer.files[0]){show('open');open(e.dataTransfer.files[0])}});

/* ---- song list ---- */
function list(){const r=S.res;$('gTitle').textContent=r.title;const mus=r.songs.filter(s=>!s.sfx),sys={gb:r.cgb?'Game Boy Color':'Game Boy',gba:'Game Boy Advance',gbs:'Game Boy sound file'}[r.sys];
  $('gInfo').textContent=sys+(r.engine?', '+r.engine+' music engine. ':'. ')+(r.songs.length?mus.length+(mus.length===1?' song':' songs')+(r.songs.length>mus.length?' and '+(r.songs.length-mus.length)+' sound effects':''):'');
  const n=$('gNote');n.hidden=true;n.innerHTML='';
  if(r.sys==='gb'){n.hidden=false;n.innerHTML=r.engine?'<p>To capture something that is not in the list, play the game and record it.</p>':'<p><b>Tabwerk cannot read this game’s music format directly, but it can listen.</b> Play the game here and record any song, or let Tabwerk run the opening minutes by itself.</p>';
    const d=document.createElement('div');d.className='row';d.innerHTML='<button '+(r.engine?'':'class="main"')+'>Play the game</button><button>Listen for me</button>';d.children[0].onclick=()=>show('play');d.children[1].onclick=()=>autoListen();n.append(d)}
  else if(r.sys==='gba'&&!r.engine){n.hidden=false;n.innerHTML='<p><b>No readable songs were found.</b> '+(r.other?'This game uses the '+esc(r.other)+' engine, which Tabwerk cannot read yet.':'This game does not use the common Nintendo music engine.')+' Game Boy Advance games mix their music in software, so recording the sound chip does not recover the notes.</p>'}
  else if(r.sys==='gbs'){n.hidden=false;n.innerHTML='<p>Each song is played inside the emulator and written down when you open it.</p>'}
  else if(r.how==='table scan'){n.hidden=false;n.innerHTML='<p>The song table was found by its shape, not by the engine code. Some entries may not be music.</p>'}
  if(r.notes.length){n.hidden=false;const p=document.createElement('p');p.textContent=r.notes.slice(0,6).join(' ');n.append(p)}
  $('gTools').hidden=r.songs.length<2;titles();rows()}
function rows(){const q=$('find').value.trim().toLowerCase(),r=S.res;S.shown=r.songs.filter(s=>(!s.sfx||$('sfx').checked)&&(!q||s.name.toLowerCase().includes(q)));
  $('list').hidden=!S.shown.length;$('list').innerHTML=S.shown.map((s,i)=>row(s,i,r.sys!=='gbs')).join('');bulk();mark()}
const row=(s,i,box)=>`<div class="song" data-i="${i}"><button class="pl" aria-label="Play ${esc(s.name)}">▶</button><button class="nm">${esc(s.name)}<small>${s.lazy?'Tap to listen and write down':mmss(s.secs)+(s.loop?', loops':'')+', '+s.tracks.length+(s.tracks.length===1?' channel':' channels')+(s.heard?', recorded':'')+(s.web?', title from the web':'')+(s.named&&!s.heard&&typeof s.id==='number'?', number '+s.id:'')}</small></button><span></span>${box?`<input type="checkbox" aria-label="Select ${esc(s.name)}" ${S.sel.has(s)?'checked':''}>`:'<span></span>'}</div>`;
function mark(){document.querySelectorAll('#list .song').forEach(d=>{const on=S.shown[+d.dataset.i]===S.song;d.classList.toggle('on',on);d.firstElementChild.textContent=on&&player.playing?'❚❚':'▶'})}
function bulk(){$('bulk').hidden=!S.shown.length||S.res.sys==='gbs';$('zipMidi').textContent=S.sel.size?'Save '+S.sel.size+' as MIDI':'Save selected as MIDI';$('zipMidi').disabled=!S.sel.size}
$('find').oninput=rows;$('sfx').onchange=rows;
$('list').onclick=async e=>{const d=e.target.closest('.song');if(!d)return;let s=S.shown[+d.dataset.i];if(e.target.type==='checkbox'){e.target.checked?S.sel.add(s):S.sel.delete(s);bulk();return}
  const btn=e.target.closest('button');if(!btn)return;if(s.lazy){s=await lazy(s,+d.dataset.i);if(!s)return}
  if(btn.className==='pl'){if(S.song===s&&player.playing)player.pause();else{if(S.song!==s)pick(s);player.play()}}else pick(s,true)};
async function lazy(s){say('Listening to '+s.name+'. This takes a few seconds.');await nap();const r=gbsRecord(S.rom,s.id,60*150),n=logToSong(r.log,r.fps,s.name,s.id);if(n&&s.base!==undefined){n.base=s.base;n.web=s.web}if(!n){say(s.name+' has no music in it.');return null}say('');n.named=true;const k=S.res.songs.indexOf(s);S.res.songs[k]=n;rows();return n}
$('selAll').onclick=()=>{const all=S.shown.every(s=>S.sel.has(s));for(const s of S.shown)all?S.sel.delete(s):S.sel.add(s);rows()};
$('zipMidi').onclick=async()=>{const f=[...S.sel].map((s,i)=>({name:String(i+1).padStart(2,'0')+' '+s.name.replace(/[^\p{L}\p{N} _-]+/gu,'')+'.mid',data:writeMidi(s)}));if(f.length===1)return save(f[0].name,f[0].data,'audio/midi');save(S.res.title+' MIDI.zip',zip(f),'application/zip')};

/* ---- song titles: built in, pasted, looked up on the web, or typed by hand ---- */
const mine=()=>{try{return JSON.parse(localStorage.getItem(S.nk2))||{}}catch(e){return{}}},keep=o=>{try{localStorage.setItem(S.nk2,JSON.stringify(o))}catch(e){say('This browser would not store the titles, so they last until you close Tabwerk.')}};
function setName(s,n,web){if(s.base===undefined){s.base=s.name;s.baseNamed=s.named}s.name=n;s.named=true;s.web=web;s.sfx=false}
function applyNames(){const m=mine();for(const s of S.res.songs)if(m[s.id])setName(s,m[s.id].n,m[s.id].w)}
function titles(){const r=S.res,own=r.songs.filter(s=>!s.heard),n=own.filter(s=>s.named&&!s.lazy).length;$('nmBox').hidden=!own.length;if(!own.length)return;
  $('nmSrc').textContent=n?n+' of '+own.length+' songs have titles. ROMs do not store titles, so these come from lists made by hand. The rest show their song number.':'ROMs do not store song titles, and this game is not in Tabwerk’s built-in list. '+(canLook()?'Tabwerk can search the web for them by the game’s name. ':'')+'You can also paste a list, or rename a song from its Score page.';
  $('nmBox').open=!n;$('nmWeb').hidden=!canLook();$('nmAutoL').hidden=!canLook();$('nmUndo').hidden=!own.some(s=>s.web);$('nmOut').hidden=true;$('nmLink').href='https://www.google.com/search?q='+encodeURIComponent('"'+r.title.replace(/ \(.*\)$/,'')+'" '+(r.sys==='gba'?'GBA ':'Game Boy ')+'song ID list sound test track numbers')}
$('nmUse').onclick=()=>{const m=mine(),by=new Map(S.res.songs.filter(s=>!s.heard).map(s=>[String(s.id),s]));let n=0,miss=0;for(const l of $('nmText').value.split('\n')){const x=/^\s*#?(0x[0-9a-f]+|\d+(?::\d+)?)\s*[-.:=)\t ]\s*(.+?)\s*$/i.exec(l);if(!x)continue;const k=/^0x/i.test(x[1])?String(parseInt(x[1],16)):x[1].includes(':')?x[1]:String(+x[1]),s=by.get(k)||(S.res.sys==='gbs'&&by.get(String(k-1)));if(!s){miss++;continue}m[s.id]={n:x[2].slice(0,90)};setName(s,m[s.id].n);n++}
  if(n)keep(m);list();$('nmBox').open=!n;say(n?n+(n===1?' title':' titles')+' added.'+(miss?' '+miss+(miss===1?' line has':' lines have')+' a number this game does not use.':''):'No titles were found. Start each line with the song number, then the title.')};
$('nmUndo').onclick=()=>{const m=mine();for(const s of S.res.songs)if(s.web){delete m[s.id];if(s.base!==undefined){s.name=s.base;s.named=s.baseNamed}s.web=0}keep(m);list()};
const autoOn=()=>{try{return localStorage.getItem('tw-auto')!=='0'}catch(e){return true}},tried=v=>{const k='tw-tried:'+S.nk2;try{return v?localStorage.setItem(k,v):localStorage.getItem(k)}catch(e){}};
const canLook=()=>S.res&&S.res.sys!=='gb'&&(hosted?web:S.res.sys==='gba');
$('nmAuto').checked=autoOn();$('nmAuto').onchange=e=>{try{localStorage.setItem('tw-auto',e.target.checked?'1':'0')}catch(x){}if(e.target.checked)autoLook()};
function autoLook(){ // search once per game when most of its songs have no title
  const r=S.res;if(!r||S.looking||!canLook()||!autoOn()||tried()||!r.known&&r.sys!=='gbs')return;const own=r.songs.filter(s=>!s.heard&&!s.sfx),un=own.filter(s=>!s.named||s.lazy);if(own.length&&un.length>own.length*.6)look(true)}
$('nmWeb').onclick=()=>look(false);
async function look(auto){const r=S.res,b=$('nmWeb'),out=$('nmOut'),key=S.nk2,need=r.songs.filter(s=>!s.heard&&!s.sfx&&(!s.named||s.lazy));if(S.looking)return;S.looking=true;b.disabled=true;b.textContent='Searching';$('nmBox').open=true;
  const step=t=>{if(S.res===r){out.hidden=false;out.textContent=t+'…'}};step('Searching for '+r.title+' song titles');
  try{let found=[],src=[],ost=[];
    if(hosted){const j=await sample.json('Find song titles for the video game "'+r.title+'" ('+(r.sys==='gba'?'Game Boy Advance, game code '+r.code:r.sys==='gbs'?'Game Boy, GBS sound file':'Game Boy')+'). Search the web for (1) a published list that ties the game’s INTERNAL song numbers to titles (sound test, modding wiki, Sappy or GSF song list, disassembly constants), and (2) the soundtrack track list. Internal song numbers in this ROM, with length in seconds: '+need.slice(0,250).map(s=>s.id+(s.secs?' ('+Math.round(s.secs)+'s)':'')).join(', ')+'. Only put a song in "numbered" if a page you found states that number for that title. Never match soundtrack order to song numbers and never guess. Answer with JSON only: {"numbered":[{"id":number,"title":string}],"soundtrack":[titles],"sources":[urls you used]}',{webSearch:true,modelTier:'default'});
      found=(Array.isArray(j.numbered)?j.numbered:[]).filter(x=>x&&typeof x.title==='string').map(x=>[String(x.id),x.title]);ost=(Array.isArray(j.soundtrack)?j.soundtrack:[]).filter(x=>typeof x==='string').map(x=>x.slice(0,90)).slice(0,300);src=Array.isArray(j.sources)?j.sources:[]}
    else{const g=await githubTitles(r.title,new Set(r.songs.map(s=>s.id)),step);if(g){found=Object.entries(g.titles);src=[g.url]}}
    if(S.res!==r)return;tried('1');const by=new Map((hosted?need:r.songs.filter(s=>!s.heard&&!s.named)).map(s=>[String(s.id),s])),m=mine();let n=0;
    for(const[i,x]of found){const s=by.get(i),t=x.trim().slice(0,90);if(s&&t){m[s.id]={n:t,w:1};setName(s,t,1);n++}}if(n)keep(m);
    S.ost=ost;$('ost').innerHTML=ost.map(x=>'<option value="'+esc(x)+'">').join('');list();$('nmBox').open=true;out.hidden=false;
    out.innerHTML='<p>'+(n?n+(n===1?' title':' titles')+' found with matching song numbers. They are marked “from the web”, so listen before you trust them.':'No page was found that lists the song numbers of '+esc(r.title)+'.')+(ost.length?' The soundtrack has '+ost.length+' titles. They have no song numbers, so Tabwerk suggests them when you rename a song on its Score page.':'')+'</p>'+src.filter(u=>/^https:\/\//.test(u)).slice(0,5).map(u=>'<a target="_blank" rel="noopener" href="'+esc(u)+'">'+esc(u.slice(8,70))+'</a>').join('<br>')}
  catch(e){console.error(e);if(S.res===r){out.hidden=false;out.textContent=e&&e.code==='rate_limited'?'Too many lookups for now. Try again in an hour.':e&&e.code==='not_granted'?'The search needs your permission. Tap the button to be asked again.':navigator.onLine===false?'You are offline, so titles could not be looked up.':'The lookup did not finish. Try again, or paste a list.';if(e&&e.code==='not_granted')tried('1')}}
  finally{S.looking=false;b.disabled=false;b.textContent='Look up titles on the web';if(S.nk2!==key)autoLook()}}

/* ---- one song ---- */
function pick(s,go){if(player.playing)player.pause();S.song=s;if(S.rom&&s.insts)prepareInsts(s,S.rom);S.dirty=true;S.E=null;player.cur=0;$('nScore').hidden=false;$('title').value=s.name;
$('oMode').innerHTML='<option value="whole">Whole song</option><option value="lead">Lead melody</option><option value="solo">Solo guitar</option><option value="band">Guitar band</option>';S.parts=s.parts||(s.parts=s.tracks.map(()=>'score'));$('comb').checked=!!s.combine;$('fing').checked=!!s.showF;$('oLev').value=s.level||2;S.role=rankTracks(s);
  player.mix&&player.mix.muted.clear();chips();sound(false);mark();if(go)show('score');else $('bar').hidden=false}
function chips(){const s=S.song,w=$('oMode').value==='whole',m=player.mix?player.mix.muted:new Set();
  $('partsHelp').textContent=w?'The whole song is written as sheet music. Choose the parts you want tabbed.':'This arrangement picks its own channels. Choose “Whole song” to decide part by part.';
  $('chips').innerHTML=s.tracks.map((t,i)=>{const p=t.notes.map(n=>n.p),[nm,kd]=t.name.split(' · '),hint=t.drum?t.notes.length+' hits':t===S.role.lead?'Likely melody':t===S.role.bass?'Likely bass':'Harmony',v=S.parts[i];
    return`<div class="part${w?'':' fix'}${w&&/guitar|bass/.test(v)?' tab':''}" data-t="${i}"><div><b>${esc(nm)}${kd&&t.drum?' drums':''}</b><small>${hint}${t.drum?'':'<br>'+pname(Math.min(...p))+' to '+pname(Math.max(...p))}</small></div>${w?`<select id="part${i}" aria-label="How to write ${esc(t.name)}">${(t.drum?[['score','Sheet music'],['hide','Leave out']]:[['score','Sheet music'],['guitar','Guitar tab'],['bass','Bass tab'],['hide','Leave out']]).map(([a,b])=>`<option value="${a}" ${a===v?'selected':''}>${b}</option>`).join('')}</select>`:''}<button aria-pressed="${!m.has(i)}" aria-label="Sound of ${esc(t.name)}">${m.has(i)?'Muted':'Sound'}</button></div>`}).join('');
  $('quick').hidden=!w;hand();
  $('combL').hidden=!w||S.parts.filter(x=>x==='guitar').length<2;
  $('facts').textContent=[mmss(s.secs)+(s.loop?' with one repeat point':''),s.count+' notes',Math.round(s.tempos[0].bpm)+' beats per minute',s.warn.join(' ')].filter(Boolean).join('. ')}
$('chips').onclick=e=>{const b=e.target.closest('button');if(!b)return;player.ctx();const i=+b.closest('.part').dataset.t,m=player.mix.muted;m.has(i)?m.delete(i):m.add(i);b.setAttribute('aria-pressed',!m.has(i));b.textContent=m.has(i)?'Muted':'Sound';player.refresh()};
$('chips').onchange=e=>{const d=e.target.closest('.part'),i=+d.dataset.t;S.parts[i]=e.target.value;d.classList.toggle('tab',/guitar|bass/.test(e.target.value));$('combL').hidden=S.parts.filter(x=>x==='guitar').length<2;hand();draw()};
const tabbed=()=>$('oMode').value!=='whole'||S.parts.some((x,i)=>/guitar|bass/.test(x)&&!S.song.tracks[i].drum);
const merged=()=>$('oMode').value==='solo'||$('oMode').value==='whole'&&$('comb').checked&&S.parts.filter((x,i)=>x==='guitar'&&!S.song.tracks[i].drum).length>1;
function hand(){const s=S.song,on=!!s.opt,ok=tabbed(),mg=merged(),other=!mg||$('oMode').value==='whole'&&S.parts.includes('bass');$('levL').hidden=!mg;$('optB').hidden=!other;$('optB').disabled=!ok;$('optB').setAttribute('aria-pressed',on);$('optB').textContent=on?'Undo optimizing':'Optimize fingering';$('optB').classList.toggle('main',!on);$('fingL').hidden=!ok||!on&&!mg;$('optS').hidden=true;
  $('optT').textContent=!ok?'Tab at least one part first.':mg?'The combined part is arranged so one hand can play it: the full melody, then as much bass and harmony as fits.':on?'':'Finds the frets that need the fewest and shortest hand moves at this tempo.'}
$('optB').onclick=()=>{S.song.opt=!S.song.opt;hand();draw()};$('fing').onchange=e=>{S.song.showF=e.target.checked;draw()};$('oLev').onchange=e=>{S.song.level=+e.target.value;draw()};
const setAll=(f,c)=>{S.song.tracks.forEach((t,i)=>S.parts[i]=t.drum?'score':f(t));S.song.combine=c;$('comb').checked=c;chips();draw()};
$('qAll').onclick=()=>setAll(t=>t===S.role.bass?'bass':'guitar',false);$('qOne').onclick=()=>setAll(()=>'guitar',true);$('qNone').onclick=()=>setAll(()=>'score',false);
async function suggest(job){ // would a capo or Drop D make the optimized fingering clearly easier?
  const s=S.song,E=S.E,o=opts();$('optS').hidden=true;if(!s.opt&&!merged()||!E.parts.some(p=>p.opt&&!/bass/.test(p.tun)))return;let best=null;const mv=e=>e.parts.reduce((a,p)=>a+(p.opt?p.opt.after.moves:0),0);
  for(const alt of[...[1,2,3,4,5].filter(c=>c!==o.capo).map(c=>({capo:c,t:'a capo on fret '+c})),...(o.tuning==='standard'?[{tuning:'dropd',t:'Drop D tuning'}]:[]),...(o.capo?[{capo:0,t:'no capo'}]:[])]){await nap();if(job!==S.job)return;let e;try{e=engrave(s,{...o,...alt})}catch(x){continue}if(!best||e.score<best.e.score)best={alt,e}}
  if(!best||best.e.score>E.score*.8||E.score-best.e.score<.1)return;const a=mv(E),b=mv(best.e);$('optS').textContent='Use '+best.alt.t+(b<a?' ('+b+(b===1?' hand move':' hand moves')+' instead of '+a+')':' (easier shapes)');$('optS').hidden=false;
  $('optS').onclick=()=>{if(best.alt.capo!=null)$('oCapo').value=best.alt.capo;if(best.alt.tuning)$('oTun').value=best.alt.tuning;draw()}}
$('comb').onchange=e=>{S.song.combine=e.target.checked;hand();draw()};
const opts=()=>{const m=$('oMode').value;return{mode:m,parts:S.parts,combine:$('comb').checked,optimize:!!S.song.opt,fingers:$('fing').checked,level:+$('oLev').value,tuning:$('oTun').value,capo:+$('oCapo').value,maxFret:+$('oFret').value,transpose:+$('oTr').value,octave:$('oOct').value==='auto'?'auto':+$('oOct').value,scale:$('oScale').value==='auto'?'auto':+$('oScale').value,meter:$('oMeter').value?$('oMeter').value.split('/').map(Number):null,sub:S.res&&S.res.songs.includes(S.song)?S.res.title:''}};
function sound(keep=true){const s=S.song;if(!s)return;const w=$('sound').value;if(w!=='game'&&!S.E)try{S.E=engrave(s,opts())}catch(e){}
  player.load(s,[...(w!=='part'?gameEvents(s):[]),...(w!=='game'&&S.E?partEvents(S.E,s):[])],keep);bar()}
let api=null,beats=[];
async function draw(){S.dirty=false;const s=S.song,job=S.job=(S.job||0)+1;$('wait').hidden=false;$('wait').textContent='Writing the score';$('cur').hidden=true;await nap();if(job!==S.job)return;
  try{S.E=engrave(s,opts());$('info').innerHTML=S.E.info.map(x=>'<li>'+esc(x)+'</li>').join('');const st=new alphaTab.Settings();const imp=new alphaTab.importer.AlphaTexImporter();const only=$('oView').value==='tab'&&S.E.parts.some(p=>!p.plain&&!p.drum);if(only)S.E.parts=S.E.parts.filter(p=>!p.plain&&!p.drum);imp.initFromString(toTex(S.E,$('oView').value==='tab'?'both':$('oView').value),st);S.sc=imp.readScore();const sc=innerWidth<600?(S.E.parts.length>3?.64:.72):S.E.parts.length>5?.8:1;
    if(!api){api=new alphaTab.AlphaTabApi($('at'),{core:{includeNoteBounds:true,smuflFontSources:new Map([[alphaTab.FontFileFormat.Woff2,new URL('Bravura.woff2',location.href).href]]),useWorkers:false,enableLazyLoading:false,engine:'svg'},player:{playerMode:0,enablePlayer:false},notation:{fingeringMode:2,elements:new Map([[alphaTab.NotationElement.TrackNames,false]])},display:{scale:sc,layoutMode:0,stretchForce:.8,padding:[30,14,10,14],resources:{secondaryGlyphColor:'#333333',barNumberColor:'#a0174f'}}});
      api.postRenderFinished.on(()=>{$('wait').hidden=true;index()});api.error.on(e=>{$('wait').hidden=false;$('wait').textContent='The score could not be drawn.';console.error(e)});}
    if(api.settings.display.scale!==sc){api.settings.display.scale=sc;api.updateSettings()}
    api.renderScore(S.sc,S.sc.tracks.map((_,i)=>i));legend();neck();tick(true);if($('sound').value!=='game')sound();suggest(job)}
  catch(e){console.error(e);$('wait').textContent='This arrangement could not be written. Try another part.'}}
const tickSec=t=>songSeconds(S.song,t),secTick=x=>{const s=S.song;let acc=0;for(let i=0;i<s.tempos.length;i++){const a=s.tempos[i],k=60/a.bpm/s.tpq,z=s.tempos[i+1],d=z?(z.t-a.t)*k:1e9;if(x<acc+d)return a.t+(x-acc)/k;acc+=d}return 0};
const FC=['#dfe3ea','#a9cdff','#a8e6a1','#dcb8ff','#ffb0c0'];
function paint(){ // which finger to use is a colour behind the fret, so there is only ever one number to read
  $('hl').classList.toggle('col',S.E.fingers);  $('tint').innerHTML=S.E.fingers?S.spots.filter(q=>q.tab&&q.n.fg).map(q=>`<i style="left:${q.x-3}px;top:${q.y-1}px;width:${q.w+6}px;height:${q.h+2}px;background:${FC[q.n.fg]}"></i>`).join(''):''}
const LET=m=>PN[m%12],short=p=>{const w=(p.arr?'Gtr':p.name).replace(/[(,].*/,'').trim().split(/[ ·]+/);return w[0].slice(0,w.length>1?1:4)+(w.slice(1).find(x=>/^\d+$/.test(x))||'')};
function index(){ // where every beat and note sits on the page
  beats=[];S.spots=[];S.rows=[];$('lab').innerHTML='';const L=api.renderer.boundsLookup||api.boundsLookup;if(!L||!S.E)return;const at=new Map();let lab='';
  for(const sy of L.staffSystems){const row={y:sy.visualBounds.y,h:sy.visualBounds.h,staves:[]};S.rows.push(row);sy.bars.forEach((mb,mi)=>{const count={};
      for(const bb of mb.bars){const b0=bb.beats[0]&&bb.beats[0].beat;if(!b0)continue;const bar=b0.voice.bar,pi=bar.staff.track.index,p=S.E.parts[pi],nth=count[pi]=(count[pi]||0)+1,tabS=!p.plain&&!p.drum&&nth===2,v=bb.visualBounds,ub=S.E.bars[bar.index].u;
        if(!mi){row.staves.push({pi,y:v.y,h:v.h});if(nth===1)lab+=`<span class="nm" style="right:${-v.x+5}px;top:${v.y+v.h/2-6}px">${esc(short(p))}</span>`;if(tabS){const N=p.tuning.length,g=v.h/(N-1),fs=Math.min(11,g*1.06);p.tuning.forEach((t,k)=>lab+=`<span style="left:${v.x-fs*2.1}px;top:${v.y+g*k-fs/2}px;font-size:${fs}px;line-height:${fs}px">${LET(t)}</span>`)}}
        for(const x of bb.beats){const b=x.beat;if(b.isEmpty)continue;const u=ub+b.displayStart/40,pc=p.bars[bar.index][b.voice.index]&&p.bars[bar.index][b.voice.index][b.index];
          if(nth===1){const k=Math.round(u*10);if(!at.has(k)){const o={u,x:x.visualBounds.x,y:row.y,h:row.h,r:v.x+v.w,row:S.rows.length-1};at.set(k,o);beats.push(o)}}
          if(pc&&pc.ev)for(const n of x.notes||[]){const q=n.noteHeadBounds,m=p.drum?pc.ev.notes[Math.min(pc.ev.notes.length-1,n.note.index)]:pc.ev.notes.find(z=>p.plain?z.p===n.note.realValue:p.tuning.length-z.s===n.note.string);
            if(m)S.spots.push({u,e:u+pc.d,x:q.x,y:q.y,w:q.w,h:q.h,tab:tabS,pi,n:m,ev:pc.ev})}}}})}
  $('lab').innerHTML=lab;beats.sort((a,b)=>a.u-b.u);S.spots.sort((a,b)=>a.u-b.u);paint();const a=$('at');for(const i of['lab','hl','tint'])$(i).style.cssText=`left:${a.offsetLeft}px;top:${a.offsetTop}px`;S.hk='';S.cx='';tip(null);tick(true)}
const ownerOf=n=>S.song.tracks.findIndex(t=>t.notes.includes(n.src));
/* tap a note to see what it is */
const FN=['open string','index finger','middle finger','ring finger','pinky'];
function tip(sp){const t=$('tip');S.tip=sp;document.querySelectorAll('#hl .own,#hl .sel').forEach(x=>x.remove());if(!sp){t.hidden=true;return}
  const p=S.E.parts[sp.pi],n=sp.n,i=ownerOf(n),tr=S.song.tracks[i],m=player.mix?player.mix.muted:new Set(),solo=i>=0&&S.song.tracks.length>1&&S.song.tracks.every((_,k)=>(k===i)!==m.has(k)),z=spell(n.p||60,S.E.key),
    role=!tr||tr.drum?'':tr===S.role.lead?', likely melody':tr===S.role.bass?', likely bass':', harmony',other=p.solo||p.name.replace(/ \(.*/,'')!==(tr&&tr.name);
  t.innerHTML=`<b>${esc(tr?tr.name:p.name)}<span>${role}</span></b>${other?`<div>Written in the ${esc(p.name)} part</div>`:''}<div>${p.drum?'Drum hit':'Note '+z.step+(z.alter>0?'♯':z.alter<0?'♭':'')+z.oct}${p.plain||p.drum?'':`. ${n.f?'Fret '+n.f:'Open'} on the ${stringName(p,n.s)} string${S.E.fingers&&n.fg?', '+FN[n.fg]:''}`}</div><div class="row"><button data-a="from">Play from here</button>${i>=0&&S.song.tracks.length>1?`<button data-a="solo">${solo?'Hear all tracks':'Hear only this track'}</button>`:''}</div>`;
  t.dataset.i=i;t.dataset.solo=solo?1:'';t.hidden=false;const a=$('at'),W=$('paper').clientWidth,w=t.offsetWidth;t.style.left=Math.max(6,Math.min(W-w-6,a.offsetLeft+sp.x+sp.w/2-w/2))+'px';t.style.top=a.offsetTop+sp.y+sp.h+10+'px';
  let h='';S.rows.forEach(r=>r.staves.filter(x=>x.pi===sp.pi).forEach(x=>h+=`<i class="own" style="left:4px;width:${a.clientWidth-8}px;top:${x.y-6}px;height:${x.h+12}px"></i>`));$('hl').insertAdjacentHTML('afterbegin',h+`<i class="sel" style="left:${sp.x-4}px;top:${sp.y-4}px;width:${sp.w+8}px;height:${sp.h+8}px"></i>`);
  if(!p.plain&&!p.drum&&S.np!==sp.pi){S.np=sp.pi;neck();tick(true)}}
const stringName=(p,s)=>{const l=LET(p.tuning[s]),same=p.tuning.filter(x=>LET(x)===l);return same.length<2?l:(p.tuning[s]===Math.max(...same)?'high ':p.tuning[s]===Math.min(...same)?'low ':'middle ')+l};
$('paper').onclick=e=>{const t=e.target.closest('#tip');if(t){const a=e.target.dataset.a;if(a==='from'){player.seek(tickSec(S.tip.u/S.E.k));if(!player.playing)player.play();tip(null)}
    if(a==='solo'){player.ctx();const i=+t.dataset.i,m=player.mix.muted,was=t.dataset.solo;m.clear();if(!was)S.song.tracks.forEach((_,k)=>k!==i&&m.add(k));chips();player.refresh();tip(S.tip)}return}
  if(!S.spots||!$('wait').hidden)return;const r=$('at').getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let b=null,d=14;for(const s of S.spots){const q=Math.hypot(Math.max(s.x-x,0,x-s.x-s.w),Math.max(s.y-y,0,y-s.y-s.h))+Math.hypot(s.x+s.w/2-x,s.y+s.h/2-y)*.05;if(q<d){d=q;b=s}}
  if(b)return tip(b);if(S.tip)return tip(null);let best=null,bd=1e9;for(const q of beats)if(y>=q.y-8&&y<=q.y+q.h+8&&Math.abs(q.x-x)<bd){bd=Math.abs(q.x-x);best=q}if(best)player.seek(tickSec(best.u/S.E.k))};
function neck(){const tb=S.E.parts.map((p,i)=>i).filter(i=>!S.E.parts[i].drum&&!S.E.parts[i].plain);if(!tb.includes(S.np))S.np=tb[0];const p=S.E.parts[S.np];$('neckBox').hidden=!p;if(!p)return;
  $('neckT').textContent=p.name;const N=p.tuning.length,F=+$('oFret').value-p.capo,W=780,H=24*N+24,X=56,x=f=>f?X+(W-X-8)*(f-.5)/F:41;S.nx=x;S.nw=(W-X-8)/F;
  let g='';for(let f=0;f<=F;f++)g+=`<rect x="${X+(W-X-8)*f/F-(f?1:4)}" y="8" width="${f?2:6}" height="${24*N-6}" fill="${f?'#b9a999':'#f2ead9'}"/>`;for(let f=1;f<=F;f++){if([3,5,7,9,12,15,17,19,21].includes(f))g+=`<circle cx="${x(f)}" cy="${24*N/2+5}" r="5" fill="#ffffff30"/>`;g+=`<text x="${x(f)}" y="${H-3}" font-size="13" fill="#e8dccb" text-anchor="middle">${f}</text>`}
  for(let i=0;i<N;i++)g+=`<text x="14" y="${22+24*i}" font-size="16" font-weight="800" fill="#fff" text-anchor="middle">${LET(p.tuning[i])}</text><rect x="28" y="${16+24*i}" width="${W-28}" height="${1+i*.45}" fill="#e6dccb"/>`;$('neck').innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fretboard">${g}<g id="dots"></g></svg>`;S.nk=null}
const shut=v=>{$('neckBox').classList.toggle('shut',v);$('neckB').textContent=v?'Show fretboard':'Hide fretboard';$('neckB').setAttribute('aria-expanded',!v)};
try{shut(localStorage.getItem('tw-neck')==='0')}catch(e){}$('neckB').onclick=()=>{const v=!$('neckBox').classList.contains('shut');shut(v);try{localStorage.setItem('tw-neck',v?'0':'1')}catch(e){}};
function legend(){const E=S.E,p=E.parts.find(p=>!p.plain&&!p.drum),l=$('key');l.hidden=!p;if(!p)return;const names=p.tuning.slice().reverse().map(LET).join(' ');
  l.innerHTML=`<span><b class="fr">7</b> A number on a line is the fret to press. 0 is the open string.</span>${E.fingers?'<span>Colors show the finger: '+['index','middle','ring','pinky'].map((x,i)=>`<b class="fi" style="background:${FC[i+1]}">${x}</b>`).join(' ')+'</span>':''}<span><b class="nw"${E.fingers?' style="background:#fff;box-shadow:0 0 0 2.5px #f2a900"':''}>7</b> ${E.fingers?'A yellow ring':'Yellow'} is playing now.</span><span>Lines from bottom to top: <b>${names}</b>. The thickest string is at the bottom.</span>`}
function bar(){const s=S.song;if(!s)return;$('barT').textContent=s.name;$('pp').textContent=player.playing?'❚❚':'▶';$('pp').setAttribute('aria-label',player.playing?'Pause':'Play');mark();tick()}
let lastRow=-1,lastTxt=0,touched=0;for(const t of['wheel','touchmove'])addEventListener(t,()=>touched=Date.now(),{passive:true});
const before=(a,u)=>{let i=0,j=a.length-1;while(i<j){const m=i+j+1>>1;if(a[m].u<=u)i=m;else j=m-1}return i};
function tick(force){const s=S.song;if(!s||S.view==='play')return;const t=player.time(),T=s.secs,now=performance.now();
  if(force||!player.playing||now-lastTxt>200){lastTxt=now;$('barC').textContent=mmss(t)+' / '+mmss(T);if(document.activeElement!==$('seek')||player.playing)$('seek').value=T?t/T*1000:0}
  if(S.view!=='score'||!S.E||!beats.length||!$('wait').hidden)return;const u=secTick(t)*S.E.k,a=before(beats,u+.05),c=beats[a],n=beats[a+1],cu=$('cur');
  // glide to the next beat, or to the end of the row when the next beat is on another row
  let x=c.x;if(n&&u>c.u)x+=((n.row===c.row?n.x:c.r)-c.x)*Math.min(1,(u-c.u)/(n.u-c.u));const at=$('at'),cx=c.row+':'+c.h;
  if(S.cx!==cx){S.cx=cx;cu.hidden=false;cu.style.height=c.h+'px';S.cy=at.offsetTop+c.y;S.ox=at.offsetLeft+2}cu.style.transform=`translate(${(S.ox+x).toFixed(1)}px,${S.cy}px)`;
  if(player.playing&&c.row!==lastRow){lastRow=c.row;if(Date.now()-touched>2500){const top=$('paper').getBoundingClientRect().top+S.cy,nx=S.rows[c.row+1],low=innerHeight-112-($('neckBox').hidden?0:$('neckBox').offsetHeight),need=c.h+(nx&&c.h<low*.4?nx.h:0);if(top<50||top+need>low)scrollBy({top:top-64,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches||!force&&Math.abs(top)>innerHeight*2?'auto':'smooth'})}}
  // light up what is sounding
  const on=[];for(let i=before(S.spots,u+.05);i>=0&&S.spots[i].u>u-97;i--){const q=S.spots[i];if(q.u<=u+.05&&q.e>u+.05)on.push(q)}
  const hk=on.map(q=>q.x+','+q.y).join();if(hk!==S.hk){S.hk=hk;document.querySelectorAll('#hl .now').forEach(x=>x.remove());$('hl').insertAdjacentHTML('beforeend',on.map(q=>`<i class="now${q.tab?' t':''}" style="left:${q.x-(q.tab?3.5:2)}px;top:${q.y-(q.tab?1.5:2)}px;width:${q.w+(q.tab?7:4)}px;height:${q.h+(q.tab?3:4)}px"></i>`).join(''))}
  const d=$('dots'),p=S.E.parts[S.np];if(d&&p&&p.tuning){const ns=[...new Set(on.filter(q=>q.pi===S.np).map(q=>q.n))],k=ns.map(n=>n.s+'.'+n.f+'.'+n.fg).join();if(k!==S.nk){S.nk=k;$('neckN').textContent=ns.length===1?(ns[0].f?'Fret '+ns[0].f:'Open')+', '+stringName(p,ns[0].s)+' string'+(S.E.fingers&&ns[0].fg?', '+FN[ns[0].fg]:''):ns.length?ns.length+' notes together':'';const H=24*p.tuning.length,nb=$('neck'),fr=ns.map(n=>n.f).filter(Boolean);if(fr.length&&nb.scrollWidth>nb.clientWidth+4){const z=nb.scrollWidth/780,lo=(S.nx(Math.min(...fr))-S.nw)*z,hi=(S.nx(Math.max(...fr))+S.nw)*z;if(lo<nb.scrollLeft||hi>nb.scrollLeft+nb.clientWidth)nb.scrollTo({left:Math.max(0,(lo+hi-nb.clientWidth)/2),behavior:'smooth'})}
      d.innerHTML=[...new Set(ns.map(n=>n.f))].filter(Boolean).map(f=>`<rect x="${S.nx(f)-S.nw/2+1}" y="8" width="${S.nw-2}" height="${H+14}" fill="#ffd54a" opacity=".28"/>`).join('')+ns.map(n=>{const X=S.nx(n.f),Y=17+24*n.s;return`<circle cx="${X}" cy="${Y}" r="12" fill="${S.E.fingers&&n.fg?FC[n.fg]:'#ffd54a'}" stroke="#ffd54a" stroke-width="2.5"/><text x="${X}" y="${Y+5}" font-size="14" font-weight="800" text-anchor="middle" fill="#1a1b3a">${n.f}</text>`}).join('')}}}
(function raf(){if(player.playing)tick();requestAnimationFrame(raf)})();
$('pp').onclick=()=>player.playing?player.pause():player.play();$('seek').oninput=e=>player.seek(e.target.value/1000*S.song.secs);
$('sound').onchange=()=>sound();$('speed').onchange=e=>{player.ctx();if(player.playing){const t=player.time();player.mix.rateMul=+e.target.value;player.restart(t)}else player.mix.rateMul=+e.target.value};
$('title').onchange=e=>{const s=S.song;s.name=e.target.value.trim()||s.name;s.named=true;e.target.value=s.name;if(S.res&&S.res.songs.includes(s)){if(!s.heard){const m=mine();m[s.id]={n:s.name};s.web=0;keep(m)}rows()}bar();draw()};
for(const i of['oMode','oView','oTun','oCapo','oFret','oTr','oOct','oScale','oMeter'])$(i).onchange=()=>{if(S.song){if(i==='oMode')chips();draw()}};
$('oTun').innerHTML=Object.entries(TUNINGS).map(([k,v])=>`<option value="${k}">${v.n}</option>`).join('');$('oCapo').innerHTML='<option value="0">None</option>'+[1,2,3,4,5,6,7].map(n=>`<option value="${n}">Fret ${n}</option>`).join('');$('oTr').innerHTML=Array.from({length:23},(_,i)=>11-i).map(n=>`<option value="${n}" ${n?'':'selected'}>${n?Math.abs(n)+(Math.abs(n)===1?' semitone ':' semitones ')+(n>0?'up':'down'):'None'}</option>`).join('');
$('saves').onclick=async e=>{const x=e.target.dataset.x,s=S.song;if(!x)return;if(!S.E)S.E=engrave(s,opts());const E=S.E;
  if(x==='midi')save(s.name+'.mid',writeMidi(s),'audio/midi');
  if(x==='tabmidi'){const k=E.k,t={name:s.name,tpq:s.tpq*4,tempos:s.tempos.map(t=>({t:t.t*4,bpm:t.bpm})),ts:E.meter,loop:s.loop&&{start:s.loop.start*4,end:s.loop.end*4},tracks:E.parts.map(p=>({name:p.name,drum:p.drum,prog:p.plain?0:/bass/.test(p.tun)?33:25,notes:p.evs.flatMap(v=>v.flatMap(e=>e.notes.map(n=>({t:e.u/k*4,d:(e.end-e.u)/k*4,p:n.p,v:n.v,drum:n.drum}))))}))};save(s.name+' guitar.mid',writeMidi(t),'audio/midi')}
  if(x==='xml')save(s.name+'.musicxml',toMusicXML(E),'application/xml');
  if(x==='gp'){try{save(s.name+'.gp',new alphaTab.exporter.Gp7Exporter().export(S.sc,new alphaTab.Settings()))}catch(err){console.error(err);say('The Guitar Pro file could not be made. MusicXML opens in Guitar Pro too.')}}
  if(x==='wav'){e.target.disabled=true;e.target.textContent='Making audio';await nap();const m=new Mixer(32000);m.load(s,player.evs);if(player.mix)m.muted=new Set(player.mix.muted);save(s.name+'.wav',wavBytes(m,Math.min(600,s.secs+.4)),'audio/wav');e.target.disabled=false;e.target.textContent='WAV audio'}
  if(x==='print')print();
  if(x==='keep'){try{await db('put',{key:Date.now(),song:s});saved();say(s.name+' is kept on the Home page.')}catch(err){say('This browser would not store the song.')}}};

/* ---- kept songs and cartridge saves ---- */
function db(op,v,store='songs'){return new Promise((ok,no)=>{let r;try{r=indexedDB.open('tabwerk',2)}catch(e){return no(e)}r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains('songs'))d.createObjectStore('songs',{keyPath:'key'});if(!d.objectStoreNames.contains('ram'))d.createObjectStore('ram',{keyPath:'key'})};r.onerror=()=>no(r.error);r.onsuccess=()=>{const t=r.result.transaction(store,op==='put'||op==='delete'?'readwrite':'readonly'),q=t.objectStore(store)[op](v);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);t.oncomplete=()=>r.result.close()}})}
async function saved(){let a=[];try{a=await db('getAll')}catch(e){}S.kept=a;$('saved').hidden=!a.length;$('savedList').innerHTML=a.map((k,i)=>`<div class="song" data-i="${i}"><button class="pl" aria-label="Open ${esc(k.song.name)}">♪</button><button class="nm">${esc(k.song.name)}<small>${mmss(k.song.secs)}</small></button><span></span><button class="rm" aria-label="Remove ${esc(k.song.name)}">✕</button></div>`).join('')}
$('savedList').onclick=async e=>{const d=e.target.closest('.song'),b=e.target.closest('button');if(!b)return;const k=S.kept[+d.dataset.i];if(b.className==='rm'){if(b.dataset.sure){await db('delete',k.key);saved()}else{b.dataset.sure=1;b.textContent='Sure?';b.style.fontSize='13px';b.style.padding='0'}}else pick(k.song,true)};

/* ---- the built-in Game Boy ---- */
const emu={gb:null,on:false,muted:false,
  open(){if(this.gb||!S.rom)return;player.ctx();this.gb=new GB(S.rom,{rate:player.ac.sampleRate});this.key=S.res.header+crc(S.rom.subarray(0x134,0x150));db('get',this.key,'ram').then(r=>{if(r&&this.gb)this.gb.ram.set(r.ram)}).catch(()=>{})},
  close(){this.stop();this.gb=null},
  go(){this.open();if(this.on||!this.gb)return;this.on=true;this.next=0;this.last=performance.now();this.acc=0;const c=$('lcd').getContext('2d'),im=c.createImageData(160,144),px=new Uint32Array(im.data.buffer);
    const loop=t=>{if(!this.on)return;requestAnimationFrame(loop);this.acc+=Math.min(100,t-this.last);this.last=t;let n=0;while(this.acc>=1000/FPS&&n++<5){this.acc-=1000/FPS;this.gb.runFrame();this.audio()}if(n){px.set(this.gb.fb);c.putImageData(im,0,0);if(this.gb.rec&&this.gb.frame%30===0)$('recT').textContent='Recording, '+mmss(this.gb.log.length/FPS)}};requestAnimationFrame(loop)},
  audio(){const b=this.gb.apu.buf;if(b.length<2048)return;const a=player.ac,n=b.length/2;if(!this.muted&&a.state==='running'){const B=a.createBuffer(2,n,a.sampleRate),l=B.getChannelData(0),r=B.getChannelData(1);for(let i=0;i<n;i++){l[i]=b[i*2];r[i]=b[i*2+1]}const s=a.createBufferSource();s.buffer=B;s.connect(player.gain);if(this.next<a.currentTime)this.next=a.currentTime+.05;if(this.next<a.currentTime+.3){s.start(this.next);this.next+=n/a.sampleRate}}this.gb.apu.buf=[]},
  stop(){if(!this.on)return;this.on=false;if(this.gb){if(this.gb.rec)rec(false);if(this.gb.ram.some(x=>x))db('put',{key:this.key,ram:this.gb.ram},'ram').catch(()=>{})}}};
function rec(on){const g=emu.gb;if(!g)return;g.rec=on;$('recB').textContent=on?'Stop and write it down':'Record this song';if(on){g.log=[];return}const log=g.log;g.log=[];addHeard(log,'Recording')}
function addHeard(log,label){const parts=splitLog(log);let n=0;for(const p of parts){const s=logToSong(p,FPS,null,'r'+Date.now()+n);if(s&&s.count>10){n++;s.name=label+' '+(S.res.songs.filter(x=>x.heard).length+1);s.named=true;S.res.songs.unshift(s)}}
  $('recT').textContent=n?n+(n===1?' song':' songs')+' added to the list under Songs.':'No music was heard. Record for at least 5 seconds while music plays.';list();return n}
$('recB').onclick=()=>rec(!emu.gb.rec);$('muteB').onclick=e=>{emu.muted=!emu.muted;e.target.textContent=emu.muted?'Sound on':'Sound off'};$('autoB').onclick=()=>autoListen();
async function autoListen(){ // run the opening minutes at full speed, pressing Start and A now and then
  show('songs');const g=new GB(S.rom,{draw:false}),N=Math.floor(FPS*240);g.rec=true;let t=performance.now();
  for(let i=0;i<N;i++){const c=i%600;g.joy=i>FPS*75?(c<8?128:c>=150&&c<158||c>=300&&c<308||c>=450&&c<458?16:0):0;if(g.joy)g.ifr|=16;g.runFrame();if(performance.now()-t>60){say('Listening to the first four minutes of the game: '+Math.round(i/N*100)+'%');await nap();t=performance.now();if(S.view!=='songs'){say('Listening stopped.');return}}}
  say('Writing down what was heard.');await nap();const n=addHeard(g.log,'Heard');say(n?n+(n===1?' song':' songs')+' found. For music later in the game, play it and record.':'No music was heard in the opening minutes. Play the game and record instead.')}
const key=(k,d)=>{const g=emu.gb;if(!g)return;if(d){if(!(g.joy>>k&1))g.ifr|=16;g.joy|=1<<k}else g.joy&=~(1<<k)};
document.querySelectorAll('[data-k]').forEach(b=>{const k=+b.dataset.k;b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);b.classList.add('dn');key(k,1)};b.onpointerup=b.onpointercancel=()=>{b.classList.remove('dn');key(k,0)};b.oncontextmenu=e=>e.preventDefault()});
const KM={ArrowRight:0,ArrowLeft:1,ArrowUp:2,ArrowDown:3,x:4,z:5,Shift:6,Enter:7};
for(const t of['keydown','keyup'])addEventListener(t,e=>{if(S.view==='play'){const k=KM[e.key.length===1?e.key.toLowerCase():e.key];if(k!=null){e.preventDefault();key(k,t==='keydown')}}else if(t==='keydown'&&e.key===' '&&S.song&&!/INPUT|SELECT|BUTTON|SUMMARY/.test(e.target.tagName)){e.preventDefault();$('pp').click()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&S.view==='play')emu.stop();else if(S.view==='play')emu.go()});

/* ---- demo: an original tune, so the app can be tried without a game ---- */
$('demo').onclick=()=>{const q=48,n=(a,o=0)=>{let t=o;const r=[];for(const[d,p,x]of a){if(p)r.push({t,d:d*q,p,v:95,vol:12,fade:x==='h'?0:3,duty:2,...(x==='v'?{vib:1,fade:0}:{})});t+=d*q}return r};
  const A=[[1,76],[.5,79],[.5,81],[1.5,83,'v'],[.5,81],[.5,79],[.5,76],[1,74],[1,71],[1,74],[1,76],[.5,79],[.5,76],[2,81,'v'],[.5,79],[.5,78],[1,76],[1,74],[2,71,'v']],B=[[1,76],[.5,79],[.5,81],[1.5,83,'v'],[.5,86],[.5,84],[.5,83],[1,81],[1,79],[1,78],[1/3,79],[1/3,81],[1/3,83],[1,81],[1,78],[1,79],[2,76,'v'],[1,0]];
  const ch=[[40,64,67],[36,64,67],[43,62,67],[38,62,66]],bs=[],hm=[],dr=[];for(let b=0;b<8;b++){const c=ch[b%4],o=b*4*q;for(const[a,d,x]of[[0,1.5,0],[1.5,.5,0],[2,1,7],[3,1,12]])bs.push({t:o+a*q,d:d*q,p:c[0]+x,v:95,vol:15});for(let k=0;k<8;k++)hm.push({t:o+k*q/2,d:q/2,p:c[1+k%2],v:70,vol:8,fade:2,duty:1});for(const[a,x]of[[0,36],[1,38],[2,36],[2.5,36],[3,38]])dr.push({t:o+a*q,d:q/4,p:60,v:90,drum:x});for(let k=0;k<8;k++)dr.push({t:o+k*q/2,d:q/8,p:60,v:55,drum:42})}
  const s={id:'demo',name:'Demo tune',tpq:q,tempos:[{t:0,bpm:126}],loop:{start:0,end:32*q},length:32*q,ts:[4,4],warn:[],kind:'gb',named:true,tracks:[{name:'Pulse 1',ch:'p1',notes:[...n(A),...n(B,16*q)]},{name:'Pulse 2',ch:'p2',notes:hm},{name:'Wave',ch:'wave',notes:bs},{name:'Drums',ch:'noise',drum:true,notes:dr}]};s.secs=songSeconds(s);s.count=s.tracks.reduce((a,t)=>a+t.notes.length,0);pick(s,true)};

/* ---- reading a photo, only where Claude can be asked from the page ---- */
$('photo').onclick=()=>$('photoF').click();
$('photoF').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;say('Reading the photo. This can take a minute.');try{
    const j=await sample.json('Transcribe the sheet music in this image. Read every bar in order, applying the key signature and accidentals. If there is guitar tablature under a staff, use the staff for rhythm. Answer with JSON only: {"title":string,"tempo":number,"beats":number,"beatType":number,"parts":[{"name":string,"notes":[[startInQuarterNotesFromTheBeginning,lengthInQuarterNotes,"scientific pitch such as F#4"],...]}],"unsure":[bar numbers you could not read well]}. Give each staff its own part. Write sounding pitch as written on the staff. Do not guess at music that is not visible.',{images:[f],modelTier:'complex'});
    const pc={C:0,D:2,E:4,F:5,G:7,A:9,B:11},tr=(j.parts||[]).map(p=>({name:String(p.name||'Part'),ch:'midi',notes:(p.notes||[]).map(([t,d,n])=>{const m=/^([A-G])([#b♯♭]*)(-?\d)$/.exec(n);return m&&t>=0&&d>0?{t:Math.round(t*48),d:Math.max(1,Math.round(d*48)),p:pc[m[1]]+[...m[2]].reduce((a,c)=>a+(c==='#'||c==='♯'?1:-1),0)+12*(+m[3]+1),v:90}:null}).filter(Boolean).sort((a,b)=>a.t-b.t)})).filter(p=>p.notes.length);if(!tr.length)throw 0;
    const s={id:'photo',name:String(j.title||'From a photo'),tpq:48,tempos:[{t:0,bpm:+j.tempo||100}],loop:null,length:Math.max(...tr.flatMap(t=>t.notes.map(n=>n.t+n.d))),ts:[+j.beats||4,+j.beatType||4],tracks:tr,warn:['Read from a photo. Compare it with the page before you learn it.'+(j.unsure&&j.unsure.length?' Least certain bars: '+j.unsure.join(', ')+'.':'')],kind:'file',named:true};s.secs=songSeconds(s);s.count=tr.reduce((a,t)=>a+t.notes.length,0);say('');pick(s,true)}
  catch(err){console.error(err);say('The photo could not be read. Try one system at a time, flat and well lit.')}};

if(hosted){$('printB').hidden=true;window.claude.use('downloads').then(x=>dl=x).catch(()=>{});window.claude.use('sample').then(async x=>{if(!x)return;const l=await x.limits();sample=x;web=!!l.webSearch;$('photoL').hidden=!l.images;if(S.res){titles();autoLook()}}).catch(()=>{})}
else if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
let rz,rw=innerWidth;addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{if(innerWidth!==rw){rw=innerWidth;if(api&&S.view==='score'){draw()}}},300)});
addEventListener('beforeprint',()=>{});
saved();window.__tw={api:()=>api,beats:()=>beats,S,player,emu,open,pick};
}
