// Targeted DSP test — focus on Stochastic 5-20 periods and CLV variants
// Key reference values from chart image (approximate):
// Jan-12≈0.55, Jan-19≈0.55, Jan-22≈0.23(trough before Tet), Mar-04≈0.85,
// Mar-09≈0.30, Mar-18≈0.27, Mar-25≈0.17, Mar-27≈0.17

const s = 800, to = Math.floor(Date.now()/1000), from = to - s*2*86400
const url = `https://histdatafeed.vps.com.vn/tradingview/history?symbol=PVD&resolution=D&from=${from}&to=${to}`
const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
const j = await res.json()
const n = j.t.length
const dates = j.t.map(ts => new Date(ts*1000).toISOString().slice(0,10))
const C = j.c, O = j.o, H = j.h, L = j.l, V = j.v
console.log(`Records: ${n}, From: ${dates[0]}, To: ${dates[n-1]}`)

function norm(arr) {
  const v=arr.filter(x=>x!==null&&!isNaN(x))
  const mn=Math.min(...v), mx=Math.max(...v)
  if(mx===mn) return arr.map(()=>0.5)
  return arr.map(x=>x===null?null:(x-mn)/(mx-mn))
}
function sma(arr,p){return arr.map((_,i)=>{if(i<p-1)return null;return arr.slice(i-p+1,i+1).reduce((a,b)=>a+b,0)/p})}
function ema(arr,p){const k=2/(p+1),r=[arr[0]];for(let i=1;i<arr.length;i++)r.push(arr[i]*k+r[i-1]*(1-k));return r}

// Use 200-bar window
const si = Math.max(0, n - 200)
const c=C.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si)
const m = c.length, pad=new Array(si).fill(null)

// Show OHLCV around key dates
console.log('\n=== RAW OHLCV for key dates ===')
console.log('Date       |  Open |  High |   Low | Close | Volume    | CLV')
const keyDates = ['2026-01-12','2026-01-19','2026-01-22','2026-03-04','2026-03-05','2026-03-06','2026-03-09','2026-03-10','2026-03-18','2026-03-25','2026-03-27']
for(const d of keyDates) {
  const idx=dates.indexOf(d)
  if(idx<0){console.log(`${d} | NOT FOUND`);continue}
  const hi=H[idx]??0, li=L[idx]??0, ci=C[idx]??0, oi=O[idx]??0, vi=V[idx]??0
  const clv=hi-li===0?0:((ci-li)-(hi-ci))/(hi-li)
  console.log(`${d} | ${oi.toFixed(2).padStart(5)} | ${hi.toFixed(2).padStart(5)} | ${li.toFixed(2).padStart(5)} | ${ci.toFixed(2).padStart(5)} | ${String(vi).padStart(9)} | ${clv.toFixed(3)}`)
}

// Reference values (approximate from chart image)
const REF = {
  '2026-01-12': 0.55,
  '2026-01-19': 0.55,
  '2026-03-04': 0.85,
  '2026-03-09': 0.30,
  '2026-03-18': 0.27,
  '2026-03-25': 0.17,
  '2026-03-27': 0.17,
}
const refDates = Object.keys(REF)

function scoreFormula(vals) {
  let err=0, cnt=0
  for(const [d, ref] of Object.entries(REF)) {
    const idx=dates.indexOf(d); if(idx<0) continue
    const val=vals[idx]; if(val===null||isNaN(val)) continue
    err+=(val-ref)**2; cnt++
  }
  return cnt>0 ? Math.sqrt(err/cnt) : 999
}

const results = []

// Test Stochastic %K with periods 5-20
console.log('\n=== Results ===')
for(const period of [5,6,7,8,9,10,11,12,13,14,15,16,17,18,20]) {
  const stoch = dates.map((_, gi) => {
    const li = gi - si // local index
    if(li<0) return null
    const from2=Math.max(0,li-period+1)
    const sl=l.slice(from2,li+1), sh=h.slice(from2,li+1)
    const mn=Math.min(...sl), mx=Math.max(...sh)
    return mx===mn ? 0.5 : (c[li]-mn)/(mx-mn)
  })
  const sc = scoreFormula(stoch)
  const vals = refDates.map(d=>{const i=dates.indexOf(d);return i>=0&&stoch[i]!==null?stoch[i].toFixed(3):' --- '})
  results.push({label:`Stoch${period}`, sc, vals})
}

// Test CLV variants (local index)
const clvArr = Array.from({length:m}, (_,i)=>{
  const r=h[i]-l[i]; return r===0?0:((c[i]-l[i])-(h[i]-c[i]))/r
})
const csiArr = Array.from({length:m}, (_,i)=>{
  const r=h[i]-l[i]; return r===0?0.5:(c[i]-l[i])/r
})

for(const [label, rawArr] of [['CLV_norm200',clvArr],['CSI_norm200',csiArr]]) {
  const full=[...pad,...norm(rawArr)]
  const sc=scoreFormula(full)
  const vals=refDates.map(d=>{const i=dates.indexOf(d);return i>=0&&full[i]!==null?full[i].toFixed(3):' --- '})
  results.push({label, sc, vals})
}

// CLV with EMA smoothing
for(const ep of [2,3,4,5,7,10]) {
  const smoothed=ema(clvArr,ep)
  const full=[...pad,...norm(smoothed)]
  const sc=scoreFormula(full)
  const vals=refDates.map(d=>{const i=dates.indexOf(d);return i>=0&&full[i]!==null?full[i].toFixed(3):' --- '})
  results.push({label:`CLV_EMA${ep}_norm`, sc, vals})
}

// CSI with EMA smoothing
for(const ep of [2,3,4,5,7,10]) {
  const smoothed=ema(csiArr,ep)
  const full=[...pad,...norm(smoothed)]
  const sc=scoreFormula(full)
  const vals=refDates.map(d=>{const i=dates.indexOf(d);return i>=0&&full[i]!==null?full[i].toFixed(3):' --- '})
  results.push({label:`CSI_EMA${ep}_norm`, sc, vals})
}

// CLV×Volume per session normalized
const clvVolArr=Array.from({length:m},(_,i)=>{const r=h[i]-l[i];return r===0?0:((c[i]-l[i])-(h[i]-c[i]))/r*v[i]})
for(const ep of [0,2,3,5]) {
  const smoothed=ep===0?clvVolArr:ema(clvVolArr,ep)
  const full=[...pad,...norm(smoothed)]
  const sc=scoreFormula(full)
  const vals=refDates.map(d=>{const i=dates.indexOf(d);return i>=0&&full[i]!==null?full[i].toFixed(3):' --- '})
  results.push({label:`CLV_V_EMA${ep}`, sc, vals})
}

results.sort((a,b)=>a.sc-b.sc)

console.log(`\n${'Formula'.padEnd(18)} | RMSE  | ${refDates.map(d=>d.slice(5)).join(' | ')}`)
console.log(`${'Ref values'.padEnd(18)} |       | ${Object.values(REF).map(v=>v.toFixed(3)).join(' | ')}`)
console.log('-'.repeat(18+5+refDates.length*8))
for(const r of results) {
  console.log(`${r.label.padEnd(18)} | ${r.sc.toFixed(4)} | ${r.vals.join(' | ')}`)
}
