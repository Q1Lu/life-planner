/* ---------- Claude App 版的額外功能（最後載入） ----------
   1. 飲食 AI 分析：直接用 Claude，不用 API 金鑰
   2. 匯出備份：用 Claude 的下載功能
   3. 安裝成電腦 App；在 App 裡：系統通知、工作列圖示、全域快捷鍵、動態島
   4. 提醒：待辦截止、保健品、今日任務、喝水伸展
   5. 🤖 每週回顧：Claude 依照這週的紀錄寫回顧和建議 */

/* ===== 1. 飲食 AI 分析 ===== */
let SAMPLE=null;
cUse('sample').then(s=>{SAMPLE=s; if(tab==='diet') renderDiet();});
function hasAI(){return !!SAMPLE;}
const num0=v=>{const n=+v; return isFinite(n)&&n>0?Math.round(n*10)/10:0;};
async function aiAnalyze(text){
  if(!SAMPLE) throw new Error('這個畫面沒辦法使用 Claude');
  const prompt=AI_SYSTEM+'\n\n只回傳一個 JSON 物件，格式：{"items":[{"name":"雞腿便當","amount":"1 個","kcal":850,"protein_g":40,"carbs_g":100,"sugar_g":5,"fat_g":35,"fiber_g":4,"sodium_mg":1500}]}\n數字都用數字，不要加單位。\n\n使用者吃了：\n'+text;
  let r;
  try{r=await SAMPLE.json(prompt,{modelTier:'default'});}
  catch(e){throw new Error(e?.code==='not_granted'?'你沒有允許這個 App 使用 Claude':e?.code==='rate_limited'?'用得太頻繁了，等一下再試':e?.code==='invalid_json'?'Claude 回的格式不對，再按一次試試':e?.message||String(e));}
  const items=(Array.isArray(r)?r:r?.items)||[];
  if(!items.length) throw new Error('Claude 沒有分析出食物，換個說法再試一次');
  return items.map(x=>mealScale({name:String(x.name||'（未命名）'),unit:String(x.amount||''),qty:1,src:'ai',
    base:{k:num0(x.kcal),p:num0(x.protein_g),c:num0(x.carbs_g),s:num0(x.sugar_g),f:num0(x.fat_g),fi:num0(x.fiber_g),na:num0(x.sodium_mg)}}));
}
$('dAi').textContent='🤖 Claude 分析';

/* ===== 2. 匯出備份 ===== */
let DL=null; cUse('downloads').then(d=>DL=d);
$('exportBtn').onclick=async()=>{
  const data=JSON.stringify(db,null,2), filename=`生活手帳備份-${todayStr()}.json`;
  if(DL){
    try{await DL.save({filename,data}); toast('✅ 已匯出備份'); return;}
    catch(e){if(e?.code==='declined') return; if(!['unavailable','host_unavailable','not_granted'].includes(e?.code)) return alert('匯出失敗：'+(e?.message||e));}
  }
  try{await navigator.clipboard.writeText(data); alert('這裡沒辦法下載檔案，已經把備份內容複製到剪貼簿，可以貼到記事本存成 .json 檔。');}
  catch(e){alert('這裡沒辦法下載檔案。請在電腦的 Claude App 或瀏覽器打開再匯出。');}
};

/* ===== 2b. Google 雲端硬碟備份／還原（用 Claude 的 Google Drive 連接器） ===== */
const GDRIVE='Google Drive', BK_PREFIX='生活手帳備份';
let DMCP=null; cUse('mcp').then(m=>DMCP=m);
const dCall=async(tool,input)=>{if(!DMCP) throw {code:'capability_disabled'}; return (await DMCP.callTool(GDRIVE,tool,input,{cache:false}));};
const dErr=e=>gErrMsg(e).replace(/Google 日曆|Google Calendar/g,m=>m.includes('Calendar')?'Google Drive':'Google 雲端硬碟');
function b64utf8(b){const bin=atob(b.replace(/\s/g,'')); return new TextDecoder().decode(Uint8Array.from(bin,c=>c.charCodeAt(0)));}
// 從連接器的回應裡找出檔案內容（可能是 resource 區塊、base64，或文字）
function fileText(res){
  for(const b of res.content||[]){
    const r=b.resource; if(r?.text) return r.text; if(r?.blob) return b64utf8(r.blob);
    if(b.type==='text'&&/^\s*[{[]/.test(b.text||'')){
      try{const j=JSON.parse(b.text); if(j&&j.todos) return b.text; const c=j?.content??j?.base64Content; if(typeof c==='string'&&!/sent separately/.test(c)){try{return b64utf8(c);}catch(e){return c;}}}catch(e){}
    }
  }
  const p=res.payload; if(p&&typeof p==='object'){if(p.todos) return JSON.stringify(p); const c=p.content??p.base64Content; if(typeof c==='string'&&!/sent separately/.test(c)){try{return b64utf8(c);}catch(e){return c;}}}
  return null;
}
async function dvLoad(){
  const L=$('dvList'); L.innerHTML='<li class="muted">讀取中…</li>';
  try{
    const p=(await dCall('search_files',{query:`title contains '${BK_PREFIX}' and trashed = false`,orderBy:'modifiedTime desc',pageSize:15,excludeContentSnippets:true})).payload||{};
    const fs=(p.files||[]).filter(f=>/\.json$/i.test(f.title||'')||f.mimeType==='application/json');
    L.textContent='';
    if(!fs.length){L.innerHTML='<li class="muted">雲端硬碟裡還沒有備份</li>'; return;}
    for(const f of fs){
      const li=document.createElement('li'), s=document.createElement('span'), d=document.createElement('div'), b=document.createElement('button');
      s.className='grow'; s.textContent=f.title; d.className='muted small'; d.textContent=new Date(f.modifiedTime).toLocaleString()+(f.fileSize?` · ${Math.round(f.fileSize/1024)} KB`:''); s.appendChild(d);
      b.className='ghost'; b.textContent='還原'; b.onclick=()=>dvRestore(f);
      li.append(s,b); L.appendChild(li);
    }
  }catch(e){L.textContent=''; const li=document.createElement('li'); li.style.color='var(--red)'; li.textContent=dErr(e); L.appendChild(li);}
}
async function dvRestore(f){
  if(!await ask(`用「${f.title}」還原？\n目前 App 裡的資料會被這份備份取代（手機也會一起同步成這份）。`,{ok:'還原',danger:true})) return;
  $('dvMsg').textContent='⏳ 下載中…';
  try{
    const txt=fileText(await dCall('download_file_content',{fileId:f.id}));
    const d=JSON.parse(txt||'');
    if(!d||typeof d!=='object'||!Array.isArray(d.todos)) throw new Error('這個檔案不是生活手帳的備份');
    db={...EMPTY_DB(),...d}; save(); render(); $('dvMsg').textContent='✅ 已還原'; toast('✅ 已從雲端硬碟還原');
  }catch(e){$('dvMsg').textContent='⚠️ 還原失敗：'+(e instanceof SyntaxError?'讀不到檔案內容，可以改用：在雲端硬碟下載這個檔案，再按「匯入」':e?.code?dErr(e):e.message);}
}
$('dvBackup').onclick=async()=>{
  const b=$('dvBackup'); b.disabled=true; $('dvMsg').textContent='⏳ 上傳中…';
  const d=new Date(), title=`${BK_PREFIX}-${todayStr()}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  try{
    await dCall('create_file',{title,textContent:JSON.stringify(db),contentMimeType:'application/json',disableConversionToGoogleType:true});
    $('dvMsg').textContent='✅ 已備份：'+title; ls('dvLast',String(Date.now())); dvLoad();
  }catch(e){$('dvMsg').textContent='⚠️ '+dErr(e);}
  b.disabled=false;
};
$('driveBtn').onclick=()=>{$('dvMsg').textContent=ls('dvLast')?'上次備份：'+new Date(+ls('dvLast')).toLocaleString():''; $('dvModal').classList.remove('hidden'); dvLoad(); brUI();};
$('dvClose').onclick=()=>$('dvModal').classList.add('hidden');

/* ===== 2c. 跟網頁版同步：雲端硬碟「生活手帳同步」資料夾 =====
   網頁版寫 web.json；這邊的連接器不能覆寫檔案，所以每次存一個新的 app-時間.json，再把讀過的舊 app-*.json 丟到垃圾桶。
   同步時把資料夾裡的檔案全部讀進來逐筆合併（跟 Claude 資料庫的同步用同一套合併邏輯）。 */
const SHARED_FOLDER='1zkLk1W1PCg9I8FiujnuWhRjOuB4xbTnK', FOLDER_NAME='生活手帳同步';
const BR={busy:false,again:false,timer:null,err:'',last:+(ls('brLast')||0),folder:ls('lpFolder')||SHARED_FOLDER,seen:jget('brSeen')||{},hash:ls('brHash')||''};
async function brFolder(){
  const p=(await dCall('search_files',{query:`title = '${FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,pageSize:5,excludeContentSnippets:true})).payload||{};
  const f=(p.files||[]).sort((a,b)=>(a.createdTime||'').localeCompare(b.createdTime||''))[0];
  if(f) return f.id;
  const r=await dCall('create_file',{title:FOLDER_NAME,contentMimeType:'application/vnd.google-apps.folder'}); return r.payload?.id;
}
async function brList(){
  const p=(await dCall('search_files',{query:`parentId = '${BR.folder}' and trashed = false`,orderBy:'modifiedTime desc',pageSize:50,excludeContentSnippets:true})).payload||{};
  return (p.files||[]).filter(f=>f.title==='web.json'||/^app-.*\.json$/.test(f.title||''));
}
async function bridgeSync(){
  if(!DMCP) return;
  if(BR.busy){BR.again=true; return;}
  BR.busy=true; BR.err='';
  try{
    let files=await brList();
    if(!files.length&&BR.folder===SHARED_FOLDER&&!ls('lpFolder')){   // 預設資料夾找不到（例如被刪了）→ 依名稱找或重新建立
      const id=await brFolder(); if(id&&id!==BR.folder){BR.folder=id; files=await brList();}
    }
    ls('lpFolder',BR.folder);
    let changed=false; const merged=[];
    for(const f of files.slice(0,6)){
      if(BR.seen[f.id]===f.modifiedTime){merged.push(f); continue;}
      const txt=fileText(await dCall('download_file_content',{fileId:f.id}));
      if(txt!=null){try{const rem=JSON.parse(txt); changed=(mergeInto(rem)|dedupeHabits(rem))||changed;}catch(e){}}
      BR.seen[f.id]=f.modifiedTime; merged.push(f);
    }
    if(changed){render(); if(CS.ready) cloudSync();}
    const out=payload(), h=hashStr(out);
    if(h!==BR.hash){
      const d=new Date(), title=`app-${ymd(d)}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.json`;
      const r=await dCall('create_file',{title,parentId:BR.folder,textContent:out,contentMimeType:'application/json',disableConversionToGoogleType:true});
      const nf=r.payload; if(nf?.id) BR.seen[nf.id]=nf.modifiedTime;
      BR.hash=h; ls('brHash',h);
      // 讀過、已經合併進新檔的舊 app 檔丟到垃圾桶（沒讀過的不動）
      for(const f of merged) if(/^app-/.test(f.title)&&f.id!==nf?.id){try{await dCall('trash_file',{fileId:f.id}); delete BR.seen[f.id];}catch(e){}}
    }
    ls('brSeen',JSON.stringify(BR.seen)); BR.last=Date.now(); ls('brLast',String(BR.last));
  }catch(e){BR.err=dErr(e); if(e?.code==='tool_error'&&/not.?found|404/i.test(e.message||'')){BR.folder=SHARED_FOLDER; ls('lpFolder',null);}}
  BR.busy=false; brUI();
  if(BR.again){BR.again=false; bridgeSync();}
}
function brUI(){
  const el=$('brState'); if(!el) return;
  el.textContent=BR.busy?'⏳ 同步中…':BR.err?'⚠️ '+BR.err:BR.last?'✅ 上次和網頁版同步：'+new Date(BR.last).toLocaleString():'還沒同步過';
  el.style.color=BR.err?'var(--red)':'';
}
{const a=window.afterSave; window.afterSave=()=>{a(); clearTimeout(BR.timer); BR.timer=setTimeout(bridgeSync,30e3);};}   // 存檔後 30 秒才寫，避免一直產生新檔
setInterval(()=>{if(!document.hidden) bridgeSync();},10*60e3);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-BR.last>60e3) bridgeSync();});
cUse('mcp').then(m=>{if(m) setTimeout(bridgeSync,3000);});
$('brNow').onclick=()=>{bridgeSync(); brUI();};
$('dvModal').onclick=e=>{if(e.target.id==='dvModal') $('dvModal').classList.add('hidden');};

