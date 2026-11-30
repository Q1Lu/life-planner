/* ---------- 習慣（每日任務）+ 段位 ----------
   每個習慣只有一種：重複週期（每天／每週／每月／每隔幾天）＋ 每期要做幾次。每按一下 +1（或 +step）。
   hitems：{id,name,note,groupId,order,created,freq,days,every,target,unit,step,times}
     freq='day'   每天（days 可以只選某幾天，null = 每天）
     freq='every' 每隔 every 天（從 created 那天算）
     freq='week' / 'month'  這一週／這個月總共要做 target 次
   hdone：每天每項做了多少 {id:'日期|項目|', date, itemId, val} */
const SLOTS={m:'早',n:'午',e:'晚'}, SLOT_T={m:'08:30',n:'12:30',e:'20:30'};   // 只用來轉換舊的「早午晚」資料
// 段位看總經驗值 XP：習慣達標日、番茄鐘專注、完成待辦都會加分
const RANKS=[['青銅',0,'#c08457'],['白銀',150,'#9aa6b5'],['黃金',600,'#d4a72c'],['白金',1800,'#3fb8b0'],['鑽石',4000,'#5b8cff'],['大師',8000,'#b06cff']];
const RANK_RATE=0.8;                       // 一天完成 80% 以上算「達標日」
const XP_RULE={day:10,perfect:15,pomoMin:5,todo:5,todoImp:10,onTime:3};
let hDay=habitDay(), hEdit=false, hIdx=new Map();
const byOrder=(a,b)=>(a.order||0)-(b.order||0);
const doneId=(ds,it)=>`${ds}|${it.id}|`;
const getVal=(ds,it)=>hIdx.get(doneId(ds,it))?.val||0;
function setVal(ds,it,val){
  const id=doneId(ds,it), r=db.hdone.find(x=>x.id===id);
  if(r) r.val=val; else db.hdone.push({id,date:ds,itemId:it.id,slot:'',val});
  hIdx.set(id,{val}); save();
}
const isPer=it=>it.freq==='week'||it.freq==='month';       // 一段期間內做幾次
const tgt=it=>Math.max(1,+it.target||1);
const monthStart=ds=>{const d=parse(ds); return ymd(new Date(d.getFullYear(),d.getMonth(),1));};
function periodRange(ds,it){
  if(it.freq==='week'){const s=weekStart(ds); return [s,addDays(s,7)];}
  const s=monthStart(ds), d=parse(s); return [s,ymd(new Date(d.getFullYear(),d.getMonth()+1,1))];
}
function periodVal(ds,it){                 // 這一期（每天的就是當天）做了多少
  if(!isPer(it)) return getVal(ds,it);
  const [a,b]=periodRange(ds,it); let n=0; for(let d=a; d<b; d=addDays(d,1)) n+=getVal(d,it); return n;
}
const started=(it,ds)=>!it.created||it.created<=ds;
// 這天要不要出現在清單上
function shows(it,ds){
  if(!started(it,ds)) return false;
  if(it.freq==='every') return Math.round((parse(ds)-parse(it.created||ds))/864e5)%Math.max(1,it.every||1)===0;
  if(isPer(it)) return true;
  return !it.days||it.days.includes(parse(ds).getDay());
}
// 這天算不算進完成率：每週／每月的習慣只在「有做的那天」算（沒做的日子不會拉低完成率）
const scheduled=(it,ds)=>isPer(it)?started(it,ds)&&getVal(ds,it)>0:shows(it,ds);
function itemProgress(ds,it){              // [完成量, 總量]
  if(isPer(it)) return [1,1];
  return [Math.min(1,getVal(ds,it)/tgt(it)),1];
}
const isDone=(ds,it)=>isPer(it)?getVal(ds,it)>0:getVal(ds,it)>=tgt(it);
const fullDone=(ds,it)=>periodVal(ds,it)>=tgt(it);           // 清單上顯示「完成」：這一期的次數達到了
function dayStat(ds){let d=0,t=0,n=0,c=0; for(const it of db.hitems) if(scheduled(it,ds)){const [a,b]=itemProgress(ds,it); d+=a; t+=b; n++; if(b&&a>=b) c++;} return {rate:t?d/t:0,done:c,total:n};}
const daysLabel=d=>!d||d.length===7?'':d.join()==='1,2,3,4,5'?'平日':d.join()==='0,6'?'週末':d.map(x=>WD[x]).join('');
const freqLabel=it=>it.freq==='every'?`每 ${it.every||1} 天`:it.freq==='week'?`每週 ${tgt(it)} 次`:it.freq==='month'?`每月 ${tgt(it)} 次`:daysLabel(it.days);

/* 舊資料轉成新格式（每台裝置轉出來的結果一樣，同步不會打架）：
   打勾 → 每天 1 次；計數 → 每天 N（單位、每按加多少不變）；保健早午晚 → 每天 N 次 + 提醒時間；
   計時項目 → 每天 1 次；左邊的「計時習慣」→ 每週 N 次；Routine／保健群組 → 一般群組 */
