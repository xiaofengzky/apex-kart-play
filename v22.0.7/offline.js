/* Automatic, version-scoped offline package. No lap/setup storage is touched. */
const here=new URL('./',import.meta.url),workerUrl=new URL('sw.js',here).href,q=id=>document.getElementById(id);
const dialog=q('offlineDialog'),start=q('offlineSave'),fill=q('offlineMeter'),line=q('offlineState'),details=q('offlineDetails'),badge=q('offlineBadge');
let reg=null,setupJob=null,promptEvent=null,total=0,starting=false,state=null,timer=0,attempts=0,failed=null;
// No service worker or auto-download on first iOS visit. A previously
// installed pack can still be checked and resumed from its own scope.
let manual=window.apexDirect||!!(window.apexAppleTouch&&navigator.serviceWorker?.controller?.scriptURL!==workerUrl)
const size=n=>(n/1048576).toFixed(1)+' MiB';
function tell(action,extra={}){reg?.active?.postMessage({apexOffline:action,...extra});}
function cancel(){clearTimeout(timer);timer=0;}
function schedule(ms=1500){
 if(manual||timer||starting||!reg?.active||navigator.onLine===false||state?.kind==='ready'||state?.kind==='busy')return;
 timer=setTimeout(()=>{timer=0;download();},ms);
}
function download(){
 if(starting||state?.kind==='busy')return;
 if(!reg?.active){setup().catch(fail);return;}
 if(navigator.onLine===false){draw(state||{kind:'partial'});return;}
 cancel();starting=true;failed=null;start.disabled=true;start.textContent='准备下载…';
 tell('scene',{loading:!q('loading').hidden});tell('download');
}
function draw(s){
 if(!s||!s.kind)return;
 total=s.total||total;state=s;
 const ready=s.kind==='ready',busy=s.kind==='busy',err=s.kind==='error',offline=navigator.onLine===false;
 starting=false;fill.max=total||1;fill.value=s.bytes||0;
 if(ready){failed=null;attempts=0;cancel();}
 if(busy)cancel();
 if(err)failed=s;
 const problem=!ready&&!busy&&failed;
 const percent=total?Math.min(99,Math.floor((s.bytes||0)*100/total)):0;
 const short=ready?'可离线 ✓':busy?'离线 '+percent+'%':offline?'等待联网':problem?'离线待续':'离线 '+percent+'%';
 badge.textContent=short;q('offlineOpen').dataset.ready=ready?'true':'false';
 q('offlineOpen').setAttribute('aria-label','离线车库，'+short);q('offlineOpen').title='离线车库 · '+short;
 line.textContent=ready?'已可离线游玩':busy?'正在后台保存，不影响在线游玩':offline?'等待联网，恢复连接后自动继续':problem?'下载暂停，可继续':'正在准备自动下载';
 details.textContent=(problem?.error?problem.error+'。':'')+(s.done||0)+' / '+(s.count||0)+' 个文件 · '+size(s.bytes||0)+' / '+size(total);
 start.disabled=ready||busy;start.textContent=ready?'完整离线包已就绪':busy?'后台下载中…':problem?'立即重试':'立即下载';
 if(!ready&&!busy&&!offline){
  if(problem){
   // Quota failures need space to be freed, not a tight retry loop. Network
   // and CDN failures receive three bounded retries and retry again on reconnect.
   if(!timer&&!starting&&attempts<3&&!problem.error?.includes('空间不足')){
    schedule([4000,12000,30000][attempts]);attempts++;
   }
  }else schedule();
 }
}
async function setup(){
 if(setupJob)return setupJob;
 setupJob=(async()=>{
  if(!window.isSecureContext||!navigator.serviceWorker||!window.caches)throw Error('此浏览器不支持离线包，请使用 HTTPS 和系统浏览器打开。');
  if(!/\/v[0-9]+(?:\.[0-9]+){1,3}(?:-[A-Za-z0-9-]+)?\/$/.test(here.pathname)||here.pathname!==new URL('./',location.href).pathname)throw Error('请打开版本专用链接。');
  reg=await window.apexEarlyRegistration||await navigator.serviceWorker.register(workerUrl,{scope:here.pathname,updateViaCache:'none'});
  const ready=await Promise.race([navigator.serviceWorker.ready,new Promise((_,rej)=>setTimeout(()=>rej(Error('离线服务启动超时，请联网刷新重试。')),20000))]);
  if(ready.scope!==here.href)throw Error('离线服务作用范围不匹配，请打开版本专用链接。');
  reg=ready;tell('scene',{loading:!q('loading').hidden});tell('status');
 })().finally(()=>setupJob=null);
 return setupJob;
}
navigator.serviceWorker?.addEventListener('message',e=>{if(!manual&&e.source?.scriptURL===workerUrl)draw(e.data?.apexOffline);});
function fail(e){starting=false;cancel();line.textContent='暂时无法准备离线包';details.textContent=e.message;badge.textContent='离线待续';start.textContent='重新检查';start.disabled=false;}
function check(){if(manual)return;if(reg?.active)tell('status');else setup().catch(fail);}
function open(){dialog.showModal();check();}
q('offlineOpen').onclick=open;q('offlinePrefs').onclick=open;q('offlineClose').onclick=()=>dialog.close();
dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();}});
start.onclick=()=>{
 attempts=0;
 if(!manual){download();return;}
 manual=false;start.disabled=true;start.textContent='正在连接…';
 setup().then(download).catch(fail);
};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;q('offlineInstall').hidden=false;});
q('offlineInstall').onclick=async()=>{if(promptEvent){await promptEvent.prompt();await promptEvent.userChoice;promptEvent=null;q('offlineInstall').hidden=true;}};
window.addEventListener('appinstalled',()=>{q('offlineInstall').hidden=true;q('offlineHint').textContent='已添加到设备。离线包完成后可从桌面启动。';});
window.addEventListener('online',()=>{attempts=0;failed=null;cancel();check();});
window.addEventListener('offline',()=>{if(manual)return;cancel();if(state?.kind!=='busy')draw(state||{kind:'partial'});});
window.addEventListener('pageshow',()=>{if(reg?.active)check();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
new MutationObserver(()=>tell('scene',{loading:!q('loading').hidden})).observe(q('loading'),{attributes:true,attributeFilter:['hidden']});
// Register after page load, but avoid indefinitely waiting for slow artwork.
// The worker receives a foreground-loading hint before the download starts.
if(navigator.serviceWorker&&window.isSecureContext){
 if(manual){
  badge.textContent='直连';
  q('offlineIntro').textContent='当前直接联网游玩。可按需保存车辆和赛道，完整离线包约 58 MiB。';
  line.textContent='在线驾驶无需下载离线包';
  start.disabled=false;start.textContent='保存离线包';
 }else{
  const init=()=>setup().catch(fail);
  if(document.readyState==='complete')init();
  else window.addEventListener('load',init,{once:true});
  // On a page with long-running foreground assets, this still guarantees registration.
  setTimeout(()=>{if(!reg&&!setupJob)init();},4500);
 }
 setInterval(()=>{if(!document.hidden)check();},30000);
}else fail(Error('请使用支持 PWA 的 HTTPS 浏览器。'));