/* ===== 3. 電腦 App ===== */
let DESK=null, DPERM={}, OS='';
const inApp=()=>!!DESK?.window;
const canNotify=()=>inApp()&&DPERM.notifications==='granted';
function drawIcon(size=256,mono=false){
  const c=document.createElement('canvas'); c.width=c.height=size; const x=c.getContext('2d'), s=size/256;
  const rr=(X,Y,W,H,R)=>{x.beginPath(); x.roundRect(X*s,Y*s,W*s,H*s,R*s);};
  if(mono){   // macOS 選單列：黑色透明底，系統會自動上色
    x.fillStyle='#000'; rr(52,28,152,200,22); x.fill();
    x.globalCompositeOperation='destination-out'; x.lineWidth=16*s; x.lineCap='round';
    [96,136,176].forEach(y=>{x.beginPath(); x.moveTo(88*s,y*s); x.lineTo(172*s,y*s); x.stroke();});
    return c.toDataURL('image/png');
  }
  const g=x.createLinearGradient(0,0,0,size); g.addColorStop(0,'#5d7bff'); g.addColorStop(1,'#3b54d9');
  x.fillStyle=g; rr(0,0,256,256,56); x.fill();
  x.fillStyle='#fff'; rr(58,40,140,176,18); x.fill();                 // 手帳本
  x.fillStyle='#3b54d9'; rr(58,40,26,176,12); x.fill();              // 書背
  x.strokeStyle='#c7d0f5'; x.lineWidth=9*s; x.lineCap='round';
  [92,124,156].forEach(y=>{x.beginPath(); x.moveTo(102*s,y*s); x.lineTo(176*s,y*s); x.stroke();});
  x.fillStyle='#e5484d'; x.beginPath(); x.arc(180*s,190*s,34*s,0,Math.PI*2); x.fill();   // 小番茄
  x.fillStyle='#16a34a'; x.beginPath(); x.ellipse(180*s,160*s,12*s,6*s,0,0,Math.PI*2); x.fill();
  return c.toDataURL('image/png');
}
// 視窗樣式：一般模式／動態島。setOptions 換樣式會重新載入頁面，所以每次載入都送同一組
// 動態島：一個透明、沒有邊框、永遠在最上層的視窗，放在螢幕上方正中間。
// 平常只看得到中間的小膠囊，其他透明的地方滑鼠會直接穿過去，點得到後面的視窗。
const ISL={w:460,h:560};
const WIN={normal:{width:1280,height:860,minWidth:420,minHeight:520},
  island:{frame:false,transparent:true,alwaysOnTop:true,dragHeight:0,movable:false,resizable:false,minimizable:false,maximizable:false,fullscreenable:false,hasShadow:false,roundedCorners:true,width:ISL.w,height:ISL.h}};
if(ls('winMode')==='mini') ls('winMode','island');          // 舊的迷你模式直接換成動態島
let winMode=ls('winMode')==='island'?'island':'normal';
async function applyWindow(){
  // 保險：10 秒內重新載入超過 3 次就不再改視窗，避免一直重新整理
  const k='winLoads', now=Date.now(), arr=(jget(k)||[]).filter(t=>now-t<10e3); arr.push(now); ls(k,JSON.stringify(arr));
  if(arr.length>3) return true;
  try{
    // 大小會被 setBounds 改掉，所以不拿來比，只比樣式
    const cur=await DESK.window.getOptions().catch(()=>null), want=WIN[winMode];
    if(cur&&Object.keys(want).filter(key=>key!=='width'&&key!=='height').every(key=>cur.applied?.[key]===want[key])) return true;
    const r=await DESK.window.setOptions(want); return !r.reloading;
  }catch(e){
    if(winMode==='island'){winMode='normal'; ls('winMode',null); document.documentElement.classList.remove('island-mode'); toast('動態島需要「浮在其他視窗上」的權限');}
  }
}
async function setWinMode(m){
  if(!inApp()||m===winMode) return;
  if(m==='island'){
    const st=await DESK.permissions.state('overlay').catch(()=>'unavailable');
    if(st==='prompt'){const r=await DESK.permissions.request(['overlay']).catch(()=>({})); if(r.overlay!=='granted') return toast('沒有允許浮動視窗');}
    else if(st!=='granted') return alert('動態島需要「浮在其他視窗上」的權限，可以在 App 的「權限」裡打開。');
  }
  winMode=m; ls('winMode',m==='island'?'island':null); ls('winLoads',null);
  try{const r=await DESK.window.setOptions(WIN[m]); if(!r.reloading) location.reload();}catch(e){winMode='normal'; ls('winMode',null); alert('沒辦法切換視窗：'+e.message);}
}
// 工作列（Windows 右下角）／選單列（Mac 右上角）圖示
let trayOn=false, trayKey='';
async function updateTray(force){
  if(!inApp()||DPERM['menu-bar']!=='granted') return;
  const run=P.running, st=pStarted(), mac=OS==='darwin';
  const timeTxt=st?`${P.mode==='focus'?'🍅':'☕'} ${fmtClock(pShown())}`:'';
  const key=[run,st,P.mode,winMode,mac?timeTxt:''].join('|'); if(!force&&key===trayKey) return; trayKey=key;
  const t=db.todos.find(x=>x.id===P.todoId);
  try{
    await DESK.tray.set({
      icon:mac?drawIcon(64,true):drawIcon(64), iconIsTemplate:mac,
      title:mac?timeTxt:undefined,
      toolTip:(st?`${timeTxt}${run?'':'（暫停）'}${t?' · '+t.text.slice(0,30):''}`:'番茄鐘沒有在跑')+` · 今日任務 ${dayStat(habitDay()).done}/${dayStat(habitDay()).total}`,
      menu:[
        {label:run?'⏸ 暫停番茄鐘':st?'▶ 繼續番茄鐘':'▶ 開始專注',click:()=>{pStart();}},
        ...(P.mode==='focus'&&st?[{label:'■ 結束並記錄',click:()=>$('pFinish').click()}]:[]),
        {type:'separator'},
        {label:winMode==='island'?'⤢ 回到完整視窗':'🏝 動態島',click:()=>setWinMode(winMode==='island'?'normal':'island')},
        {label:'📒 打開生活手帳',click:()=>{DESK.window.show(); if(winMode==='island') setWinMode('normal');}},
      ]});
    trayOn=true;
  }catch(e){trayOn=false;}
}
// 全域快捷鍵：Alt+Shift+P 開始／暫停番茄鐘（在任何程式裡都能按）
async function setupShortcut(){
  if(!inApp()||DPERM.shortcuts!=='granted') return;
  try{await DESK.globalShortcut.register('Alt+Shift+P',()=>{pStart(); toast(P.running?'🍅 開始專注':'⏸ 已暫停');});}catch(e){}
}
async function refreshPerms(){DPERM=await DESK.permissions.state().catch(()=>({}))||{}; renderPermBar();}
function renderPermBar(){
  const need=['notifications','menu-bar','shortcuts'].filter(p=>DPERM[p]==='prompt');
  $('permBar').classList.toggle('hidden',!inApp()||!need.length||winMode==='island');
}
$('permAsk').onclick=async()=>{
  try{DPERM=await DESK.permissions.request(['notifications','menu-bar','shortcuts']);}catch(e){}
  renderPermBar(); updateTray(true); setupShortcut(); setupIslandKeys();
  if(DPERM.notifications==='granted') DESK.notification.show({body:'📒 生活手帳：通知已開啟，時間到會提醒你'}).catch(()=>{});
};
$('permLater').onclick=()=>$('permBar').classList.add('hidden');
// 番茄鐘時間到 → 系統通知（原本的 notify 只在瀏覽器分頁有用）
// （函式宣告會被提前，所以不能先存原本的 notify 再呼叫，這裡直接重寫）
function notify(msg,title='🍅 番茄鐘'){
  if(winMode==='island'){if(ISET.flash) isFlash(`${title}　${msg}`); if(ISET.sound&&!title.includes('番茄鐘')) beep();}
  if(canNotify()) return DESK.notification.show({body:`${title}　${msg}`.slice(0,300)}).catch(()=>toast(msg));
  try{if('Notification' in window&&Notification.permission==='granted') new Notification(title,{body:msg});}catch(e){}
  if(!document.hidden) toast(`${title}　${msg}`);
}
(async()=>{
  DESK=await cUse('desktop');
  if(!inApp()){
    if((await DESK?.install?.state().catch(()=>''))==='available'){
      const b=$('installBtn'); b.classList.remove('hidden');
      b.onclick=()=>DESK.install.request().then(r=>{if(r==='installed') b.classList.add('hidden');}).catch(()=>{});
    }
    return;
  }
  document.documentElement.classList.add('in-desktop');
  OS=await DESK.os.platform().catch(()=>'');
  if(winMode==='island'){document.documentElement.classList.add('island-mode'); renderIsland();}
  DESK.app.dock.setIcon(drawIcon()).catch(()=>{});
  const ok=await applyWindow();
  if(winMode==='island'&&ok) islandStart();
  $('miniBtn').classList.remove('hidden');
  await refreshPerms();
  updateTray(true); setupShortcut(); setupIslandKeys();
  setInterval(()=>updateTray(),5000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) refreshPerms();});
})();
$('miniBtn').onclick=()=>setWinMode('island');

/* 動態島（只在安裝好的 App 視窗裡，樣子和功能參考 NusaLike）
   收起來：螢幕上方中間的黑色小膠囊，顯示時間、番茄鐘或快到的行程、進度圓環、電量
   展開：400×200 的小卡片，左右切換分頁（今天、專注、喝水、習慣、問答、架子、時鐘），下面一排分頁圖示和 ⚙ 設定
   設定：螢幕中間的設定視窗，左邊分類、右邊選項
   視窗大小永遠剛好等於看得到的東西，不會擋住後面的視窗 */
const IS_PAGES=[['today','📋','今天'],['focus','🍅','專注'],['water','💧','喝水'],['habit','🏃','習慣'],['ask','💬','問答'],['shelf','📥','架子'],['clock','🕐','時鐘']];
const ISET=Object.assign({size:'100',mini:false,date:true,ring:'habit',screen:'cursor',style:'classic',open:'hover',icons:true,speed:'normal',
  glass:true,tint:40,askKey:true,askCtx:true,shelfMax:30,batWarn:true,flash:true,sound:true,pages:null},jget('isSet')||{});
if(!Array.isArray(ISET.pages)) ISET.pages=IS_PAGES.map(p=>({k:p[0],on:true}));
ISET.pages=ISET.pages.filter(x=>IS_PAGES.some(p=>p[0]===x.k));
for(const p of IS_PAGES) if(!ISET.pages.some(x=>x.k===p[0])) ISET.pages.push({k:p[0],on:true});
const isetSave=()=>ls('isSet',JSON.stringify(ISET));
const isPages=()=>{const on=ISET.pages.filter(x=>x.on).map(x=>x.k); return on.length?on:['today'];};
const pageInfo=k=>IS_PAGES.find(p=>p[0]===k);