function migrateHabits(){
  let ch=false;
  const timerOf={};                        // 計時習慣 id → 轉成哪個項目
  for(const it of db.hitems) if(it.type==='timer'&&it.habitId) timerOf[it.habitId]=it.id;
  for(const h of db.habits||[]){
    const id=timerOf[h.id]||'hb-'+h.id; timerOf[h.id]=id;
    if(!db.hitems.some(i=>i.id===id)&&!db.deleted?.[id]){
      db.hitems.push({id,name:`${h.icon||''} ${h.name}`.trim(),note:'',groupId:'',order:0,created:'2000-01-01',freq:'week',target:Math.max(1,Math.round(h.goal||1)),unit:'',step:1,times:[]}); ch=true;
    }
  }
  const add=(date,itemId,n)=>{const id=`${date}|${itemId}|`, r=db.hdone.find(x=>x.id===id); if(r) r.val+=n; else db.hdone.push({id,date,itemId,slot:'',val:n});};
  for(const l of db.habitLogs||[]) if(timerOf[l.habitId]) add(l.date,timerOf[l.habitId],1);
  if(db.habits?.length||db.habitLogs?.length||db.habitTimer){db.habits=[]; db.habitLogs=[]; db.habitTimer=null; ch=true;}
  for(const it of db.hitems){
    if(it.freq) continue;
    const t=it.type; it.freq='day';
    if(t==='supp'){it.target=(it.slots||[]).length||1; it.unit='次'; it.step=1; it.times=(it.slots||[]).map(s=>SLOT_T[s]);}
    else if(t==='count'){it.target=Math.max(1,it.target||1); it.unit=it.unit||''; it.step=Math.max(1,it.step||1);}
    else{it.target=1; it.unit=''; it.step=1;}
    it.times??=[];
    for(const k of ['type','slots','must','habitId']) delete it[k];
    ch=true;
  }
  const slotRecs=db.hdone.filter(r=>r.slot);   // 早午晚分開記的 → 合成一筆（勾了幾個時段 = 幾次）
  if(slotRecs.length){
    db.hdone=db.hdone.filter(r=>!r.slot);
    for(const r of slotRecs) if(r.val>0) add(r.date,r.itemId,1);
    ch=true;
  }
  for(const g of db.hgroups) if(g.kind){delete g.kind; ch=true;}
  if(ch) save();
  return ch;
}

// 新使用者一開始是空的：不建立範例群組，讓每個人自己新增（資料存在自己的瀏覽器和 Google 雲端硬碟）

// 修正重複的習慣：新裝置先建了範例、之後才同步到雲端的資料，會出現兩份同名的群組／項目。
// 1. 雲端已有自己的群組時，本機「沒動過、沒打過勾」的範例直接拿掉（不留刪除紀錄，不影響別台）
// 2. 同名的群組合併成一個；同一群組裡同名的項目也合併，打勾紀錄一起搬過去
function dedupeHabits(remote){
  let changed=migrateHabits();
  const used=new Set(db.hdone.map(r=>r.itemId)), isTpl=x=>x.id.startsWith('tpl-')&&(x.u||0)<=1;
  if(remote?.hgroups?.length){
    const rg=new Set(remote.hgroups.map(g=>g.id)), ri=new Set((remote.hitems||[]).map(i=>i.id));
    const n0=db.hitems.length+db.hgroups.length;
    db.hitems=db.hitems.filter(i=>!(isTpl(i)&&!ri.has(i.id)&&!used.has(i.id)));
    db.hgroups=db.hgroups.filter(g=>!(isTpl(g)&&!rg.has(g.id)&&!db.hitems.some(i=>i.groupId===g.id)));
    if(db.hitems.length+db.hgroups.length!==n0){
      changed=true; for(const k of ['hgroups','hitems']) for(const it of db[k]) baseSnap&&(baseSnap[it.id]=itemHash(it));
      baseSnap&&Object.keys(baseSnap).forEach(id=>{if(id.startsWith('tpl-')&&!db.hgroups.some(g=>g.id===id)&&!db.hitems.some(i=>i.id===id)) delete baseSnap[id];});
      ls('syncSnap',JSON.stringify(baseSnap));
    }
  }
  // 留哪一份：自己建的（非範例）優先，再來是最近改過的
  const pick=a=>a.slice().sort((x,y)=>(x.id.startsWith('tpl-')-y.id.startsWith('tpl-'))||((y.u||0)-(x.u||0)))[0];
  const groupBy=(arr,key)=>{const m=new Map(); for(const x of arr){const k=key(x); m.has(k)?m.get(k).push(x):m.set(k,[x]);} return [...m.values()].filter(a=>a.length>1);};
  for(const dup of groupBy(db.hgroups,g=>(g.name||'').trim())){
    const keep=pick(dup);
    for(const g of dup) if(g!==keep){db.hitems.forEach(i=>{if(i.groupId===g.id) i.groupId=keep.id;}); db.hgroups=db.hgroups.filter(x=>x!==g); changed=true;}
  }
  for(const dup of groupBy(db.hitems,i=>i.groupId+'|'+(i.name||'').trim())){
    const keep=pick(dup);
    for(const it of dup) if(it!==keep){
      for(const r of db.hdone.filter(r=>r.itemId===it.id)){
        const id=doneId(r.date,keep), k=db.hdone.find(x=>x.id===id);
        if(k){k.val=Math.max(k.val,r.val); db.hdone=db.hdone.filter(x=>x!==r);}
        else Object.assign(r,{id,itemId:keep.id});
      }
      db.hitems=db.hitems.filter(x=>x!==it); changed=true;
    }
  }
  if(changed) save();
  return changed;
}
dedupeHabits();

