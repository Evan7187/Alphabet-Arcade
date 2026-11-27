importScripts('./words.js');
const CACHE='alphabet-arcade-v1.0.0';
const scope=self.registration.scope;
const assets=['./','index.html','style.css','app.js','words.js','manifest.webmanifest','icons/icon-180.png','icons/icon-192.png','icons/icon-512.png',...WORDS.map(([w])=>`audio/${w}.mp3`)];
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(assets.map(a=>new Request(new URL(a,scope),{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('alphabet-arcade-')&&key!==CACHE)await caches.delete(key);await self.clients.claim();})()));
async function audioRange(request,response){const blob=await response.blob(),size=blob.size,match=/^bytes=(\d*)-(\d*)$/i.exec(request.headers.get('range')||'');let start=0,end=size-1;
 if(!match||(!match[1]&&!match[2]))return response;
 if(!match[1])start=Math.max(0,size-Number(match[2]));else {start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]));}
 if(start>=size||start>end)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
 const content=blob.slice(start,end+1,'audio/mpeg');return new Response(content,{status:206,headers:{'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${size}`,'Content-Length':String(content.size)}});
}
self.addEventListener('fetch',event=>{const r=event.request,u=new URL(r.url);if(r.method!=='GET'||!r.url.startsWith(scope))return;event.respondWith((async()=>{const cache=await caches.open(CACHE);const cached=await cache.match(r,{ignoreSearch:true});if(cached)return r.headers.has('range')&&u.pathname.endsWith('.mp3')?audioRange(r,cached):cached;if(r.mode==='navigate'){try{return await fetch(r);}catch{return (await cache.match(new URL('index.html',scope)))||Response.error();}}return fetch(r);})());});
