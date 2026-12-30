/* Isolated static edition. Never reads or mutates saved laps/setup. */
const here=new URL('./',import.meta.url),q=id=>document.getElementById(id);
const dialog=q('offlineDialog'),start=q('offlineSave'),fill=q('offlineMeter'),line=q('offlineState'),details=q('offlineDetails');
let reg=null,promptEvent=null,total=0,starting=false;
const size=n=>(n/1048576).toFixed(1)+' MiB';
function draw(s){
 if(!s||!s.kind)return;
 total=s.total||total;
 fill.max=total||1;fill.value=s.bytes||0;
 const ready=s.kind==='ready',busy=s.kind==='busy';
 starting=false;
 q('offlineOpen').dataset.ready=ready?'true':'false';
 line.textContent=ready?'已可离线游玩':busy?'正在保存到此设备':s.kind==='error'?'下载暂停，可继续':'离线包尚未下载完整';
 details.textContent=(s.error?s.error+'。':'')+(s.done||0)+' / '+(s.count||0)+' 个文件 · '+size(s.bytes||0)+' / '+size(total);
 start.disabled=ready||busy;start.textContent=ready?'完整离线包已就绪':busy?'正在下载…':s.bytes?'继续下载':'下载完整离线包';
}
async function setup(){
 if(!window.isSecureContext||!navigator.serviceWorker||!window.caches)throw Error('此浏览器不支持离线包，请使用 HTTPS 和系统浏览器打开。');
 if(!/\/v[0-9]+(?:\.[0-9]+){1,3}(?:-[A-Za-z0-9-]+)?\/$/.test(here.pathname)||here.pathname!==new URL('./',location.href).pathname)throw Error('请打开版本专用链接，再下载离线包。');
 reg=await navigator.serviceWorker.register(new URL('sw.js',here),{scope:here.pathname,updateViaCache:'none'});
 const ready=await Promise.race([navigator.serviceWorker.ready,new Promise((_,rej)=>setTimeout(()=>rej(Error('离线服务启动超时，请联网刷新重试。')),20000))]);
 if(ready.scope!==here.href)throw Error('离线服务作用范围不匹配，请打开版本专用链接。');
 reg=ready;reg.active.postMessage({apexOffline:'status'});
}
navigator.serviceWorker?.addEventListener('message',e=>{if(e.source?.scriptURL===new URL('sw.js',here).href)draw(e.data?.apexOffline);});
function fail(e){starting=false;line.textContent='暂时无法准备离线包';details.textContent=e.message;start.textContent='重新检查';start.disabled=false;}
function open(){dialog.showModal();if(reg?.active)reg.active.postMessage({apexOffline:'status'});else setup().catch(fail);}
q('offlineOpen').onclick=open;q('offlinePrefs').onclick=open;q('offlineClose').onclick=()=>dialog.close();
dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();}});
start.onclick=async()=>{
 if(starting)return;
 if(!reg?.active){setup().catch(fail);return;}
 starting=true;start.disabled=true;start.textContent='准备下载…';
 try{reg.active.postMessage({apexOffline:'download'});}catch(e){fail(e);}
};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;q('offlineInstall').hidden=false;});
q('offlineInstall').onclick=async()=>{if(promptEvent){await promptEvent.prompt();await promptEvent.userChoice;promptEvent=null;q('offlineInstall').hidden=true;}};
window.addEventListener('appinstalled',()=>{q('offlineInstall').hidden=true;q('offlineHint').textContent='已添加到设备。离线包完成后可从桌面启动。';});
window.addEventListener('online',()=>reg?.active?.postMessage({apexOffline:'status'}));
if(navigator.serviceWorker&&window.isSecureContext)setup().catch(fail);