/* 完成待辦的 XP 記在 db.xp：之後刪掉已完成的待辦，分數也不會不見 */
function todoXp(t){
  const id='xp|'+t.id, r=db.xp.find(x=>x.id===id);
  if(t.done){
    if(r&&r.pts>0) return;
    const dl=deadline(t), pts=(t.pri===3?XP_RULE.todoImp:XP_RULE.todo)+(dl&&Date.now()<=dl?XP_RULE.onTime:0);
    if(r) Object.assign(r,{pts,date:habitDay(),title:t.text}); else db.xp.push({id,src:'todo',ref:t.id,title:t.text,pts,date:habitDay()});
  }else if(r) r.pts=0;
}
db.todos.filter(t=>t.done&&!db.xp.some(x=>x.id==='xp|'+t.id)).forEach(t=>db.xp.push({id:'xp|'+t.id,src:'todo',ref:t.id,title:t.text,pts:t.pri===3?XP_RULE.todoImp:XP_RULE.todo,date:habitDay()}));

const habitXpOf=st=>st.total&&st.rate>=1?XP_RULE.perfect:st.rate>=RANK_RATE?XP_RULE.day:0;
function rankInfo(){
  hIdx=new Map(db.hdone.map(r=>[r.id,r]));
  const t=habitDay(), dates=db.hdone.filter(r=>r.val>0).map(r=>r.date).sort();
  let habit=0, days=0, streak=0;
  if(dates.length){
    for(let d=dates[0]; d<=t; d=addDays(d,1)){const x=habitXpOf(dayStat(d)); habit+=x; if(x) days++;}
    let d=t; if(dayStat(d).rate<RANK_RATE) d=addDays(d,-1);
    while(d>=dates[0]&&dayStat(d).rate>=RANK_RATE){streak++; d=addDays(d,-1);}
  }
  const pomoPts=p=>Math.floor(p.min/XP_RULE.pomoMin);
  const pomo=db.pomos.reduce((s,p)=>s+pomoPts(p),0), todo=db.xp.reduce((s,x)=>s+(x.pts||0),0);
  const today={habit:habitXpOf(dayStat(t)),pomo:db.pomos.filter(p=>p.date===t).reduce((s,p)=>s+pomoPts(p),0),todo:db.xp.filter(x=>x.date===t).reduce((s,x)=>s+(x.pts||0),0)};
  const total=habit+pomo+todo;
  let i=RANKS.length-1; while(i>0&&total<RANKS[i][1]) i--;
  return {total,habit,pomo,todo,days,streak,today,cur:RANKS[i],next:RANKS[i+1],ti:i};
}
function renderRank(R=rankInfo()){
  const [name,min,color]=R.cur, st=dayStat(habitDay()), tt=R.today.habit+R.today.pomo+R.today.todo;
  const pct=R.next?(R.total-min)/(R.next[1]-min)*100:100;
  const el=$('hRank'); el.style.setProperty('--rk',color);
  el.innerHTML=`<div class="rk-top"><span class="rk-label">RANK</span><span class="rk-name">${name}</span>
      <div class="rk-days"><b>${R.total.toLocaleString()}</b><span class="muted small">XP</span></div></div>
    <div class="rk-bar"><i style="width:${pct}%"></i></div>
    <div class="muted small">${R.next?`再 ${(R.next[1]-R.total).toLocaleString()} XP 晉升 <b style="color:${R.next[2]}">${R.next[0]}</b>`:'已經是最高段位 🎉'}${R.streak?` · 🔥 連續達標 ${R.streak} 天`:''}</div>
    <div class="rk-src">
      <div><span>🏃 習慣</span><b>${R.habit}</b><small>達標 ${R.days} 天${R.today.habit?` · 今天 +${R.today.habit}`:` · 今天 ${st.done}/${st.total}`}</small></div>
      <div><span>🍅 番茄鐘</span><b>${R.pomo}</b><small>今天 +${R.today.pomo}</small></div>
      <div><span>✅ 待辦</span><b>${R.todo}</b><small>今天 +${R.today.todo}</small></div>
    </div>
    <details class="muted small" style="margin-top:8px"><summary style="cursor:pointer">怎麼得分？（今天共 +${tt} XP）</summary>
      <div style="margin-top:6px;line-height:1.7">🏃 每日任務完成 ${RANK_RATE*100}% 以上 = 達標日 +${XP_RULE.day}，全部完成 +${XP_RULE.perfect}<br>
      🍅 每專注 ${XP_RULE.pomoMin} 分鐘 +1（一個 25 分鐘番茄 = +5）<br>
      ✅ 完成待辦 +${XP_RULE.todo}，🔴 重要 +${XP_RULE.todoImp}；有截止時間且準時完成再 +${XP_RULE.onTime}<br>
      段位：${RANKS.map(r=>`${r[0]} ${r[1].toLocaleString()}`).join(' → ')}</div></details>`;
}
/* 頂部段位徽章 + 得分提示 */
let rkLast=null, rkTimer=null;
function updateRankPill(){
  const R=rankInfo(), p=$('rankPill');
  p.style.setProperty('--c',R.cur[2]); p.textContent=`🏅 ${R.cur[0]} · ${R.total.toLocaleString()} XP`;
  if(rkLast){
    const d=R.total-rkLast.total;
    if(R.ti>rkLast.ti) toast(`🎉 晉升 ${R.cur[0]}！`,R.cur[2]);
    else if(d>0) toast(`+${d} XP`,R.cur[2]);
  }
  rkLast=R; if(tab==='rank') renderRankPage(R);
}
function toast(msg,color){
  const el=document.createElement('div'); el.className='toast'; el.textContent=msg; el.style.background=color||'var(--primary)';
  document.body.appendChild(el); setTimeout(()=>el.classList.add('out'),1600); setTimeout(()=>el.remove(),2100);
}
function renderRankPage(R=rankInfo()){
  renderRank(R); document.querySelector('#hRank details')?.setAttribute('open','');
  const t=habitDay(), days=Array.from({length:14},(_,i)=>addDays(t,i-13));
  const pp=p=>Math.floor(p.min/XP_RULE.pomoMin);
  const rows=days.map(d=>({d,h:habitXpOf(dayStat(d)),p:db.pomos.filter(x=>x.date===d).reduce((s,x)=>s+pp(x),0),t:db.xp.filter(x=>x.date===d).reduce((s,x)=>s+(x.pts||0),0)}));
  const mx=Math.max(20,...rows.map(r=>r.h+r.p+r.t));
  $('rkHist').innerHTML=rows.map(r=>{const tot=r.h+r.p+r.t, dd=parse(r.d);
    return `<div class="xc" title="${r.d}：習慣 ${r.h}、番茄 ${r.p}、待辦 ${r.t}"><span class="xv">${tot||''}</span><div class="xb">`+
      [['h','var(--amber)'],['p','#e5484d'],['t','var(--green)']].map(([k,c])=>r[k]?`<i style="height:${r[k]/mx*100}%;background:${c}"></i>`:'').join('')+
      `</div><span class="xd${r.d===t?' t':''}">${dd.getMonth()+1}/${dd.getDate()}</span></div>`;}).join('');
  $('rkTiers').innerHTML=RANKS.map(([n,min,c],i)=>{const got=R.total>=min, cur=i===R.ti;
    return `<div class="tier${cur?' cur':''}" style="--c:${c}"><span class="tdot"></span><b>${n}</b><span class="muted">${min.toLocaleString()} XP</span><span class="grow"></span>${cur?'<span class="htag">目前</span>':got?'✓':`<span class="muted small">還差 ${(min-R.total).toLocaleString()}</span>`}</div>`;}).join('');
}
{const as=window.afterSave; window.afterSave=()=>{as(); clearTimeout(rkTimer); rkTimer=setTimeout(updateRankPill,150);};}
$('rankPill').onclick=()=>{goTab('rank'); scrollTo({top:0});};
updateRankPill();

