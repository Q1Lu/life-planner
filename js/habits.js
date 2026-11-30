/* ---------- 共用：時間格式 ---------- */
function fmtDur(min){min=Math.round(min); const h=Math.floor(min/60), m=min%60; return h?(m?`${h} 小時 ${m} 分`:`${h} 小時`):`${m} 分`;}
function fmtClock(sec){sec=Math.max(0,Math.round(sec)); const h=Math.floor(sec/3600), m=Math.floor(sec/60)%60, s=sec%60; return (h?h+':'+pad(m):pad(m))+':'+pad(s);}

/* ---------- 習慣頁 ----------
   以前的「計時習慣」已經併進習慣（每週 N 次）；要計時就到番茄鐘，在「正在處理哪項工作」選那個習慣 */
function renderHabit(){renderDaily(); renderHabStats();}
