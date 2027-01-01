/* Makes the sound away from the page, so scrolling the score never interrupts it. */
importScripts('player.js');
let mix=null,gen=0,loop=true;
onmessage=e=>{const m=e.data;
  if(m.cmd==='load'){mix=mix&&mix.sr===m.rate?mix:new Mixer(m.rate);mix.load(m.song,m.ev)}
  else if(m.cmd==='start'&&mix){gen=m.gen;loop=m.loop;mix.rateMul=m.rateMul;mix.muted=new Set(m.muted);mix.seek(m.pos,true)}
  else if(m.cmd==='more'&&mix&&m.gen===gen)for(let i=0;i<m.n;i++){const c=mix.chunk(4096,loop);postMessage({gen,...c},[c.L.buffer,c.R.buffer]);if(c.end)break}};