let hStatMode=ls('hStatMode')||'streak', hsView='week', hsAnchor=habitDay();
const ICOL=['#6aa3f5','#f6c453','#ef5350','#3ecf8e','#4fb3e8','#7dd3d8','#d4d43c','#a259f7','#f062b0','#a8d5a2','#e8a184','#8c9eff'];
const itemColor=it=>ICOL[[...it.id].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,7)%ICOL.length];
const doneOn=(it,d)=>scheduled(it,d)&&isDone(d,it);
function itemStreak(it){        // 每天的：往回數連續完成的天數（今天還沒做就從昨天算；不用做的日子跳過）。每週／每月的：連續達標幾週／幾個月
  if(isPer(it)){
    const prev=ds=>addDays(periodRange(ds,it)[0],-1);
    let d=habitDay(), n=0, guard=0; if(!fullDone(d,it)) d=prev(d);
    while(guard++<300&&started(it,d)&&fullDone(d,it)){n++; d=prev(d);}
    return n;
  }
  let d=habitDay(), n=0, guard=0; if(!doneOn(it,d)) d=addDays(d,-1);
  while(guard++<1500){ if(!started(it,d)) break;
    if(!shows(it,d)){d=addDays(d,-1); continue;} if(!isDone(d,it)) break; n++; d=addDays(d,-1); }
  return n;
}
function itemTotal(it){
  const dates=new Set(db.hdone.filter(r=>r.itemId===it.id&&r.val>0).map(r=>r.date));
  let n=0; for(const d of dates) if(isDone(d,it)) n++; return n;
}
function renderHabStats(){
  hIdx=new Map(db.hdone.map(r=>[r.id,r]));
  document.querySelectorAll('#hsSeg .pbtn').forEach(b=>b.classList.toggle('on',b.dataset.v===hsView));
  const t=habitDay(), gids=new Set(db.hgroups.map(g=>g.id));
  const items=[...db.hitems.filter(i=>!gids.has(i.groupId)).sort(byOrder),...[...db.hgroups].sort(byOrder).flatMap(g=>db.hitems.filter(i=>i.groupId===g.id).sort(byOrder))];
  if(!items.length){$('hsBody').innerHTML='<div class="muted">還沒有每日任務</div>'; return;}
  if(hsView==='week'){
    const ws=weekStart(hsAnchor), days=Array.from({length:7},(_,i)=>addDays(ws,i)), we=parse(days[6]), wsD=parse(ws);
    $('hsTitle').textContent=ws===weekStart(t)?'本週':`${wsD.getMonth()+1}/${wsD.getDate()} – ${we.getMonth()+1}/${we.getDate()}`;
    let ok=0, sched=0, dayOk=0;
    const rows=items.map(it=>`<div class="hsr"><span class="hsn" title="${esc(it.name)}">${esc(it.name)}</span>`+days.map(d=>{
      const sc=scheduled(it,d), dn=sc&&isDone(d,it); if(sc&&d<=t){sched++; if(dn) ok++;}
      return `<i class="sq${dn?' on':''}${!sc?' rest':''}${d>t?' fut':''}" style="${dn?'background:'+itemColor(it):''}" title="${d}${dn?' ✓':''}"></i>`;}).join('')+'</div>').join('');
    days.forEach(d=>{if(d<=t&&dayStat(d).rate>=RANK_RATE) dayOk++;});
    $('hsBody').innerHTML=`<div class="hsnum"><div><b>${ok}</b><span>完成次數</span></div><div><b>${sched?Math.round(ok/sched*100):0}%</b><span>完成率</span></div><div><b>${dayOk}</b><span>達標天數</span></div></div>
      <div class="hsr hsh"><span class="hsn"></span>${days.map((d,i)=>`<span class="${d===t?'t':''}">${WD[i]}</span>`).join('')}</div>${rows}`;
  }else{
    const a=parse(hsAnchor), y=a.getFullYear(), m=a.getMonth(), n=new Date(y,m+1,0).getDate(), first=new Date(y,m,1).getDay();
    $('hsTitle').textContent=`${y} 年 ${m+1} 月`;
    $('hsBody').innerHTML='<div class="hsm">'+items.map(it=>{
      let cells='<i></i>'.repeat(first), c=0, sc_=0;
      for(let d=1; d<=n; d++){const ds=`${y}-${pad(m+1)}-${pad(d)}`, sc=scheduled(it,ds), dn=sc&&isDone(ds,it); if(sc&&ds<=t){sc_++; if(dn) c++;}
        cells+=`<b class="${dn?'on':''}${!sc?' rest':''}${ds>t?' fut':''}${ds===t?' t':''}" style="${dn?'background:'+itemColor(it):''}">${d}</b>`;}
      return `<div class="hmc"><div class="hmt"><span class="dot" style="background:${itemColor(it)}"></span>${esc(it.name)}</div><div class="hmg">${cells}</div>
        <div class="hmf"><span>◔ ${sc_?Math.round(c/sc_*100):0}%</span><span>✓ ${c}</span></div></div>`;}).join('')+'</div>';
  }
}
$('hsSeg').onclick=e=>{const b=e.target.closest('[data-v]'); if(b){hsView=b.dataset.v; renderHabStats();}};
const hsShift=n=>{if(hsView==='week') hsAnchor=addDays(hsAnchor,7*n); else{const d=parse(hsAnchor); hsAnchor=ymd(new Date(d.getFullYear(),d.getMonth()+n,1));} renderHabStats();};
$('hsPrev').onclick=()=>hsShift(-1); $('hsNext').onclick=()=>hsShift(1);

