/* Finds song titles for a GBA game in public GitHub projects that take the game apart.
   Only the game's name is sent. Runs in the GitHub Pages copy, where no Claude is available. */
const LABEL_SKIP=/EMPTY|DUMMY|NONE$|UNKNOWN|UNK_|^UNUSED|^NUM|^COUNT|^MAX|^STOP|^VOL|^END$|^FIRST|^LAST|^SE_|^SFX_|^SYS_/i;
function niceLabel(s){const small=new Set(['of','the','and','a','in','to','for','on']);return s.toLowerCase().split('_').filter(Boolean).map((x,i)=>i&&small.has(x)?x:/^(vs|x|ta|bgm)$/.test(x)||/^\d+[a-z]?$/.test(x)?x.toUpperCase():x[0].toUpperCase()+x.slice(1)).join(' ').replace(/([a-z])(\d)/g,'$1 $2')}
function parseTitles(text,path){ // -> {number: title}
  const out={};let m;const add=(n,l)=>{const x=/^(?:MUS|BGM|SONG|MUSIC|TRACK)_(.+)$/i.exec(l);if(!x||n<0||n>4095||LABEL_SKIP.test(x[1])||/^(0x)?[0-9a-f]{1,4}$/i.test(x[1])||/_\d*$/.test(x[1])&&/^_/.test(x[1]))return;if(!(n in out))out[n]=niceLabel(x[1])};
  if(/song_?table/i.test(path)){let n=0;for(const l of text.split('\n'))if(m=/^\s*song\s+(?:C_DECL\()?(\w+)/.exec(l))add(n++,m[1])
    if(n)return out}
  let cur=-1;for(const l of text.split('\n')){if(/^\s*(typedef\s+)?enum\b/.test(l)){cur=-1;continue}
    if(m=/^\s*(?:#define\s+|\.(?:set|equ)\s+|DEF\s+)?([A-Za-z]\w+)\s*(?:=|,|EQU|\s)\s*(0x[0-9A-Fa-f]+|\d+)\b/.exec(l)){cur=+m[2];add(cur,m[1])}
    else if(m=/^\s*([A-Z][A-Z0-9_]+)\s*(?:,|\/\/|$)/.exec(l)){cur++;add(cur,m[1])}}
  return out}
async function githubTitles(game,ids,step=()=>{}){ // ids: Set of song numbers in this ROM
  const get=async u=>{const r=await fetch(u);if(r.status===403||r.status===429)throw Object.assign(Error('limit'),{code:'rate_limited'});if(!r.ok)throw Error('HTTP '+r.status);return r},
    name=game.replace(/\(.*?\)/g,' ').replace(/ - |[:&,!?'’.]/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim(),words=name.toLowerCase().split(' ').filter(w=>(w.length>2||/^\d+$/.test(w))&&!/^(the|and|version|for)$/.test(w)),repos=new Map();
  for(const q of[name+' decompilation',name+' disassembly']){step('Searching GitHub for '+name);const j=await(await get('https://api.github.com/search/repositories?per_page=6&q='+encodeURIComponent(q))).json();
    for(const r of j.items||[]){const t=(r.full_name+' '+(r.description||'')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
      // the project must name this very game, digits included: Battle Network 5 is not 6
      const last=words[words.length-1],sequel=!/^\d+$/.test(last)&&new RegExp(last+'[ -]?(\\d+|ii+|iv)\\b').test(t);
      if(!sequel&&words.every(w=>/^\d+$/.test(w)?new RegExp('(^|\\D)'+w+'(\\D|$)').test(t):t.includes(w)))repos.set(r.full_name,r)}}
  let best=null;
  for(const r of[...repos.values()].slice(0,4)){step('Reading '+r.full_name);let tree;try{tree=(await(await get('https://api.github.com/repos/'+r.full_name+'/git/trees/'+encodeURIComponent(r.default_branch)+'?recursive=1')).json()).tree||[]}catch(e){if(e.code)throw e;continue}
    const f=tree.filter(x=>x.type==='blob'&&x.size<600000&&/(^|\/)[^/]*(song|music|bgm|sound|audio)[^/]*\.(h|inc|s|asm|txt)$/i.test(x.path)&&!/\/(songs|tracks|midi|sfx)\//i.test(x.path)).map(x=>({...x,w:(/song_?table/i.test(x.path)?3:0)+(/constants/.test(x.path)?4:0)+(/songs?\.|music|bgm/i.test(x.path)?2:0)-x.path.split('/').length*.1})).sort((a,b)=>b.w-a.w).slice(0,6);
    for(const x of f){let t;try{t=await(await get('https://raw.githubusercontent.com/'+r.full_name+'/'+encodeURIComponent(r.default_branch)+'/'+x.path.split('/').map(encodeURIComponent).join('/'))).text()}catch(e){if(e.code)throw e;continue}
      const p=parseTitles(t,x.path),k=Object.keys(p),hit=k.filter(n=>ids.has(+n));
      if(hit.length>=5&&hit.length>=k.length*.4&&(!best||hit.length>best.n))best={n:hit.length,titles:Object.fromEntries(hit.map(n=>[n,p[n]])),repo:r.full_name,url:'https://github.com/'+r.full_name}}
    if(best&&best.n>=15)break}
  return best}