let isOpen=false, isRect=null, isDisp=null, isCur=null, isLeave=0, isMsg='', isMsgT=0, BAT=null, isPin=false, isMute=false, isSetting=false, isSetSec='general', isDisps=[];
let isTab=isPages().includes(ls('isTab'))?ls('isTab'):isPages()[0];
navigator.getBattery?.().then(b=>{BAT=b;}).catch(()=>{});
const isEsc=t=>esc(String(t??''));
const isH=(id,h)=>{const el=$(id); if(el&&el._h!==h){el._h=h; el.innerHTML=h;}};   // 內容沒變就不重畫，點擊才不會被吃掉
const isZoom=()=>({'100':1,'115':1.15,'130':1.3,'150':1.5}[ISET.size]||1);
function applyLook(){
  const r=document.documentElement;
  r.style.setProperty('--isz',isZoom());
  r.style.setProperty('--isd',ISET.speed==='fast'?'.12s':'.22s');
  r.classList.toggle('is-float',ISET.style==='floating');
  r.classList.toggle('is-noicons',!ISET.icons);
  r.classList.toggle('is-glass',!!ISET.glass);
  r.style.setProperty('--ga',(.7+Math.min(100,Math.max(0,ISET.tint))/100*.3).toFixed(2));   // 色調越高越不透明
}
applyLook();

