// Change VERSION whenever any file changes, so phones pick up the new copy.
const VERSION='tabwerk-2026-12-31f';
const FILES=['./','index.html','app.js','names.js','titles.js','games.js','lookup.js','roms.js','gb.js','listen.js','score.js','player.js','player-worker.js','alphaTab.min.js','Bravura.woff2','archivo.woff2','manifest.json','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('tabwerk-')&&x!==VERSION).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)))});