function renderHabWeek(){
  const t=habitDay(), ws=weekStart(hDay); let sum=0, ok=0;
  $('hWeek').innerHTML=Array.from({length:7},(_,i)=>{
    const d=addDays(ws,i), st=dayStat(d), future=d>t, pct=Math.round(st.rate*100), good=st.rate>=RANK_RATE;
    if(!future){sum+=st.rate; if(good) ok++;}
    return `<button class="${d===hDay?'sel':''}" data-d="${d}" title="${d}：${st.done}/${st.total}">
      <span class="pc">${future?'':pct+'%'}</span><span class="bar-v"><i class="${good?'ok':''}" style="height:${future?0:pct}%"></i></span>
      <span class="wd${d===t?' t':''}">${WD[i]}</span></button>`;
  }).join('');
  $('hWeekSum').textContent=`達標 ${ok} 天`;
}
$('hWeek').onclick=e=>{const b=e.target.closest('[data-d]'); if(b){hDay=b.dataset.d; renderDaily();}};
// 收合的群組（每台裝置各自記）
let hFold=new Set(jget('hFold')||[]);
function habitRow(it){
  const on=shows(it,hDay), T=tgt(it), per=isPer(it), v=periodVal(hDay,it), today=getVal(hDay,it), full=v>=T;
  const fl=freqLabel(it), single=T===1&&!per;
  const tags=(fl?`<span class="htag">${fl}</span>`:'')+((it.times||[]).length?`<span class="htag" title="提醒時間">⏰ ${it.times.join(' ')}</span>`:'')+(hEdit&&!on?'<span class="htag">今天休息</span>':'');
  const edit=hEdit?`<span class="hedit"><button data-act="iup" data-i="${it.id}">↑</button><button data-act="idown" data-i="${it.id}">↓</button><button data-act="iedit" data-i="${it.id}">✏️</button></span>`:'';
  const num=x=>Number.isInteger(x)?x:+x.toFixed(1);
  const prog=single?'':`<span class="hprog">${per?(it.freq==='week'?'本週 ':'本月 '):''}${num(v)} / ${T}${it.unit?' '+esc(it.unit):''}</span>`;
  const side=hEdit?'':prog+(today>0&&!single?`<button class="hminus" data-act="dec" data-i="${it.id}" title="減一次">−</button>`:'')+
    `<button class="hbtn${full?' on':''}" data-act="inc" data-i="${it.id}" title="${single?(full?'取消':'完成'):'按一下 +'+(it.step||1)+'（右鍵 −）'}">${full?'✓':single?'':'+'}</button>`;
  const stat=hEdit?'':(hStatMode==='total'?`<button class="hstat" data-act="stat" title="點一下切換成「連續」"><b>${itemTotal(it)}</b><small>總天數</small></button>`
    :`<button class="hstat" data-act="stat" title="點一下切換成「總天數」"><b>${itemStreak(it)}</b><small>${per?(it.freq==='week'?'連續週':'連續月'):'當前連續'}</small></button>`);
  return `<div class="hi${full&&on?' done':''}${on?'':' off'}" data-sid="${it.id}">${dragHandle('hi')}<div class="hi-main"><div class="hi-name">${esc(it.name)} ${tags}</div>${it.note?`<div class="hi-note">${esc(it.note)}</div>`:''}</div><div class="hi-side">${side}</div>${stat}${edit}</div>`;
}
function renderDaily(){
  if(SORT.on) return;   // 拖曳中先不重畫
  hIdx=new Map(db.hdone.map(r=>[r.id,r]));
  renderHabWeek();
  const d=parse(hDay), t=habitDay();
  $('hdTitle').textContent=`${d.getMonth()+1}/${d.getDate()}（${WD[d.getDay()]}）${hDay===t?' 今天':''}`;
  const st=dayStat(hDay); $('hdCount').textContent=`今日任務 ${st.done} / ${st.total}`;
  $('hEditBtn').textContent=hEdit?'✓ 完成':'✏️ 編輯';
  let h='';
  const gids=new Set(db.hgroups.map(g=>g.id));
  const loose=db.hitems.filter(i=>!gids.has(i.groupId)).sort(byOrder).filter(i=>hEdit||shows(i,hDay));
  if(loose.length) h+=`<div class="hg" data-sid=""><div class="hg-head"><span class="grow muted">未分組</span></div>${loose.map(habitRow).join('')}</div>`;
  for(const g of [...db.hgroups].sort(byOrder)){
    const all=db.hitems.filter(i=>i.groupId===g.id).sort(byOrder);
    const items=hEdit?all:all.filter(i=>shows(i,hDay));
    if(!items.length&&!hEdit) continue;
    const gc=items.filter(i=>shows(i,hDay)&&fullDone(hDay,i)).length, gn=items.filter(i=>shows(i,hDay)).length;
    const fold=hFold.has(g.id);
    h+=`<div class="hg${fold?' folded':''}" data-sid="${g.id}"><div class="hg-head" data-act="fold" data-g="${g.id}" title="${fold?'展開':'收合'}">${dragHandle('hg')}<span class="fold">${fold?'▸':'▾'}</span><span class="grow">${esc(g.icon||'')} ${esc(g.name)}</span>`+
      (hEdit?`<span class="hedit"><button data-act="gup" data-g="${g.id}" title="上移">↑</button><button data-act="gdown" data-g="${g.id}" title="下移">↓</button><button data-act="gedit" data-g="${g.id}" title="編輯群組">✏️</button><button data-act="gdel" data-g="${g.id}" title="刪除群組">🗑</button></span>`
        :`<span class="cnt">${gc} / ${gn}</span>`)+'</div>';
    if(!fold) h+=items.map(habitRow).join('')+(hEdit?`<button class="hadd" data-act="iadd" data-g="${g.id}">＋ 在「${esc(g.name)}」新增習慣</button>`:'');
    h+='</div>';
  }
  if(hEdit) h+=`<button class="hadd" data-act="iadd" data-g="" style="margin-top:18px">＋ 新增習慣（不分組）</button><button class="hadd" data-act="gadd" style="margin-top:8px">＋ 新增群組</button>`;
  $('hToday').innerHTML=h||'<div class="muted">還沒有習慣。按右上「✏️ 編輯」新增，例如「💊 吃藥 每天 3 次」。</div>';
}
function moveOrder(list,item,dir){
  list.sort(byOrder).forEach((x,i)=>x.order=i*10);
  const i=list.indexOf(item), j=i+dir; if(j<0||j>=list.length) return;
  [list[i].order,list[j].order]=[list[j].order,list[i].order];
}
function habitStep(it,dir){
  const T=tgt(it), cur=getVal(hDay,it), step=+it.step||1;
  if(T===1&&!isPer(it)) return setVal(hDay,it,dir>0&&!cur?1:0);   // 只要做一次的：按一下打勾，再按一下取消
  if(dir<0) return setVal(hDay,it,Math.max(0,cur-step));
  if(periodVal(hDay,it)>=T) return toast('已經達成了 🎉 按 − 可以減回去');
  setVal(hDay,it,isPer(it)?cur+step:Math.min(T,cur+step));
}
$('hToday').onclick=async e=>{
  const b=e.target.closest('[data-act]'); if(!b) return;
  const act=b.dataset.act, it=db.hitems.find(x=>x.id===b.dataset.i), g=db.hgroups.find(x=>x.id===b.dataset.g);
  switch(act){
    case 'fold':
      if(!g) return;
      hFold.has(g.id)?hFold.delete(g.id):hFold.add(g.id); ls('hFold',JSON.stringify([...hFold])); return renderDaily();
    case 'inc': case 'dec': habitStep(it,act==='inc'?1:-1); break;
    case 'stat': hStatMode=hStatMode==='total'?'streak':'total'; ls('hStatMode',hStatMode); return renderDaily();
    case 'iadd': return openItemEd(null,b.dataset.g);
    case 'iedit': return openItemEd(it);
    case 'iup': case 'idown': moveOrder(db.hitems.filter(x=>x.groupId===it.groupId),it,act==='iup'?-1:1); save(); break;
    case 'gup': case 'gdown': moveOrder(db.hgroups,g,act==='gup'?-1:1); save(); break;
    case 'gedit': return openGroupEd(g);
    case 'gadd': return openGroupEd(null);
    case 'gdel':
      if(!await ask(`刪除群組「${g.name}」？裡面的習慣會移到「未分組」。`)) return;
      db.hitems.forEach(x=>{if(x.groupId===g.id) x.groupId='';}); db.hgroups=db.hgroups.filter(x=>x!==g); save(); break;
  }
  renderHabit();
};
// 右鍵（手機長按）圓形按鈕 = 減一次
$('hToday').addEventListener('contextmenu',e=>{const b=e.target.closest('[data-act="inc"]'); if(!b) return; e.preventDefault(); habitStep(db.hitems.find(x=>x.id===b.dataset.i),-1); renderHabit();});
/* 按住「≡」把手上下拖曳：群組換順序、群組裡的項目換順序 */
makeSortable($('hToday'),'hg','.hg',ids=>{
  reorderSubset([...db.hgroups].sort(byOrder),ids).forEach((g,i)=>g.order=i*10); save(); renderDaily();
});
makeSortable($('hToday'),'hi','.hi',(ids,el)=>{
  const gid=el.closest('.hg')?.dataset.sid;
  reorderSubset(db.hitems.filter(x=>x.groupId===gid).sort(byOrder),ids).forEach((it,i)=>it.order=i*10); save(); renderDaily();
});
$('hEditBtn').onclick=()=>{hEdit=!hEdit; renderDaily();};
$('hdPrev').onclick=()=>{hDay=addDays(hDay,-1); renderDaily();};
$('hdNext').onclick=()=>{hDay=addDays(hDay,1); renderDaily();};

