/* ---------- 🔔 提醒（網頁版和 Claude App 共用） ----------
   - 開著畫面時：行程、待辦截止、習慣提醒時間、今日任務、起來動一動 → notify()（網頁版是瀏覽器通知，App 是系統通知）
   - 📱 同時提醒手機：把接下來 3 天的提醒寫進 Google 日曆，手機的日曆 App 會準時跳通知
   - Google 日曆的讀寫用 gPhList／gPhCreate／gPhDelete（網頁版在 js/google-calendar.js，App 在 claude-app/gcal-mcp.js）
   - 各版本不一樣的說明文字和「允許通知」放在 remEnv，App 會換掉 */
const remEnv={
  note:()=>!('Notification' in window)?'💡 這個瀏覽器不能跳通知，只有開著畫面時會跳出提示。要準時提醒，請打開「📱 同時提醒手機」。'
    :Notification.permission==='granted'?'✅ 瀏覽器通知已開啟。這個分頁開著時才會提醒；關掉也想收到，請打開「📱 同時提醒手機」。'
    :Notification.permission==='denied'?'⚠️ 這個瀏覽器封鎖了通知，要到網址列左邊的設定打開。開著畫面時還是會跳出提示。'
    :'⚠️ 還沒有允許瀏覽器通知，按下面的「允許通知」。',
  needPerm:()=>'Notification' in window&&Notification.permission==='default',
  perm:async()=>{try{await Notification.requestPermission();}catch(e){}}
};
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
  $('rmNote').textContent=remEnv.note();
  $('rmPerm').classList.toggle('hidden',!remEnv.needPerm());
  $('rmModal').classList.remove('hidden');
}
$('remBtn').onclick=openRem;
$('rmClose').onclick=()=>$('rmModal').classList.add('hidden');
$('rmModal').onclick=e=>{if(e.target.id==='rmModal') $('rmModal').classList.add('hidden');};
$('rmPerm').onclick=async()=>{await remEnv.perm(); openRem();};
$('rmTest').onclick=()=>notify('這是測試通知，提醒會長這樣','📒 生活手帳');
$('rmForm').onchange=()=>{
  Object.assign(REM,{ev:$('rmEv').checked,evLead:Math.max(0,+$('rmEvLead').value||0),todo:$('rmTodo').checked,todoLead:Math.max(0,+$('rmLead').value||0),supp:$('rmSupp').checked,
    daily:$('rmDaily').checked,dailyT:$('rmDailyT').value||REM.dailyT,
    phone:$('rmPhone').checked,move:$('rmMove').checked,moveEvery:Math.max(15,+$('rmEvery').value||60),moveFrom:$('rmFrom').value||'09:00',moveTo:$('rmTo').value||'22:00'});
  ls('remSet',JSON.stringify(REM));
  if(REM.phone) phSync(true); else phClear(); phNote();
};

/* ---------- 📱 手機提醒：把接下來 3 天的提醒寫進 Google 日曆，手機的日曆 App（例如 Samsung 日曆）會準時跳通知 =====
   - 每個提醒是一個 5 分鐘、「空閒」的事件，備註裡有 #生活手帳提醒 key=…，行事曆畫面不會顯示它們
   - 做完了（待辦勾掉、習慣達成、今日任務完成）就自動刪掉，手機就不會響
   - 有一個叫「生活手帳提醒」的 Google 日曆就寫到那裡（可以單獨隱藏），沒有就寫到主要日曆
   - 網頁版、App、好幾台裝置同時開著也沒關係：用 key 對照，不會重複；只有標題或內容變了才重建 */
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
    if(!G.cals.length) await gLoadCals();
    const cal=phCal(), s=new Date(), e=new Date(); e.setDate(e.getDate()+3); e.setHours(0,0,0,0);
    const have=[];
    for(const x of await gPhList(cal,s,e)){
      const m=(x.description||'').match(/#生活手帳提醒 key=(\S+)/);
      if(m&&x.status!=='cancelled'&&x.start?.dateTime) have.push({id:x.id,key:m[1],title:x.summary||'',at:new Date(x.start.dateTime).getTime()});
    }
    const seen=new Set(), del=[], me=phDev(), soon=Date.now()+60e3;
    for(const h of have){
      if(h.at<=soon){seen.add(h.key); continue;}                                   // 快響或已經過去的不動
      const w=want.get(h.key);
      if(h.key.startsWith('po|')&&!h.key.startsWith(`po|${me}|`)){seen.add(h.key); continue;}   // 別台裝置的番茄鐘
      if(!w||seen.has(h.key)||h.title!==w.title||(force&&Math.abs(h.at-w.at)>30e3)){del.push(h); continue;}
      seen.add(h.key);
    }
    const add=[...want.values()].filter(w=>!seen.has(w.key));
    for(const h of del) await gPhDelete(cal,h.id).catch(()=>{});
    for(const w of add) await gPhCreate(cal,{...w,desc:`${PH_TAG} key=${w.key}\n由生活手帳自動建立；做完了會自動刪掉。`});
    Object.assign(PH,{hash,full:Date.now(),n:want.size,at:Date.now(),err:''});
  }catch(err){PH.err=gErrMsg(err); PH.hash='';}
  PH.busy=false; phNote();
}
// 關掉時把還沒響的提醒都刪掉
const phClear=()=>phSync(true,true);
function phNote(){
  const n=$('rmPhoneNote'); if(!n) return;
  n.textContent=!REM.phone?'寫進 Google 日曆，手機的日曆 App 會準時跳通知（手機要同步這個 Google 帳號的日曆）。'
    :!gReady()?(G.want?'⚠️ Google 日曆的連線過期了，重新連線後就會繼續同步（已經寫進去的提醒還是會響）。':'⚠️ 要先連接 Google 日曆才能用。')
    :PH.err?'⚠️ '+PH.err
    :PH.at?`✅ 已同步 ${PH.n} 個接下來 3 天的提醒到「${G.cals.find(c=>c.id===phCal())?.name||'Google 日曆'}」（${pad(new Date(PH.at).getHours())}:${pad(new Date(PH.at).getMinutes())}）`
    :'⏳ 同步中…';
}
setInterval(()=>phSync(false),60e3); setTimeout(()=>phSync(false),15e3);
document.addEventListener('visibilitychange',()=>{if(!document.hidden) phSync(false);});