/* --- 共用的小工具 --- */
function isBat(){   // 桌機沒有電池時瀏覽器會回報「充電中 100%」，這種就不顯示
  if(!BAT||(BAT.charging&&BAT.level>=1&&BAT.chargingTime===0)) return '';
  const p=Math.round(BAT.level*100);
  return `<span class="is-bat${!BAT.charging&&p<=20?' low':''}">${BAT.charging?'⚡':'🔋'}${p}%</span>`;
}
function isHabits(){
  const d=habitDay(); hIdx=new Map(db.hdone.map(r=>[r.id,r]));
  return db.hitems.filter(it=>started(it,d)&&shows(it,d)).map(it=>({it,v:periodVal(d,it),T:tgt(it)}))
    .sort((a,b)=>(a.v>=a.T)-(b.v>=b.T)||(a.it.order||0)-(b.it.order||0));
}
function isNextEv(){
  const ds=todayStr(), now=Date.now();
  return eventsOn(ds).filter(ev=>ev.start).map(ev=>({ev,t:ev.sMs??new Date(`${ds}T${ev.start}:00`).getTime()}))
    .find(x=>x.t+30*6e4>now)||null;
}
function todayTodos(){   // 今天要做的：今天到期或已經逾期的，加上今天完成的
  const ds=todayStr(), list=db.todos.filter(x=>x.due&&(x.due===ds||(!x.done&&x.due<ds)));
  return {done:list.filter(x=>x.done).length,total:list.length};
}
function isRing(){
  let p=null, t='';
  if(ISET.ring==='habit'){const hs=isHabits(); if(hs.length){const d=hs.filter(x=>x.v>=x.T).length; p=d/hs.length; t=`${d}/${hs.length}`;}}
  else if(ISET.ring==='water'){watDay(); p=Math.min(1,WAT.ml/WAT.goal); t=`${Math.round(p*100)}%`;}
  else if(ISET.ring==='todo'){const c=todayTodos(); if(c.total){p=c.done/c.total; t=`${c.done}/${c.total}`;}}
  return p==null?'':`<span class="is-ring" style="--p:${Math.round(p*100)}">${t}</span>`;
}
const isClock=()=>{const d=new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`;};
function isPill(){
  const d=new Date(), clock=`<b class="is-clock">${isClock()}</b>`;
  const st=pStarted(), ne=isNextEv(); let mid='';
  if(isMsg&&Date.now()<isMsgT) mid=`<span class="is-txt">${isEsc(isMsg)}</span>`;
  else if(st) mid=`<span class="is-dot" style="background:${P.mode==='focus'?'#ff5a5f':'#34d399'}"></span><b class="is-num">${fmtClock(pShown())}</b>${P.running?'':'<span class="is-dim">⏸</span>'}<span class="is-txt is-dim">${isEsc(P.mode==='focus'?pTaskTitle(P.todoId)||'專注中':PLABEL[P.mode])}</span>`;
  else if(ne&&ne.t-Date.now()<60*6e4) mid=`<span>📅</span><b class="is-num">${isEsc(ne.ev.start)}</b><span class="is-txt">${isEsc(ne.ev.title)}</span>`;
  else if(ISET.mini) return `<span class="is-mini-pill">${clock}${isRing()}</span>`;
  else if(ISET.date) mid=`<span class="is-txt is-dim">${d.getMonth()+1}/${d.getDate()}（${WD[d.getDay()]}）</span>`;
  return clock+mid+isRing()+isBat();
}
function isFlash(msg){isMsg=msg; isMsgT=Date.now()+6000; renderIsland();}

/* --- 畫面 --- */
function renderIsland(){
  if(winMode!=='island') return;
  if(isSetting){renderSettings(); return;}
  $('island').classList.toggle('open',isOpen);
  isH('isPill',isPill());
  if(isOpen) renderCard();
  isFit();
}
function renderCard(){
  const pages=isPages(); if(!pages.includes(isTab)) isTab=pages[0];
  const d=new Date(), [,,name]=pageInfo(isTab);
  isH('isTitle',name);
  isH('isHeadR',`${ISET.date?`<span class="is-dim">週${WD[d.getDay()]} ${d.getMonth()+1}/${d.getDate()}</span>`:''}<b>${isClock()}</b>${isBat()}`);
  isH('isDock',pages.map(k=>{const [,ic,n]=pageInfo(k); return `<button data-is="tab" data-id="${k}" class="is-dk${k===isTab?' on':''}" title="${n}">${ISET.icons?ic:'<i></i>'}</button>`;}).join('')
    +'<span class="is-dk-sep"></span><button data-is="set" class="is-dk" title="設定">⚙️</button>');
  document.querySelectorAll('#isCard .is-pane').forEach(p=>p.classList.toggle('on',p.dataset.pane===isTab));
  ({today:pgToday,focus:pgFocus,water:pgWater,habit:pgHabit,ask:pgAsk,shelf:pgShelf,clock:pgClock})[isTab]();
}
function isGoTab(t){isTab=t; ls('isTab',t); renderIsland(); if(t==='ask') setTimeout(()=>$('isAskText').focus(),0);}
function isStep(dir){const p=isPages(), i=p.indexOf(isTab); isGoTab(p[(i+dir+p.length)%p.length]);}

function pgToday(){
  const ds=todayStr(), c=todayTodos(), ne=isNextEv();
  isH('isTdL',`<div class="is-big">${c.done}<span class="is-unit">/${c.total}</span></div><div class="is-dim is-s">今天完成的待辦</div>
    <div class="is-s is-ell" style="margin-top:6px">${ne?`📅 <b>${isEsc(ne.ev.start)}</b> ${isEsc(ne.ev.title)}`:'<span class="is-dim">📅 接下來沒有行程</span>'}</div>`);
  const open=db.todos.filter(x=>!x.done).sort(todoCmp);
  const list=[...open.filter(x=>x.due&&x.due<=ds),...open.filter(x=>!(x.due&&x.due<=ds))].slice(0,12);
  isH('isTodo',list.map(x=>`<li><button data-is="tg" data-id="${x.id}" class="is-chk" title="完成"></button><span class="grow is-ell">${isEsc(x.text)}</span>${x.due&&x.due<ds?'<span class="is-red">逾期</span>':x.due===ds&&x.dueTime?`<span class="is-dim">${x.dueTime}</span>`:''}<button data-is="pomo" data-id="${x.id}" class="is-mini" title="用番茄鐘做這項">🍅</button></li>`).join('')||'<li class="is-empty">待辦都做完了 🎉</li>');
}
function pgFocus(){
  const st=pStarted(), focus=P.mode==='focus', up=isUp(), round=(P.cycles%PSET.every)+(focus?1:0)||PSET.every;
  const frac=up?0:1-pLeft()/pDur(P.mode);
  isH('isFcL',`<div class="is-dim is-s">${up?'正計時':PLABEL[P.mode]}・第 ${Math.min(round,PSET.every)}／${PSET.every} 個</div>
    <div class="is-big" style="color:${focus?'#fff':'#34d399'}">${fmtClock(pShown())}</div>
    <div class="is-s">${up?'':`${PSET[P.mode]} 分 `}<span style="color:${P.running?'#34d399':'#8b8bff'}">${P.running?'進行中':st?'暫停':'準備好'}</span></div>
    <div class="is-bar"><i style="width:${Math.round(frac*100)}%;background:${focus?'#ff5a5f':'#34d399'}"></i></div>`);
  const d=habitDay(), logs=db.pomos.filter(x=>x.date===d), min=Math.round(logs.reduce((s,x)=>s+(+x.min||0),0));
  isH('isFcR',`<div class="is-btns"><button data-is="go" class="is-btn is-pri" title="${P.running?'暫停':'開始'}">${P.running?'⏸':'▶'}</button>${focus&&st?'<button data-is="fin" class="is-btn" title="結束並記錄">■</button>':''}<button data-is="preset" class="is-btn" title="重來">↺</button></div>
    <div class="is-seg">${Object.keys(PLABEL).map(m=>`<button data-is="pmode" data-id="${m}" class="${P.mode===m?'on':''}">${PLABEL[m].replace('休息','休')}</button>`).join('')}</div>
    <div class="is-dots">${Array.from({length:PSET.every},(_,i)=>`<i class="${i<P.cycles%PSET.every?'on':''}"></i>`).join('')}</div>
    <div class="is-dim is-s is-ell">今天 ${fmtDur(min)}・${logs.length} 段${focus&&P.todoId?`・${isEsc(pTaskTitle(P.todoId))}`:''}</div>`);
}
function pgHabit(){
  isH('isHab',isHabits().map(({it,v,T})=>`<button data-is="hb" data-id="${it.id}" class="is-chip${v>=T?' done':''}" title="按一下 +${+it.step||1}，右鍵 −1">${isEsc(it.name)} <b>${v>=T&&T===1?'✓':`${v}/${T}`}</b></button>`).join('')||'<span class="is-empty">今天沒有習慣</span>');
}
function isHabStep(it,dir){
  const d=habitDay(), T=tgt(it), cur=getVal(d,it), step=+it.step||1;
  if(T===1&&!isPer(it)) setVal(d,it,dir>0&&!cur?1:0);
  else if(dir<0) setVal(d,it,Math.max(0,cur-step));
  else if(periodVal(d,it)>=T) return isFlash(`${it.name} 已經達成了 🎉`);
  else setVal(d,it,isPer(it)?cur+step:Math.min(T,cur+step));
  renderIsland();
}

/* --- 💧 喝水：在設定的時段內平均安排提醒，喝的量落後才提醒（每台裝置各自記） --- */
const WAT=Object.assign({on:true,goal:2000,cup:250,from:'09:00',to:'21:00',day:'',ml:0,fired:[],snooze:0},jget('isWater')||{});
const watSave=()=>ls('isWater',JSON.stringify(WAT));
const hm2m=hm=>{const [h,m]=String(hm).split(':').map(Number); return (h||0)*60+(m||0);};
const m2hm=m=>pad(Math.floor(m/60)%24)+':'+pad(Math.round(m)%60);
function watDay(){const d=habitDay(); if(WAT.day!==d){Object.assign(WAT,{day:d,ml:0,fired:[],snooze:0}); watSave();}}
function watSlots(){
  const f=hm2m(WAT.from), t=Math.max(f+30,hm2m(WAT.to)), n=Math.max(1,Math.ceil(WAT.goal/Math.max(50,WAT.cup)));
  return Array.from({length:n},(_,i)=>n>1?f+(t-f)*i/(n-1):f);
}
function watAdd(ml){watDay(); WAT.ml=Math.max(0,WAT.ml+ml); WAT.snooze=0; watSave(); if(ml>0&&WAT.ml>=WAT.goal&&WAT.ml-ml<WAT.goal) isFlash('💧 今天喝水目標達成 🎉'); renderIsland();}
function watTick(){
  if(!WAT.on) return; watDay();
  const d=new Date(), now=d.getHours()*60+d.getMinutes();
  watSlots().forEach((m,i)=>{
    if(now<m||now-m>20||WAT.fired.includes(i)) return;
    WAT.fired.push(i); watSave();
    const want=Math.min(WAT.goal,Math.round(WAT.cup*(i+1)));
    if(WAT.ml<want&&!(WAT.snooze>Date.now())) notify(`該喝水了，喝 ${WAT.cup} ml（今天 ${WAT.ml}／${WAT.goal} ml）`,'💧 喝水');
  });
  if(WAT.snooze>0&&Date.now()>=WAT.snooze){WAT.snooze=0; watSave(); notify(`該喝水了（今天 ${WAT.ml}／${WAT.goal} ml）`,'💧 喝水');}
}
setInterval(watTick,30e3); setTimeout(watTick,8000);
function pgWater(){
  watDay();
  const p=Math.min(1,WAT.ml/WAT.goal), d=new Date(), now=d.getHours()*60+d.getMinutes();
  const next=watSlots().find((m,i)=>m>now&&!WAT.fired.includes(i));
  const note=WAT.ml>=WAT.goal?'目標達成 🎉':WAT.snooze>0?`${m2hm((WAT.snooze-new Date().setHours(0,0,0,0))/6e4)} 再提醒`:!WAT.on?'提醒關閉':next!=null?`下次提醒 ${m2hm(next)}`:'今天不再提醒';
  isH('isWaL',`<div class="is-big">${(WAT.ml/1000).toFixed(1)}<span class="is-unit"> / ${(WAT.goal/1000).toFixed(1)} L</span></div>
    <div class="is-dim is-s">今天 ${Math.round(p*100)}%・${note}</div>
    <div class="is-btns" style="margin-top:10px"><button data-is="wadd" data-id="${WAT.cup}" class="is-pill-btn blue">💧 喝 ${WAT.cup} ml</button><button data-is="wadd" data-id="-${WAT.cup}" class="is-pill-btn" title="少記一杯">↶</button><button data-is="wsnz" class="is-pill-btn" title="15 分鐘後再提醒">⏰</button></div>`);
  const C=2*Math.PI*34;
  isH('isWaR',`<svg viewBox="0 0 84 84" width="92" height="92"><circle cx="42" cy="42" r="34" fill="none" stroke="#27272a" stroke-width="8"/>
    <circle cx="42" cy="42" r="34" fill="none" stroke="#3b82f6" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(C*p).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 42 42)"/>
    <text x="42" y="47" text-anchor="middle" fill="#fff" font-size="17" font-weight="800">${Math.round(p*100)}</text><text x="42" y="62" text-anchor="middle" fill="#a1a1aa" font-size="9">%</text></svg>`);
}

/* --- 💬 問答：算式結尾打 = 在本機算；其他問題問 Claude --- */
let isAns={q:'',a:'',busy:false,err:''}, isAskCtl=null;
function calc(src){   // 只接受數字和 + - * / % ^ ( )，自己解析，不用 eval
  const s=src.replace(/[×xX]/g,'*').replace(/÷/g,'/').replace(/[,，\s]/g,''); let i=0;
  const eat=c=>s[i]===c&&++i;
  function num(){
    if(eat('(')){const v=add(); if(!eat(')')) throw 0; return v;}
    if(eat('-')) return -num(); if(eat('+')) return num();
    const m=/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)); if(!m) throw 0; i+=m[0].length;
    let v=+m[0];
    if(s[i]==='%'&&!/[\d.(]/.test(s[i+1]||'')){i++; v/=100;}   // 50% → 0.5；50%3 是取餘數
    return v;
  }
  function pow(){const b=num(); return eat('^')?Math.pow(b,pow()):b;}
  function mul(){let v=pow(); for(;;){if(eat('*')) v*=pow(); else if(eat('/')) v/=pow(); else if(eat('%')) v%=pow(); else return v;}}
  function add(){let v=mul(); for(;;){if(eat('+')) v+=mul(); else if(eat('-')) v-=mul(); else return v;}}
  const v=add(); if(i<s.length||!isFinite(v)) throw 0; return v;
}
function isAskCtx(){
  const ds=todayStr(), d=new Date();
  const todos=db.todos.filter(x=>!x.done).sort(todoCmp).slice(0,15).map(x=>`- ${x.text}${x.due?`（${x.due===ds?'今天':x.due}${x.dueTime?' '+x.dueTime:''}）`:''}`).join('\n')||'（沒有）';
  const evs=eventsOn(ds).map(e=>`- ${e.start||'全天'} ${e.title}`).join('\n')||'（沒有）';
  return `現在是 ${ds} ${pad(d.getHours())}:${pad(d.getMinutes())}（週${WD[d.getDay()]}）。\n使用者還沒完成的待辦：\n${todos}\n今天的行程：\n${evs}`;
}
async function isAsk(q){
  q=q.trim(); if(!q) return;
  if(/[=＝]\s*$/.test(q)){
    try{const v=calc(q.replace(/[=＝]\s*$/,'')); isAns={q,a:String(+v.toPrecision(12)),busy:false,err:''};}
    catch(e){isAns={q,a:'',busy:false,err:'看不懂這個算式，只能用數字和 + − × ÷ % ^ ( )'};}
    return renderIsland();
  }
  if(!SAMPLE){isAns={q,a:'',busy:false,err:'這裡沒辦法使用 Claude'}; return renderIsland();}
  isAskCtl?.abort(); const ctl=isAskCtl=new AbortController();
  isAns={q,a:'',busy:true,err:''}; renderIsland();
  const prompt=`你是螢幕上方動態島裡的小助手。用繁體中文（台灣用語）回答，簡短、純文字、不要用 Markdown。使用者要翻譯時，只輸出翻譯結果。${ISET.askCtx?`需要時可以參考下面的資料。\n\n${isAskCtx()}`:''}\n\n使用者問：${q}`;
  try{
    const r=await SAMPLE(prompt,{modelTier:'quick',cache:false,signal:ctl.signal,onText:({text})=>{if(isAskCtl===ctl){isAns.a=text; renderIsland();}}});
    if(isAskCtl===ctl) isAns.a=r.text;
  }catch(e){if(isAskCtl===ctl) isAns.err=e?.code==='not_granted'?'你沒有允許這個 App 使用 Claude':e?.code==='rate_limited'?'用得太頻繁了，等一下再試':(e?.name==='AbortError'||e?.code==='aborted')?'已停止':(e?.message||String(e));}
  if(isAskCtl===ctl){isAns.busy=false; isAskCtl=null; renderIsland();}
}
function pgAsk(){
  const A=isAns;
  isH('isAns',!A.q?`<div class="is-dim is-s">例如「今天先做哪一項？」「翻譯成英文：明天見」「(120+80)*1.05 =」${ISET.askKey?'<br>在任何地方按 <b>Alt+Shift+Space</b> 都能叫出這裡。':''}</div>`
    :`<div class="is-a">${A.err?`<span class="is-red">${isEsc(A.err)}</span>`:isEsc(A.a)||'<span class="is-dim">想一下…</span>'}</div>
     <div class="is-btns">${A.busy?'<button data-is="astop" class="is-pill-btn">■ 停止</button>':A.a?'<button data-is="acopy" class="is-pill-btn">📋 複製</button>':''}${A.busy?'':'<button data-is="aclr" class="is-pill-btn">清除</button>'}<span class="is-dim is-s is-ell grow">${isEsc(A.q)}</span></div>`);
}
$('isAsk').onsubmit=e=>{e.preventDefault(); const q=$('isAskText').value; if(!q.trim()) return; $('isAskText').value=''; isAsk(q);};

/* --- 📥 架子：在動態島裡按 Ctrl+V，或把文字、圖片拖到動態島上就存起來，點一下複製回剪貼簿 --- */
let SHELF=jget('isShelf')||[];
function shelfSave(){
  for(;;){try{localStorage.setItem('isShelf',JSON.stringify(SHELF)); return;}catch(e){const i=SHELF.findLastIndex(x=>!x.pin); if(i<0) return; SHELF.splice(i,1); isFlash('架子滿了，最舊的被拿掉');}}
}
function shelfPut(item){
  if(item.t==='text'&&!item.v.trim()) return;
  SHELF=SHELF.filter(x=>!(x.t===item.t&&x.v===item.v)); SHELF.unshift({id:uid(),at:Date.now(),...item});
  const pins=SHELF.filter(x=>x.pin); SHELF=[...pins,...SHELF.filter(x=>!x.pin).slice(0,Math.max(3,ISET.shelfMax-pins.length))];
  shelfSave(); isFlash('📥 放到架子上了');
  if(isOpen) isGoTab('shelf');
}
function shelfImg(file){
  if(file.size>8e6) return isFlash('圖片太大了');
  const img=new Image(), url=URL.createObjectURL(file);
  img.onload=()=>{const k=Math.min(1,640/Math.max(img.width,img.height)), c=document.createElement('canvas');
    c.width=Math.round(img.width*k); c.height=Math.round(img.height*k); c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    URL.revokeObjectURL(url); shelfPut({t:'img',v:c.toDataURL('image/jpeg',.85)});};
  img.onerror=()=>{URL.revokeObjectURL(url); isFlash('讀不到這張圖片');};
  img.src=url;
}
function shelfTake(dt){
  if(!dt) return false;
  const files=[...(dt.files||[])].filter(f=>f.type.startsWith('image/'));
  if(files.length){files.forEach(shelfImg); return true;}
  const t=dt.getData('text/plain')||dt.getData('text/uri-list'); if(t){shelfPut({t:'text',v:t.slice(0,5000)}); return true;}
  if(dt.files?.length){isFlash('架子只能放文字和圖片'); return true;}
  return false;
}
document.addEventListener('paste',e=>{
  if(winMode!=='island'||isSetting||e.target.closest?.('input,textarea')) return;
  if(shelfTake(e.clipboardData)) e.preventDefault();
});
$('island').addEventListener('dragover',e=>{e.preventDefault(); isPin=true; if(!isOpen) isSetOpen(true); if(isTab!=='shelf'&&isPages().includes('shelf')) isGoTab('shelf');});
$('island').addEventListener('drop',e=>{e.preventDefault(); isPin=false; shelfTake(e.dataTransfer);});
async function shelfCopy(it){
  try{
    if(it.t==='img'){
      const png=await new Promise((ok,no)=>{const i=new Image(); i.onload=()=>{const c=document.createElement('canvas'); c.width=i.width; c.height=i.height; c.getContext('2d').drawImage(i,0,0); c.toBlob(ok,'image/png');}; i.onerror=no; i.src=it.v;});
      await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);
    } else await navigator.clipboard.writeText(it.v);
    isFlash('📋 已複製');
  }catch(e){isFlash('沒辦法複製'+(it.t==='img'?'圖片':''));}
}
function pgShelf(){
  isH('isShelf',!SHELF.length?`<div class="is-drop"><div style="font-size:22px">📥</div><b>把文字或圖片拖到這裡</b><div class="is-dim is-s">或在這裡按 Ctrl+V・點一下就複製回去</div></div>`
    :`<div class="is-shelf">${SHELF.map(x=>`<div class="is-si${x.pin?' pin':''}"><button data-is="scopy" data-id="${x.id}" class="is-sitem" title="點一下複製">${x.t==='img'?`<img src="${isEsc(x.v)}" alt="">`:`<span>${isEsc(x.v.slice(0,120))}</span>`}</button>
      <button data-is="spin" data-id="${x.id}" class="is-sx l" title="${x.pin?'取消釘選':'釘選'}">📍</button><button data-is="sdel" data-id="${x.id}" class="is-sx" title="拿掉">✕</button></div>`).join('')}</div>`);
}

/* --- 🕐 時鐘：世界時鐘、月相、倒數日 --- */
const CLK=Object.assign({zones:['Asia/Tokyo','Europe/London','America/New_York'],cds:[]},jget('isClock')||{});
const clkSave=()=>ls('isClock',JSON.stringify(CLK));
const ZONES={'Asia/Tokyo':'東京','Asia/Seoul':'首爾','Asia/Shanghai':'上海','Asia/Hong_Kong':'香港','Asia/Singapore':'新加坡','Asia/Bangkok':'曼谷','Asia/Kolkata':'新德里','Asia/Dubai':'杜拜','Europe/London':'倫敦','Europe/Paris':'巴黎','Europe/Berlin':'柏林','Europe/Moscow':'莫斯科','America/New_York':'紐約','America/Chicago':'芝加哥','America/Los_Angeles':'洛杉磯','America/Vancouver':'溫哥華','America/Sao_Paulo':'聖保羅','Australia/Sydney':'雪梨','Pacific/Auckland':'奧克蘭','Pacific/Honolulu':'檀香山','UTC':'UTC'};
function moon(d=new Date()){   // 月齡：以 2000-01-06 18:14 UTC 的新月為基準
  const L=29.530589, age=((d.getTime()/864e5-10962.76)%L+L)%L;
  const icons=['🌑','🌒','🌓','🌔','🌕','🌖','🌗','🌘'], names=['新月','眉月','上弦月','盈凸月','滿月','虧凸月','下弦月','殘月'];
  const k=Math.round(age/L*8)%8, lit=Math.round((1-Math.cos(age/L*2*Math.PI))/2*100);
  return {icon:icons[k],name:names[k],age:age.toFixed(1),lit,toFull:Math.round(((L/2-age)+L)%L)};
}
function zoneTime(z){
  const now=new Date(), wall=tz=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'}).formatToParts(now).map(x=>[x.type,x.value])); return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute);};
  const there=wall(z), here=wall(undefined), diff=Math.round((there-here)/36e5*2)/2, t=new Date(there);
  const dd=Math.round((new Date(there).setUTCHours(0,0,0,0)-new Date(here).setUTCHours(0,0,0,0))/864e5);
  return {hm:pad(t.getUTCHours())+':'+pad(t.getUTCMinutes()),diff:diff===0?'同時區':`${diff>0?'+':''}${diff} 小時`,day:dd>0?'明天':dd<0?'昨天':''};
}
const cdDays=c=>Math.round((new Date(c.date+'T00:00')-new Date(todayStr()+'T00:00'))/864e5);
function pgClock(){
  const m=moon(), cd=[...CLK.cds].filter(c=>cdDays(c)>=0).sort((a,b)=>a.date.localeCompare(b.date))[0];
  isH('isClk',`<div class="is-clocks">${CLK.zones.slice(0,3).map(z=>{const t=zoneTime(z); return `<div class="is-zone"><div class="is-dim">${isEsc(ZONES[z]||z)}</div><b>${t.hm}</b><div class="is-dim">${t.day} ${t.diff}</div></div>`;}).join('')||'<div class="is-empty">到設定裡加城市</div>'}</div>
    <div class="is-cl2"><div class="is-zone grow">${m.icon} <b class="is-inl">${m.name}</b><div class="is-dim">亮 ${m.lit}%${m.toFull?`・${m.toFull} 天後滿月`:''}</div></div>
    <div class="is-zone grow">⏳ ${cd?`<b class="is-inl">${cdDays(cd)||'今天'}</b>${cdDays(cd)?' 天':''}<div class="is-dim is-ell">${isEsc(cd.name)}</div>`:'<div class="is-dim">到設定裡加倒數日</div>'}</div></div>`);
}

/* --- 點擊 --- */
$('island').addEventListener('click',e=>{
  if(!isOpen&&e.target.closest('#isPill')){isSetOpen(true); return;}
  const b=e.target.closest('[data-is]'); if(!b) return;
  const id=b.dataset.id;
  switch(b.dataset.is){
    case 'go': pStart(); break;
    case 'fin': $('pFinish').click(); break;
    case 'preset': if(P.running) pPause(); pSetMode(P.mode); break;
    case 'pmode': if(P.running) isFlash('先暫停番茄鐘再換模式'); else pSetMode(id); break;
    case 'tg': toggleTodo(id); isFlash('✅ 完成一項待辦'); break;
    case 'pomo': P.todoId=id; if(!P.running&&P.mode!=='focus') pSetMode('focus'); pSave(); if(!P.running) pStart(); if(isPages().includes('focus')) return isGoTab('focus'); break;
    case 'hb': {const it=db.hitems.find(x=>x.id===id); if(it) isHabStep(it,1); break;}
    case 'tab': return isGoTab(id);
    case 'prev': return isStep(-1);
    case 'next': return isStep(1);
    case 'set': return openSettings();
    case 'wadd': watAdd(+id); break;
    case 'wsnz': WAT.snooze=Date.now()+15*6e4; watSave(); isFlash('⏰ 15 分鐘後再提醒你喝水'); break;
    case 'astop': isAskCtl?.abort(); break;
    case 'acopy': navigator.clipboard.writeText(isAns.a).then(()=>isFlash('📋 已複製答案'),()=>isFlash('沒辦法複製')); break;
    case 'aclr': isAns={q:'',a:'',busy:false,err:''}; $('isAskText').focus(); break;
    case 'scopy': {const it=SHELF.find(x=>x.id===id); if(it) shelfCopy(it); break;}
    case 'spin': {const it=SHELF.find(x=>x.id===id); if(it){it.pin=!it.pin; shelfSave();} break;}
    case 'sdel': SHELF=SHELF.filter(x=>x.id!==id); shelfSave(); break;
  }
  renderIsland();
});
$('island').addEventListener('contextmenu',e=>{
  const b=e.target.closest('[data-is="hb"]'); if(!b) return; e.preventDefault();
  const it=db.hitems.find(x=>x.id===b.dataset.id); if(it) isHabStep(it,-1);
});
$('island').addEventListener('wheel',e=>{   // 在卡片上橫向滑動（觸控板左右滑）也能換頁
  if(!isOpen||Math.abs(e.deltaX)<30||Math.abs(e.deltaX)<Math.abs(e.deltaY)) return;
  const now=Date.now(); if(now-(isStep.t||0)<500) return; isStep.t=now; isStep(e.deltaX>0?1:-1);
},{passive:true});
$('isAdd').onsubmit=e=>{e.preventDefault();
  const text=$('isAddText').value.trim(); if(!text) return;
  db.todos.push({id:uid(),text,due:todayStr(),dueTime:'',pri:2,done:false,created:Date.now()});
  $('isAddText').value=''; save(); isFlash('➕ 加到今天的待辦'); };

/* --- 視窗大小和滑鼠 --- */
function isFit(){
  if(!isRect||isSetting) return;
  const el=isOpen?$('isCard'):$('isPill'), z=isZoom();     // 不用 getBoundingClientRect：展開動畫的縮放會讓它量錯
  const w=Math.ceil(el.offsetWidth*z), h=Math.ceil((el.offsetHeight+(ISET.style==='floating'?8:0))*z);
  const b={x:Math.round(isRect.cx-w/2),y:isRect.y,width:w,height:h};
  if(isCur&&['x','y','width','height'].every(k=>isCur[k]===b[k])) return;
  isCur=b; DESK.window.setBounds(b).catch(()=>{});
}
function isSetOpen(o){
  if(o===isOpen) return; isOpen=o; isLeave=0;
  renderIsland();
}
// 正在打字、Claude 正在回答、或有對話框時，滑鼠離開也不要收起來
const isBusy=()=>{const a=document.activeElement; return a?.closest?.('#island')&&/INPUT|SELECT/.test(a.tagName)&&a.value||isAns.busy||document.querySelector('.modal-bg:not(.hidden)');};
async function isTick(){
  if(winMode!=='island'||!isCur||isSetting) return;
  const c=await DESK.screen.getCursorScreenPoint().catch(()=>null); if(!c) return;
  const r=isCur, m=isOpen?10:6;
  const inside=c.x>=r.x-m&&c.x<=r.x+r.width+m&&c.y>=r.y-2&&c.y<=r.y+r.height+m;
  const onTop=c.y<=isRect.y+2&&Math.abs(c.x-isRect.cx)<=200;      // 碰到螢幕最上緣（中間這一段）
  if(isMute){ if(!inside&&!onTop) isMute=false; return; }       // 按 Esc 收起來後，滑鼠要先離開才會再展開
  if(!isOpen){ if(ISET.open==='hover'&&(inside||onTop)) isSetOpen(true); return; }
  if(inside&&isPin) isPin=false;                                // 用快捷鍵叫出來的：滑鼠進來過再離開才收
  if(inside||onTop||isPin||isBusy()){isLeave=0; return;}
  if(!isLeave) isLeave=Date.now();
  else if(Date.now()-isLeave>450) isSetOpen(false);
}
async function isPlace(){   // 決定動態島放在哪個螢幕
  try{
    isDisps=await DESK.screen.getAllDisplays();
    const c=await DESK.screen.getCursorScreenPoint().catch(()=>({x:0,y:0}));
    const inD=d=>c.x>=d.bounds.x&&c.x<d.bounds.x+d.bounds.width&&c.y>=d.bounds.y&&c.y<d.bounds.y+d.bounds.height;
    const d=(ISET.screen!=='cursor'&&isDisps.find(d=>String(d.id)===String(ISET.screen)))||isDisps.find(inD)||isDisps.find(d=>d.bounds.x===0&&d.bounds.y===0)||isDisps[0];
    isDisp=d; isRect={cx:d.workArea.x+d.workArea.width/2,y:d.workArea.y}; isCur=null;
  }catch(e){isRect=null;}
}
async function islandStart(){
  await isPlace(); if(!isRect) return;
  renderIsland();
  setInterval(isTick,120);
}
setInterval(()=>{if(winMode==='island') renderIsland();},500);

/* --- 🔋 電池提示：快沒電、電量很低、充飽了 --- */
let batWarn=null;
function batCheck(){
  if(!BAT||!inApp()||!ISET.batWarn||(BAT.charging&&BAT.level>=1&&BAT.chargingTime===0&&batWarn===null)) return;   // 桌機沒有電池
  const p=Math.round(BAT.level*100), k=BAT.charging?(p>=100?'full':''):(p<=10?'crit':p<=20?'low':'');
  if(k===batWarn) return; const first=batWarn===null; batWarn=k;
  if(first&&k==='full') return;
  if(k==='low') notify(`電量剩 ${p}%，該插電了`,'🔋 電池');
  if(k==='crit') notify(`電量只剩 ${p}%，快插電！`,'🪫 電池');
  if(k==='full') notify('充飽了，可以拔掉充電線','🔌 電池');
}
navigator.getBattery?.().then(b=>{b.addEventListener('levelchange',batCheck); b.addEventListener('chargingchange',batCheck); setTimeout(batCheck,3000);}).catch(()=>{});

/* --- 快捷鍵：Alt+Shift+Space 在任何地方叫出問答；Esc 收起來 --- */
const ASK_KEY='Alt+Shift+Space';
async function setupIslandKeys(){
  if(!inApp()||winMode!=='island') return;
  try{await DESK.globalShortcut.unregister(ASK_KEY);}catch(e){}
  if(!ISET.askKey||DPERM.shortcuts!=='granted') return;
  try{await DESK.globalShortcut.register(ASK_KEY,async()=>{
    if(isSetting) closeSettings();
    await DESK.window.show().catch(()=>{}); isMute=false; isPin=true; isSetOpen(true);
    if(!isPages().includes('ask')) return; isGoTab('ask'); window.focus(); $('isAskText').focus();
  });}catch(e){}
}
document.addEventListener('keydown',e=>{
  if(winMode!=='island'||e.key!=='Escape'||document.querySelector('.modal-bg:not(.hidden)')) return;
  if(isSetting) return closeSettings();
  document.activeElement?.blur?.(); isPin=false; isMute=true; isSetOpen(false);
});

/* ===== 動態島的設定視窗 ===== */
const ST_SEC=[['general','⚙️','一般','#8e8e93'],['display','🖥️','顯示','#5e5ce6'],['pages','📑','分頁','#0a84ff'],['look','🌗','外觀','#48484a'],
  ['ask','💬','問答','#5e5ce6'],['todo','✅','待辦與行程','#30d158'],['focus','🍅','番茄鐘','#bf5af2'],['water','💧','喝水','#0a84ff'],
  ['shelf','📥','架子','#ff9f0a'],['clock','🕐','時鐘','#32ade6'],['hud','🔔','提示','#ff453a'],['about','ℹ️','關於','#8e8e93']];
async function openSettings(){
  isSetting=true; isOpen=false; document.documentElement.classList.add('is-setting');
  if(isDisp){const w=Math.min(720,isDisp.workArea.width-40), h=Math.min(540,isDisp.workArea.height-40);
    isCur={x:Math.round(isDisp.workArea.x+(isDisp.workArea.width-w)/2),y:Math.round(isDisp.workArea.y+(isDisp.workArea.height-h)/2),width:w,height:h};
    await DESK.window.setBounds(isCur).catch(()=>{});}
  renderSettings();
}
function closeSettings(){
  isSetting=false; isCur=null; isMute=true; document.documentElement.classList.remove('is-setting');
  document.activeElement?.blur?.(); renderIsland();
}
const stRow=(label,sub,ctl)=>`<div class="st-row"><div class="grow"><div>${label}</div>${sub?`<div class="st-sub">${sub}</div>`:''}</div>${ctl}</div>`;
const stSw=(k,on,label,sub='')=>stRow(label,sub,`<label class="st-sw"><input type="checkbox" data-set="${k}"${on?' checked':''}><i></i></label>`);
const stSeg=(k,cur,opts,label,sub='')=>stRow(label,sub,`<div class="st-seg">${opts.map(([v,t])=>`<button data-seg="${k}" data-v="${v}" class="${String(cur)===String(v)?'on':''}">${t}</button>`).join('')}</div>`);
const stNum=(k,v,label,unit,min,max,step=1,sub='')=>stRow(label,sub,`<span class="st-num"><input type="number" data-set="${k}" value="${v}" min="${min}" max="${max}" step="${step}"> ${unit}</span>`);
const stTime=(k,v,label,sub='')=>stRow(label,sub,`<input type="time" class="st-in" data-set="${k}" value="${v}">`);
const stGrp=(title,inner)=>`${title?`<div class="st-h">${title}</div>`:''}<div class="st-grp">${inner}</div>`;
const stBtn=(act,label,cls='')=>`<button class="st-btn ${cls}" data-st="${act}">${label}</button>`;
function stSection(s){
  switch(s){
    case 'general': return stGrp('大小',stSeg('i.size',ISET.size,[['100','100%'],['115','115%'],['130','130%'],['150','150%']],'動態島的大小','字太小看不清楚時調大'))
      +stGrp('膠囊',stSw('i.mini',ISET.mini,'迷你膠囊','沒有番茄鐘、行程或提示時，只顯示時間和圓環')+stSw('i.date',ISET.date,'日期','膠囊和卡片上顯示今天的日期'))
      +stGrp('視窗',stRow('回到完整的生活手帳','動態島會關掉，換成一般的視窗',stBtn('full','切換')));
    case 'display': return stGrp('時鐘旁邊的圓環',`<div class="st-cards">${[['habit','🏃','習慣','今天完成幾項'],['water','💧','喝水','今天喝了多少'],['todo','✅','待辦','今天完成幾項'],['off','⭕','不顯示','只有時間']].map(([v,ic,t,sub])=>`<button class="st-card${ISET.ring===v?' on':''}" data-seg="i.ring" data-v="${v}"><div class="st-prev">${ic} <b>10:08</b></div><b>${t}</b><div class="st-sub">${sub}</div></button>`).join('')}</div>`)
      +stGrp('動態島要在哪個螢幕',`<div class="st-screens"><button class="st-scr${ISET.screen==='cursor'?' on':''}" data-seg="i.screen" data-v="cursor"><b>🖱</b><div>滑鼠所在的螢幕</div><div class="st-sub">打開 App 時決定</div></button>${isDisps.map((d,i)=>`<button class="st-scr${String(ISET.screen)===String(d.id)?' on':''}" data-seg="i.screen" data-v="${d.id}"><b>${i+1}</b><div>${d.bounds.width}×${d.bounds.height}</div><div class="st-sub">${d.bounds.x===0&&d.bounds.y===0?'主螢幕':isEsc(d.label||'')}</div></button>`).join('')}</div>`);
    case 'pages': return `<div class="st-sub" style="margin:0 0 10px">動態島依照這個順序顯示分頁，用 ↑↓ 調整順序。</div>`+stGrp('',ISET.pages.map((p,i)=>{const [,ic,n]=pageInfo(p.k); return `<div class="st-row"><span class="st-idx">${p.on?i+1:''}</span><span class="st-pg">${ic}</span><div class="grow${p.on?'':' st-off'}">${n}</div><button class="st-mv" data-st="up" data-id="${p.k}"${i?'':' disabled'}>↑</button><button class="st-mv" data-st="down" data-id="${p.k}"${i<ISET.pages.length-1?'':' disabled'}>↓</button><label class="st-sw"><input type="checkbox" data-pg="${p.k}"${p.on?' checked':''}><i></i></label></div>`;}).join(''));
    case 'look': return stGrp('樣式',`<div class="st-cards two">${[['classic','經典','貼齊螢幕上緣'],['floating','浮動','離上緣一點點，四個角都是圓的']].map(([v,t,sub])=>`<button class="st-card${ISET.style===v?' on':''}" data-seg="i.style" data-v="${v}"><div class="st-prev ${v}"><span>● 10:08</span></div><b>${t}</b><div class="st-sub">${sub}</div></button>`).join('')}</div>`)
      +stGrp('毛玻璃',stSw('i.glass',ISET.glass,'毛玻璃','半透明的玻璃質感、細白邊和光澤')+stNum('i.tint',ISET.tint,'玻璃色調','%',0,100,10,'越高越暗、越不透明'))
      +stGrp('展開',stSeg('i.open',ISET.open,[['hover','滑鼠移上去'],['click','點一下']],'怎麼展開動態島')+stSw('i.icons',ISET.icons,'分頁圖示','卡片下面顯示分頁的圖示；關掉的話只顯示小圓點'))
      +stGrp('動畫',stSeg('i.speed',ISET.speed,[['normal','一般'],['fast','快']],'展開的速度'));
    case 'ask': return stGrp('問答',stSw('i.askKey',ISET.askKey,'Alt+Shift+Space 叫出問答','在任何程式裡按都可以；需要允許「全域快捷鍵」')+stSw('i.askCtx',ISET.askCtx,'讓 Claude 看今天的待辦和行程','問「今天先做哪一項？」這類問題時比較準'))
      +stGrp('',stRow('算式','結尾打 = 就直接在電腦上算，例如 (120+80)*1.05 =',''));
    case 'todo': return stGrp('手機',stSw('r.phone',REM.phone,'同時提醒手機','寫進 Google 日曆，手機的日曆 App 會準時跳通知；做完了會自動刪掉'))
      +stGrp('提醒',stSw('r.ev',REM.ev,'行程開始前提醒','本機和 Google 日曆的行程')+stNum('r.evLead',REM.evLead,'提前','分鐘',0,180)
        +stSw('r.todo',REM.todo,'待辦截止前提醒')+stNum('r.todoLead',REM.todoLead,'提前','分鐘',0,1440,5)
        +stSw('r.supp',REM.supp,'習慣的提醒時間','每個習慣自己設定的時間到了、還沒做完才提醒')
        +stSw('r.daily',REM.daily,'晚上檢查今日任務')+stTime('r.dailyT',REM.dailyT,'時間'))
      +stGrp('休息',stSw('r.move',REM.move,'定時提醒起來動一動')+stNum('r.moveEvery',REM.moveEvery,'每隔','分鐘',15,240,15));
    case 'focus': return stGrp('時間長度',stNum('p.focus',PSET.focus,'專注','分鐘',1,180)+stNum('p.short',PSET.short,'短休息','分鐘',1,60)+stNum('p.long',PSET.long,'長休息','分鐘',1,90)+stNum('p.every',PSET.every,'幾個專注之後長休息','個',2,8))
      +stGrp('選項',stSw('p.auto',PSET.auto,'自動開始下一段','專注結束自動開始休息，休息結束自動開始專注')+stSw('p.countUp',PSET.countUp,'正計時','不倒數，從 0 開始算'));
    case 'water': return stGrp('喝水',stSw('w.on',WAT.on,'提醒喝水','在下面的時段內平均安排提醒；喝的量落後才會提醒')+stNum('w.goal',WAT.goal,'每天目標','ml',500,6000,100)+stNum('w.cup',WAT.cup,'一杯','ml',50,1000,50))
      +stGrp('提醒時段',stTime('w.from',WAT.from,'從')+stTime('w.to',WAT.to,'到'));
    case 'shelf': return stGrp('架子',stSeg('i.shelfMax',ISET.shelfMax,[[10,'10'],[20,'20'],[30,'30'],[50,'50']],'最多放幾項','釘選的不算在內，超過時最舊的會被拿掉')
      +stRow('清空架子',`現在有 ${SHELF.length} 項，釘選的會留下`,stBtn('shelfclr','清空','red')));
    case 'clock': return stGrp('世界時鐘（卡片上顯示前 3 個）',CLK.zones.map((z,i)=>{const t=zoneTime(z); return `<div class="st-row"><div class="grow">${isEsc(ZONES[z]||z)} <span class="st-sub">${t.hm}・${t.diff}</span></div><button class="st-mv" data-st="zup" data-id="${isEsc(z)}"${i?'':' disabled'}>↑</button><button class="st-mv" data-st="zdel" data-id="${isEsc(z)}">✕</button></div>`;}).join('')
        +`<div class="st-row"><select class="st-in grow" id="stZone"><option value="">＋ 加一個城市</option>${Object.entries(ZONES).filter(([z])=>!CLK.zones.includes(z)).map(([z,n])=>`<option value="${z}">${n}</option>`).join('')}</select></div>`)
      +stGrp('倒數日',[...CLK.cds].sort((a,b)=>a.date.localeCompare(b.date)).map(c=>{const n=cdDays(c); return `<div class="st-row"><div class="grow">${isEsc(c.name)} <span class="st-sub">${c.date}・${n>0?`還有 ${n} 天`:n===0?'今天':`過了 ${-n} 天`}</span></div><button class="st-mv" data-st="cdel" data-id="${c.id}">✕</button></div>`;}).join('')
        +`<form class="st-row" id="stCd"><input class="st-in grow" name="n" placeholder="名稱，例如：旅行" autocomplete="off"><input class="st-in" type="date" name="d"><button class="st-btn">加入</button></form>`);
    case 'hud': return stGrp('在動態島上',stSw('i.flash',ISET.flash,'顯示提醒','提醒來的時候，膠囊上會顯示幾秒')+stSw('i.sound',ISET.sound,'提醒音效','番茄鐘以外的提醒也會響一聲'))
      +stGrp('電池',stSw('i.batWarn',ISET.batWarn,'電池提醒','剩 20%、剩 10% 和充飽的時候提醒（桌機沒有電池就不會）'));
    case 'about': return `<div class="st-about"><div style="font-size:40px">📒</div><b>生活手帳・動態島</b><div class="st-sub">功能參考 NusaLike，從頭寫的；資料跟生活手帳同一份</div></div>`
      +stGrp('快速鍵',stRow('Alt+Shift+Space','叫出問答','')+stRow('Alt+Shift+P','開始／暫停番茄鐘','')+stRow('Esc','收起動態島、關掉設定',''))
      +stGrp('只存在這台電腦的資料',stRow('喝水紀錄、架子、時鐘、動態島設定','不會同步到其他裝置',''))
      +stGrp('',stRow('回到完整的生活手帳','',stBtn('full','切換')));
  }
  return '';
}
function renderSettings(){
  const a=document.activeElement; if(a?.closest?.('#isSet')&&/INPUT|SELECT/.test(a.tagName)&&a.type!=='checkbox') return;
  const [,,name]=ST_SEC.find(x=>x[0]===isSetSec);
  isH('isSetNav',ST_SEC.map(([k,ic,n,c])=>`<button class="st-nav${k===isSetSec?' on':''}" data-st="sec" data-id="${k}"><span class="st-ic" style="background:${c}">${ic}</span>${n}</button>`).join(''));
  isH('isSetMain',`<button class="st-close" data-st="close" title="關閉（Esc）">✕</button><h2>${name}</h2>${stSection(isSetSec)}`);
}
const ST_OBJ=()=>({i:[ISET,isetSave],w:[WAT,watSave],p:[PSET,()=>{pSaveSet(); if(!P.running&&!pStarted()) pSetMode(P.mode);}],r:[REM,()=>ls('remSet',JSON.stringify(REM))]});
function stApply(k,v){
  const [o,f]=k.split('.'), [obj,saveFn]=ST_OBJ()[o]||[]; if(!obj) return;
  const old=obj[f];
  if(typeof old==='number'){v=+v; if(!isFinite(v)) return;}
  obj[f]=v; saveFn();
  if(k==='i.screen') isPlace();
  if(k==='i.askKey') setupIslandKeys();
  if(o==='r'){if(REM.phone) phSync(true); else phClear();}
  applyLook(); renderSettings();
}
$('isSet').addEventListener('click',e=>{
  const sg=e.target.closest('[data-seg]'); if(sg) return stApply(sg.dataset.seg,sg.dataset.v);
  const b=e.target.closest('[data-st]'); if(!b) return;
  const id=b.dataset.id, P_=ISET.pages, i=P_.findIndex(x=>x.k===id);
  switch(b.dataset.st){
    case 'close': return closeSettings();
    case 'sec': isSetSec=id; if(id==='display') isPlace().then(renderSettings); break;
    case 'full': return setWinMode('normal');
    case 'up': if(i>0){[P_[i-1],P_[i]]=[P_[i],P_[i-1]]; isetSave();} break;
    case 'down': if(i>=0&&i<P_.length-1){[P_[i+1],P_[i]]=[P_[i],P_[i+1]]; isetSave();} break;
    case 'shelfclr': SHELF=SHELF.filter(x=>x.pin); shelfSave(); break;
    case 'zup': {const j=CLK.zones.indexOf(id); if(j>0){[CLK.zones[j-1],CLK.zones[j]]=[CLK.zones[j],CLK.zones[j-1]]; clkSave();} break;}
    case 'zdel': CLK.zones=CLK.zones.filter(z=>z!==id); clkSave(); break;
    case 'cdel': CLK.cds=CLK.cds.filter(c=>c.id!==id); clkSave(); break;
    default: return;
  }
  renderSettings();
});
$('isSet').addEventListener('change',e=>{
  const t=e.target;
  if(t.dataset.pg){const p=ISET.pages.find(x=>x.k===t.dataset.pg); if(p){p.on=t.checked; isetSave();} return renderSettings();}
  if(t.id==='stZone'&&t.value){CLK.zones.push(t.value); clkSave(); t.blur(); return renderSettings();}
  if(t.dataset.set){const v=t.type==='checkbox'?t.checked:t.value; if(t.type!=='checkbox') t.blur(); stApply(t.dataset.set,v);}
});
$('isSet').addEventListener('submit',e=>{
  if(e.target.id!=='stCd') return; e.preventDefault();
  const f=e.target.elements, n=f.n.value.trim(), d=f.d.value; if(!n||!d) return f[n?'d':'n'].focus();
  CLK.cds.push({id:uid(),name:n,date:d}); clkSave(); document.activeElement.blur(); renderSettings();
});

/* ===== 4. 提醒 ===== */
const REM_DEF={phone:true,ev:true,evLead:10,todo:true,todoLead:60,supp:true,daily:true,dailyT:'21:30',move:false,moveEvery:60,moveFrom:'09:00',moveTo:'22:00'};
const REM=Object.assign({},REM_DEF,jget('remSet')||{});
const remSent=jget('remSent')||{};    // 已經提醒過的（每台裝置各自記），避免重複
const hmNow=()=>{const d=new Date(); return pad(d.getHours())+':'+pad(d.getMinutes());};
const inWin=(hm,mins=15)=>{const [h,m]=hm.split(':').map(Number), d=new Date(), t=new Date(d); t.setHours(h,m,0,0); return d>=t&&d-t<mins*6e4;};
function remOnce(key,msg,title){
  if(remSent[key]) return; remSent[key]=Date.now();
  const old=Date.now()-14*864e5; for(const k in remSent) if(remSent[k]<old) delete remSent[k];
  ls('remSent',JSON.stringify(remSent)); notify(msg,title);
}
function remTick(){
  const now=Date.now(), today=habitDay();
  if(REM.ev&&REM.evLead>=0){   // 行程（本機＋Google 日曆）開始前提醒
    const ds=todayStr();
    for(const ev of eventsOn(ds)){
      if(!ev.start) continue;
      const st=ev.sMs??new Date(`${ds}T${ev.start}:00`).getTime(), lead=REM.evLead*6e4;
      if(st-now<=lead&&st-now>lead-10*6e4) remOnce(`ev|${ev.id}|${st}`,`${ev.start}「${ev.title}」${REM.evLead?`${REM.evLead} 分鐘後開始`:'現在開始'}`,'📅 行程');
    }
  }
  if(REM.todo) for(const t of db.todos){
    if(t.done) continue; const dl=deadline(t); if(!dl) continue;
    const lead=REM.todoLead*6e4;
    if(lead&&dl-now<=lead&&dl-now>lead-15*6e4) remOnce(`td|${t.id}|${dl}|lead`,`「${t.text}」還有 ${fmtDur((dl-now)/6e4)} 截止`,'⏰ 待辦');
    if(dl<=now&&now-dl<10*6e4) remOnce(`td|${t.id}|${dl}|due`,`「${t.text}」已經到截止時間了`,'⏰ 待辦');
  }
  if(REM.supp){   // 每個習慣自己設的提醒時間：時間到、這一期還沒做完才提醒
    hIdx=new Map(db.hdone.map(r=>[r.id,r]));
    for(const it of db.hitems) for(const t of it.times||[]){
      if(!inWin(t)||!shows(it,today)) continue;
      const v=periodVal(today,it), T=tgt(it); if(v>=T) continue;
      remOnce(`hb|${today}|${it.id}|${t}`,`${t}　${it.name}${T>1?`（${isPer(it)?(it.freq==='week'?'本週':'本月'):'今天'} ${v}/${T}${it.unit?' '+it.unit:''}）`:''}`,'⏰ 習慣');
    }
  }
  if(REM.daily&&inWin(REM.dailyT)){
    const st=dayStat(today);
    if(st.total&&st.done<st.total) remOnce(`dy|${today}`,`今天還有 ${st.total-st.done} 項任務沒完成（${st.done}/${st.total}）`,'🏃 今日任務');
  }
  if(REM.move&&REM.moveEvery>0){
    const hm=hmNow();
    if(hm>=REM.moveFrom&&hm<REM.moveTo){
      const slot=Math.floor(now/(REM.moveEvery*6e4));
      if(!remSent['mv|last']) remSent['mv|last']=slot;
      if(slot!==remSent['mv|last']){remSent['mv|last']=slot; ls('remSent',JSON.stringify(remSent)); notify('起來動一動、喝口水 💧','🧘 休息一下');}
    }
  }
}
setInterval(remTick,30e3); setTimeout(remTick,5000);
function openRem(){
  $('rmPhone').checked=REM.phone; phNote();
  $('rmEv').checked=REM.ev; $('rmEvLead').value=REM.evLead;
  $('rmTodo').checked=REM.todo; $('rmLead').value=REM.todoLead;
  $('rmSupp').checked=REM.supp;
  $('rmDaily').checked=REM.daily; $('rmDailyT').value=REM.dailyT;
  $('rmMove').checked=REM.move; $('rmEvery').value=REM.moveEvery; $('rmFrom').value=REM.moveFrom; $('rmTo').value=REM.moveTo;
  $('rmNote').textContent=inApp()?(canNotify()?'✅ 通知已開啟。App 開著（或縮到右下角工作列）時才會提醒。':'⚠️ 還沒有允許通知，按下面的「允許通知」。'):'💡 系統通知只在電腦的 Claude App 版有。這裡（手機、瀏覽器）只有開著畫面時會跳出提示。';
  $('rmPerm').classList.toggle('hidden',!inApp()||canNotify());
  $('rmModal').classList.remove('hidden');
}
$('remBtn').onclick=openRem;
$('rmClose').onclick=()=>$('rmModal').classList.add('hidden');
$('rmModal').onclick=e=>{if(e.target.id==='rmModal') $('rmModal').classList.add('hidden');};
$('rmPerm').onclick=async()=>{await $('permAsk').onclick(); openRem();};
$('rmTest').onclick=()=>notify('這是測試通知，提醒會長這樣','📒 生活手帳');
$('rmForm').onchange=()=>{
  Object.assign(REM,{ev:$('rmEv').checked,evLead:Math.max(0,+$('rmEvLead').value||0),todo:$('rmTodo').checked,todoLead:Math.max(0,+$('rmLead').value||0),supp:$('rmSupp').checked,
    daily:$('rmDaily').checked,dailyT:$('rmDailyT').value||REM.dailyT,
    phone:$('rmPhone').checked,move:$('rmMove').checked,moveEvery:Math.max(15,+$('rmEvery').value||60),moveFrom:$('rmFrom').value||'09:00',moveTo:$('rmTo').value||'22:00'});
  ls('remSet',JSON.stringify(REM));
  if(REM.phone) phSync(true); else phClear(); phNote();
};

/* ===== 4b. 📱 手機提醒：把接下來 3 天的提醒寫進 Google 日曆，手機的日曆 App（例如 Samsung 日曆）會準時跳通知 =====
   - 每個提醒是一個 5 分鐘、「空閒」的事件，備註裡有 #生活手帳提醒 key=…，App 的行事曆不會顯示它們
   - 做完了（待辦勾掉、習慣達成、今日任務完成）就自動刪掉，手機就不會響
   - 有一個叫「生活手帳提醒」的 Google 日曆就寫到那裡（可以單獨隱藏），沒有就寫到主要日曆
   - 兩台電腦都開著也沒關係：用 key 對照，不會重複；只有標題或內容變了才重建 */
const PH_TAG='#生活手帳提醒', PH_CAL_NAME='生活手帳提醒';
const PH={busy:false,hash:'',full:0,n:0,at:0,err:''};
const phDev=()=>{let d=ls('devId'); if(!d){d=uid(); ls('devId',d);} return d;};
function phCal(){const c=G.cals.find(c=>c.name===PH_CAL_NAME&&canWrite(c)); return c?.id||G.cals.find(c=>c.primary)?.id||'primary';}
const phFmt=ms=>{const d=new Date(ms); return `${d.getMonth()+1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;};
function phWanted(){
  const out=new Map(), now=Date.now(), end=new Date(); end.setDate(end.getDate()+2); end.setHours(23,59,59,999);
  const add=(key,at,title)=>{at=Math.floor(at/6e4)*6e4; if(at>now+60e3&&at<=end.getTime()) out.set(key,{key,at,title:title.slice(0,120)});};
  const days=[0,1,2].map(i=>{const d=new Date(); d.setDate(d.getDate()+i); return ymd(d);});
  // 標題只用同步的資料（不含各台電腦自己的「提前幾分鐘」），兩台電腦算出來才會一樣
  if(REM.todo) for(const t of db.todos){
    if(t.done||!t.due||!t.dueTime) continue;          // 沒有時間的待辦不在半夜叫你
    const dl=deadline(t);
    if(REM.todoLead) add(`td|${t.id}|${dl}|pre`,dl-REM.todoLead*6e4,`⏰「${t.text}」快截止了（${phFmt(dl)}）`);
    add(`td|${t.id}|${dl}|due`,dl,`⏰「${t.text}」到截止時間了`);
  }
  if(REM.ev) for(const ds of days) for(const ev of eventsOn(ds)){
    if(!ev.start||ev.google) continue;                 // Google 日曆的行程本來就有自己的提醒
    const st=new Date(`${ds}T${ev.start}:00`).getTime();
    add(`ev|${ev.id}|${st}`,st-REM.evLead*6e4,`📅 ${ev.start}「${ev.title}」快開始了`);
  }
  if(REM.supp){
    hIdx=new Map(db.hdone.map(r=>[r.id,r]));
    for(const ds of days) for(const it of db.hitems) for(const t of it.times||[]){
      if(!started(it,ds)||!shows(it,ds)) continue;
      const v=periodVal(ds,it), T=tgt(it); if(v>=T) continue;
      add(`hb|${ds}|${it.id}|${t}`,new Date(`${ds}T${t}:00`).getTime(),`⏰ ${it.name}${T>1?`（${isPer(it)?(it.freq==='week'?'本週':'本月'):'今天'} ${v}/${T}${it.unit?' '+it.unit:''}）`:''}`);
    }
  }
  if(REM.daily) for(const ds of days){
    const st=dayStat(ds); if(!st.total||st.done>=st.total) continue;
    add(`dy|${ds}`,new Date(`${ds}T${REM.dailyT}:00`).getTime(),ds===habitDay()?`🏃 今天還有 ${st.total-st.done} 項任務沒完成（${st.done}/${st.total}）`:'🏃 看一下今天的任務做完了沒');
  }
  if(P.running&&!isUp()) add(`po|${phDev()}|${P.endAt}`,P.endAt,P.mode==='focus'?'🍅 專注時間到了，休息一下':'🍅 休息結束，回來專注吧');
  return out;
}
async function phSync(force,clear){
  if(!(REM.phone||clear)||!gReady()||PH.busy) return;
  const want=clear?new Map():phWanted(), hash=[...want.values()].map(w=>w.key+'\t'+w.title).sort().join('\n');
  if(!force&&hash===PH.hash&&Date.now()-PH.full<30*6e4) return;   // 沒變就半小時才重新對一次（抓另一台電腦的變動）
  PH.busy=true;
  try{
    const cal=phCal(), s=new Date(), e=new Date(); e.setDate(e.getDate()+3); e.setHours(0,0,0,0);
    const have=[]; let pageToken;
    for(let i=0;i<4;i++){
      const d=await gCall('list_events',{calendarId:cal,startTime:localIso(s),endTime:localIso(e),pageSize:250,...(pageToken?{pageToken}:{})});
      for(const x of d.events||[]){
        const m=(x.description||'').match(/#生活手帳提醒 key=(\S+)/);
        if(m&&x.status!=='cancelled'&&x.start?.dateTime) have.push({id:x.id,key:m[1],title:x.summary||'',at:new Date(x.start.dateTime).getTime()});
      }
      pageToken=d.nextPageToken; if(!pageToken) break;
    }
    const seen=new Set(), del=[], me=phDev(), soon=Date.now()+60e3;
    for(const h of have){
      if(h.at<=soon){seen.add(h.key); continue;}                                   // 快響或已經過去的不動
      const w=want.get(h.key);
      if(h.key.startsWith('po|')&&!h.key.startsWith(`po|${me}|`)){seen.add(h.key); continue;}   // 別台電腦的番茄鐘
      if(!w||seen.has(h.key)||h.title!==w.title||(force&&Math.abs(h.at-w.at)>30e3)){del.push(h); continue;}
      seen.add(h.key);
    }
    const add=[...want.values()].filter(w=>!seen.has(w.key));
    for(const h of del) await gCall('delete_event',{calendarId:cal,eventId:h.id,notificationLevel:'NONE'}).catch(()=>{});
    for(const w of add) await gCall('create_event',{calendarId:cal,summary:w.title,startTime:localIso(new Date(w.at)),endTime:localIso(new Date(w.at+5*6e4)),
      description:`${PH_TAG} key=${w.key}\n由生活手帳自動建立；做完了會自動刪掉。`,overrideReminders:[{method:'popup',minutes:0}],
      availability:'AVAILABILITY_FREE',colorId:'8',notificationLevel:'NONE'});
    Object.assign(PH,{hash,full:Date.now(),n:want.size,at:Date.now(),err:''});
  }catch(err){PH.err=gErrMsg(err); PH.hash='';}
  PH.busy=false; phNote();
}
// 關掉時把還沒響的提醒都刪掉
const phClear=()=>phSync(true,true);
function phNote(){
  const n=$('rmPhoneNote'); if(!n) return;
  n.textContent=!REM.phone?'寫進 Google 日曆，手機的日曆 App 會準時跳通知（手機要同步這個 Google 帳號的日曆）。'
    :!gReady()?'⚠️ 要先在「行事曆」連接 Google 日曆才能用。'
    :PH.err?'⚠️ '+PH.err
    :PH.at?`✅ 已同步 ${PH.n} 個接下來 3 天的提醒到「${G.cals.find(c=>c.id===phCal())?.name||'Google 日曆'}」（${pad(new Date(PH.at).getHours())}:${pad(new Date(PH.at).getMinutes())}）`
    :'⏳ 同步中…';
}
setInterval(()=>phSync(false),60e3); setTimeout(()=>phSync(false),15e3);
document.addEventListener('visibilitychange',()=>{if(!document.hidden) phSync(false);});

/* ===== 5. 🤖 每週回顧 ===== */
function weekFacts(){
  const t=habitDay(), from=addDays(t,-6), inR=d=>d>=from&&d<=t, days=Array.from({length:7},(_,i)=>addDays(from,i));
  hIdx=new Map(db.hdone.map(r=>[r.id,r]));
  const L=[];
  L.push(`期間：${from} 到 ${t}（今天）`);
  const ds=days.map(d=>{const s=dayStat(d); return `${d.slice(5)} ${s.done}/${s.total}`;});
  L.push('每日任務完成（完成/總數）：'+ds.join('、'));
  const items=db.hitems.map(it=>{if(isPer(it)) return `${it.name}（${freqLabel(it)}）做了 ${days.reduce((s,d)=>s+getVal(d,it),0)} 次`; let sc=0,ok=0; days.forEach(d=>{if(shows(it,d)){sc++; if(isDone(d,it)) ok++;}}); return sc?`${it.name} ${ok}/${sc} 天`:'';}).filter(Boolean);
  if(items.length) L.push('各項任務本週完成次數：'+items.join('、'));
  const pm=db.pomos.filter(p=>inR(p.date)), byT={}; pm.forEach(p=>{const k=taskName(p); byT[k]=(byT[k]||0)+p.min;});
  L.push(`番茄鐘專注：共 ${fmtDur(pm.reduce((s,p)=>s+p.min,0))}`+(pm.length?'；'+Object.entries(byT).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([k,v])=>`${k} ${fmtDur(v)}`).join('、'):''));
  const done=db.xp.filter(x=>x.src==='todo'&&x.pts>0&&inR(x.date)).map(x=>x.title);
  L.push(`本週完成的待辦（${done.length}）：`+(done.slice(0,15).join('、')||'無'));
  const now=Date.now(), open=db.todos.filter(x=>!x.done), over=open.filter(x=>deadline(x)&&deadline(x)<now), soon=open.filter(x=>{const d=deadline(x); return d&&d>=now&&d-now<7*864e5;});
  L.push(`還沒完成的待辦 ${open.length} 項；已逾期：${over.map(x=>x.text).join('、')||'無'}；7 天內要截止：${soon.map(x=>`${x.text}（${x.due}）`).join('、')||'無'}`);
  const mn=db.money.filter(x=>inR(x.date)), exp=mn.filter(x=>x.type==='exp'), byC={}; exp.forEach(x=>byC[x.cat]=(byC[x.cat]||0)+x.amt);
  if(mn.length) L.push(`記帳：支出 ${money(exp.reduce((s,x)=>s+x.amt,0))}、收入 ${money(mn.filter(x=>x.type==='inc').reduce((s,x)=>s+x.amt,0))}；支出分類：`+Object.entries(byC).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${k} ${money(v)}`).join('、'));
  const ws=weightSeries().filter(p=>p[0]>=addDays(t,-13));
  if(ws.length) L.push(`體重（近兩週）：`+ws.map(p=>`${p[0].slice(5)} ${p[1]}kg`).join('、'));
  const bps=hOf('bp').filter(b=>inR(b.date));
  if(bps.length) L.push(`血壓：${bps.length} 次，平均 ${Math.round(bps.reduce((s,b)=>s+b.sys,0)/bps.length)}/${Math.round(bps.reduce((s,b)=>s+b.dia,0)/bps.length)}`);
  const T=dietTargets(), ml=db.meals.filter(m=>inR(m.date)), md=[...new Set(ml.map(m=>m.date))];
  if(md.length) L.push(`飲食：記錄了 ${md.length} 天，平均每天 ${Math.round(ml.reduce((s,m)=>s+m.k,0)/md.length)} kcal、蛋白質 ${Math.round(ml.reduce((s,m)=>s+m.p,0)/md.length)} g`+(T?`（目標 ${T.kcal} kcal、蛋白質 ${T.protT} g）`:''));
  const R=rankInfo(); L.push(`段位：${R.cur[0]}，總共 ${R.total} XP，連續達標 ${R.streak} 天`);
  return L.join('\n');
}
let rvBusy=false;
async function runReview(){
  if(rvBusy) return; if(!SAMPLE) return alert('這個畫面沒辦法使用 Claude');
  rvBusy=true; const out=$('rvOut'), btn=$('rvGo'); btn.disabled=true; btn.textContent='🤖 Claude 正在寫…'; out.textContent='';
  const prompt=`你是一位溫和、具體、會鼓勵人的生活教練。下面是使用者「生活手帳」這 7 天的紀錄。用繁體中文（台灣用語）寫一份簡短的每週回顧，純文字、不要用 Markdown 符號（不要 # 或 **），分成這幾段，每段用一行標題開頭：
【這週做得好的】2–3 點，引用具體數字
【可以注意的】1–3 點，具體、不要說教
【下週建議】3 點，每點都是做得到的小行動
最後一句短短的鼓勵。整份不超過 350 字。沒有資料的部分就略過，不要編造。

${weekFacts()}`;
  try{
    const r=await SAMPLE(prompt,{onText:({text})=>{out.textContent=text;},cache:false});
    out.textContent=r.text; ls('rvLast',JSON.stringify({at:Date.now(),text:r.text}));
    $('rvAt').textContent='剛剛寫的';
  }catch(e){out.textContent=e?.code==='not_granted'?'你沒有允許這個 App 使用 Claude。':e?.code==='rate_limited'?'用得太頻繁了，等一下再試。':'寫回顧失敗：'+(e?.message||e);}
  rvBusy=false; btn.disabled=false; btn.textContent='🤖 重新寫一份';
}
{
  const card=document.createElement('div'); card.className='card'; card.id='rvCard';
  card.innerHTML='<div class="row" style="margin-bottom:8px"><h2 style="margin:0;flex:1">🤖 每週回顧</h2><span class="muted small" id="rvAt"></span></div>'+
    '<div class="muted small" style="margin-bottom:10px">Claude 會看這 7 天的任務、番茄鐘、待辦、記帳、健康和飲食紀錄，寫一份回顧和下週建議。</div>'+
    '<div id="rvOut" class="rv-out"></div><button class="btn" id="rvGo" style="margin-top:10px">🤖 寫這週的回顧</button>';
  document.querySelector('#tab-rank .rank-page').prepend(card);
  const last=jget('rvLast'); if(last?.text){$('rvOut').textContent=last.text; $('rvAt').textContent=new Date(last.at).toLocaleString(); $('rvGo').textContent='🤖 重新寫一份';}
  $('rvGo').onclick=runReview;
}
// 段位徽章旁邊加一個直接到回顧的按鈕
$('reviewBtn').onclick=()=>{goTab('rank'); scrollTo({top:0});};