/* 習慣編輯視窗 */
let hiEditing=null, hiDays=[], hiFreq='day', hiTimes=[];
const paintSeg=(id,attr,vals)=>document.querySelectorAll(`#${id} .pbtn`).forEach(b=>b.classList.toggle('on',vals.includes(b.dataset[attr])));
function hiFreqUI(){
  paintSeg('hiFreq','f',[hiFreq]);
  $('hiDaysBox').classList.toggle('hidden',hiFreq!=='day');
  $('hiEveryBox').classList.toggle('hidden',hiFreq!=='every');
  $('hiCntLbl').textContent={day:'每天要做幾次',every:'那天要做幾次',week:'每週總共要做幾次',month:'每月總共要做幾次'}[hiFreq];
}
function hiTimesUI(){
  $('hiTimes').innerHTML=hiTimes.map((t,i)=>`<span class="htime"><input type="time" value="${t}" data-ti="${i}"><button type="button" class="x" data-tdel="${i}" title="刪除">✕</button></span>`).join('')+
    '<button type="button" class="ghost" id="hiTimeAdd" style="padding:4px 10px;font-size:13px">＋ 提醒時間</button>';
}
function openItemEd(it,groupId){
  hiEditing=it; $('hiTitle').textContent=it?'編輯習慣':'新增習慣';
  $('hiGroup').innerHTML='<option value="">（不分組）</option>'+[...db.hgroups].sort(byOrder).map(g=>`<option value="${g.id}">${esc(g.icon||'')} ${esc(g.name)}</option>`).join('');
  $('hiName').value=it?.name||''; $('hiNote').value=it?.note||''; $('hiGroup').value=it?(db.hgroups.some(g=>g.id===it.groupId)?it.groupId:''):(groupId||'');
  hiFreq=it?.freq||'day'; $('hiEvery').value=it?.every||2;
  $('hiTarget').value=it?tgt(it):1; $('hiUnit').value=it?.unit||''; $('hiStep').value=it?.step||1;
  $('hiStart').value=it?.created&&it.created>'2001'?it.created:habitDay();
  hiDays=(it?.days||[0,1,2,3,4,5,6]).map(String); hiTimes=[...(it?.times||[])];
  paintSeg('hiDays','d',hiDays); hiFreqUI(); hiTimesUI();
  $('hiDel').classList.toggle('hidden',!it);
  $('hiModal').classList.remove('hidden'); $('hiName').focus();
}
$('hiFreq').onclick=e=>{const b=e.target.closest('[data-f]'); if(b){hiFreq=b.dataset.f; hiFreqUI();}};
$('hiDays').onclick=e=>{const b=e.target.closest('[data-d]'); if(!b) return; const d=b.dataset.d; hiDays=hiDays.includes(d)?hiDays.filter(x=>x!==d):[...hiDays,d]; paintSeg('hiDays','d',hiDays);};
$('hiForm').addEventListener('click',e=>{
  const q=e.target.dataset.q; if(q){hiDays=q==='all'?['0','1','2','3','4','5','6']:['1','2','3','4','5']; paintSeg('hiDays','d',hiDays); return;}
  if(e.target.id==='hiTimeAdd'){hiTimes.push(hiTimes.length?hiTimes[hiTimes.length-1]:'08:00'); hiTimesUI(); return;}
  if(e.target.dataset.tdel){hiTimes.splice(+e.target.dataset.tdel,1); hiTimesUI();}
});
$('hiTimes').onchange=e=>{const i=e.target.dataset.ti; if(i!=null&&e.target.value) hiTimes[+i]=e.target.value;};
const closeHi=()=>$('hiModal').classList.add('hidden');
$('hiCancel').onclick=closeHi; $('hiModal').onclick=e=>{if(e.target.id==='hiModal') closeHi();};
$('hiDel').onclick=async()=>{if(await ask(`刪除「${hiEditing.name}」？`)){db.hitems=db.hitems.filter(x=>x!==hiEditing); save(); closeHi(); renderHabit();}};
$('hiForm').onsubmit=e=>{e.preventDefault();
  const days=hiDays.map(Number).sort();
  if(hiFreq==='day'&&!days.length) return alert('請至少選一天');
  const start=$('hiStart').value||habitDay();
  const d={name:$('hiName').value.trim(),note:$('hiNote').value.trim(),groupId:$('hiGroup').value,freq:hiFreq,
    days:hiFreq==='day'&&days.length<7?days:null,every:hiFreq==='every'?Math.max(2,Math.round(+$('hiEvery').value||2)):null,
    target:Math.max(1,+$('hiTarget').value||1),unit:$('hiUnit').value.trim(),step:Math.max(1,+$('hiStep').value||1),
    times:[...new Set(hiTimes.filter(Boolean))].sort()};
  if(hiEditing){
    // 舊資料的開始日是 2000-01-01：沒改日期就保留，不要因為打開編輯就把以前的紀錄排除掉
    if(!(hiEditing.created&&hiEditing.created<='2001'&&start===habitDay())) d.created=start;
    Object.assign(hiEditing,d);
  }else db.hitems.push({id:uid(),order:Date.now(),created:start,...d});
  save(); closeHi(); renderHabit();};

/* 群組編輯視窗（群組只用來分類） */
let hgEditing=null;
function openGroupEd(g){
  hgEditing=g; $('hgTitle').textContent=g?'編輯群組':'新增群組';
  $('hgIcon').value=g?.icon||'📋'; $('hgName').value=g?.name||'';
  $('hgModal').classList.remove('hidden'); $('hgName').focus();
}
const closeHg=()=>$('hgModal').classList.add('hidden');
$('hgCancel').onclick=closeHg; $('hgModal').onclick=e=>{if(e.target.id==='hgModal') closeHg();};
$('hgForm').onsubmit=e=>{e.preventDefault();
  const d={icon:$('hgIcon').value.trim(),name:$('hgName').value.trim()};
  if(hgEditing) Object.assign(hgEditing,d); else db.hgroups.push({id:uid(),order:Date.now(),...d});
  save(); closeHg(); renderHabit();};
