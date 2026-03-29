// Find best formula that visually matches reference chart shape
// Key insight: reference Y-axis auto-scales (starts at 0.4385 = TMA50 min)
// Reference chart: TMC ~0.58 at Jan 12, rises to 1.0 at Mar 4, stays near 1.0
const REFS = {
  '2026-02-05': { tmc: 0.778,  tma20: 0.5826, tma50: 0.5324 },
  '2026-03-04': { tmc: 1.0000, tma20: 0.8126, tma50: 0.6667 },
  '2026-03-18': { tmc: 0.9955, tma20: 0.9807, tma50: 0.7613 },
  '2026-03-25': { tmc: 0.9761, tma20: 0.9585, tma50: 0.7926 },
}
const REF_YMIN = 0.4385 // TMA50 at first displayed session (Jan ~12)

const s = 800, to = Math.floor(Date.now()/1000), from = to - s*2*86400
const url = `https://histdatafeed.vps.com.vn/tradingview/history?symbol=PVD&resolution=D&from=${from}&to=${to}`
const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
const j = await res.json()
const n = j.t.length
const dates = j.t.map(ts => new Date(ts*1000).toISOString().slice(0,10))
const C = j.c, O = j.o, H = j.h, L = j.l, V = j.v
console.log(`Total records: ${n}, From: ${dates[0]}, To: ${dates[n-1]}`)

function cumul(arr) { let s=0; return arr.map(v=>{s+=v||0;return s}) }
function norm(arr) {
  const v=arr.filter(x=>x!==null&&!isNaN(x))
  const mn=Math.min(...v),mx=Math.max(...v)
  if(mx===mn) return arr.map(()=>0.5)
  return arr.map(x=>x===null?null:(x-mn)/(mx-mn))
}
function sma(arr,p) {
  return arr.map((_,i)=>{
    if(i<p-1) return null
    return arr.slice(i-p+1,i+1).filter(v=>v!==null).reduce((a,b)=>a+b,0)/p
  })
}
function ema(arr,p) {
  const k=2/(p+1),r=[arr[0]]
  for(let i=1;i<arr.length;i++) r.push(arr[i]*k+r[i-1]*(1-k))
  return r
}

const F1 = (c,v) => c.map((x,i)=>i===0?0:(x-c[i-1])*v[i])
const OBV = (c,v) => c.map((x,i)=>i===0?0:(x>c[i-1]?v[i]:x<c[i-1]?-v[i]:0))

function evaluate(tmc, tma20, tma50, label) {
  let err=0, cnt=0
  for(const [date, ref] of Object.entries(REFS)) {
    const idx=dates.indexOf(date); if(idx<0) continue
    if(tmc[idx]!==null){err+=(tmc[idx]-ref.tmc)**2;cnt++}
    if(tma20[idx]!==null){err+=(tma20[idx]-ref.tma20)**2;cnt++}
    if(tma50[idx]!==null){err+=(tma50[idx]-ref.tma50)**2;cnt++}
  }
  const rmse = cnt>0 ? Math.sqrt(err/cnt) : 999
  // Compute visual metrics
  const disp = n - 50 // first displayed index
  const tma50min = Math.min(...tma50.slice(disp).filter(v=>v!==null))
  const tmcAtPeak = tmc[dates.indexOf('2026-03-04')]
  const tma20At0205 = tma20[dates.indexOf('2026-02-05')]
  console.log(`${label.padEnd(40)} | RMSE=${rmse.toFixed(5)} | TMC@peak=${tmcAtPeak?.toFixed(4)} | TMA50min=${tma50min?.toFixed(4)} | TMA20@0205=${tma20At0205?.toFixed(4)}`)
  return { rmse, tmc, tma20, tma50, tma50min }
}

console.log(`\n${'Formula'.padEnd(40)} | RMSE     | TMC@peak | TMA50min | TMA20@0205`)
console.log('-'.repeat(95))

const candidates = []

// Group 1: Windowed F1 + EMA on cumulative (current best)
for (const [dw, ep] of [[170,27],[175,30],[200,30],[250,50],[300,50]]) {
  const si = Math.max(0,n-dw)
  const c=C.slice(si),v=V.slice(si)
  const flow = F1(c,v), cumFlow = cumul(flow)
  const tmc = norm(ema(cumFlow, ep))
  const pad = new Array(si).fill(null)
  const ft = [...pad,...tmc], fm20=sma(ft,20), fm50=sma(ft,50)
  const r = evaluate(ft,fm20,fm50, `F1+EMA(${ep})+norm dw=${dw}`)
  candidates.push({label:`F1+EMA(${ep})+norm dw=${dw}`, r, ft, fm20, fm50})
}

// Group 2: Full history F1, EMA on cumulative  
for (const ep of [20,30,50,80,100]) {
  const flow = F1(C,V), cumFlow = cumul(flow)
  const tmc = norm(ema(cumFlow, ep))
  const fm20=sma(tmc,20), fm50=sma(tmc,50)
  const r = evaluate(tmc,fm20,fm50, `F1_full+EMA(${ep})+norm`)
  candidates.push({label:`F1_full+EMA(${ep})+norm`, r, ft:tmc, fm20, fm50})
}

// Group 3: OBV windowed
for (const [dw, ep] of [[250,0],[300,0],[250,30],[300,50],[400,50],[500,80],[n,80],[n,100]]) {
  const si = Math.max(0,n-dw)
  const c=C.slice(si),v=V.slice(si)
  const flow = OBV(c,v), cumFlow = cumul(flow)
  const smoothed = ep===0 ? cumFlow : ema(cumFlow, ep)
  const tmc = norm(smoothed)
  const pad = new Array(si).fill(null)
  const ft=[...pad,...tmc], fm20=sma(ft,20), fm50=sma(ft,50)
  const r = evaluate(ft,fm20,fm50, `OBV+EMA(${ep})+norm dw=${dw}`)
  candidates.push({label:`OBV+EMA(${ep})+norm dw=${dw}`, r, ft, fm20, fm50})
}

// Group 4: Full history OBV + EMA
for (const ep of [0,20,30,50,80,100,150]) {
  const flow = OBV(C,V), cumFlow = cumul(flow)
  const smoothed = ep===0 ? cumFlow : ema(cumFlow, ep)
  const tmc = norm(smoothed)
  const fm20=sma(tmc,20), fm50=sma(tmc,50)
  const r = evaluate(tmc,fm20,fm50, `OBV_full+EMA(${ep})+norm`)
  candidates.push({label:`OBV_full+EMA(${ep})+norm`, r, ft:tmc, fm20, fm50})
}

// Group 5: Composite RMSE + visual score
// Best = minimizes RMSE AND TMA50min closest to 0.4385 AND TMC@peak closest to 1.0
candidates.sort((a,b)=>{
  // Combined score = RMSE + 0.3*(|TMA50min - 0.4385|) + 0.5*(1-TMC@peak)
  const score = (x) => {
    const peakIdx = dates.indexOf('2026-03-04')
    const tmcPeak = x.ft[peakIdx] ?? 0
    const tma50min = x.r.tma50min ?? 1
    return x.r.rmse + 0.3*Math.abs(tma50min-0.4385) + 0.5*(1-tmcPeak)
  }
  return score(a)-score(b)
})

console.log('\n=== RANKING BY COMBINED SCORE (RMSE + TMA50min + peak alignment) ===')
for (let i=0;i<5;i++) {
  const b = candidates[i]
  const peakIdx = dates.indexOf('2026-03-04')
  const tma50min = Math.min(...b.fm50.slice(n-50).filter(v=>v!==null))
  console.log(`#${i+1}: ${b.label}`)
  console.log(`     RMSE=${b.r.rmse.toFixed(5)}, TMC@03-04=${b.ft[peakIdx]?.toFixed(4)}, TMA50min=${tma50min?.toFixed(4)} (ref 0.4385)`)
  console.log('     Date       |  TMC  |  TMA20 | TMA50')
  for(const [dt, ref] of Object.entries(REFS)) {
    const idx=dates.indexOf(dt)
    if(idx<0) continue
    const tc=b.ft[idx],m2=b.fm20[idx],m5=b.fm50[idx]
    console.log(`     ${dt}  | ${tc?.toFixed(4)} | ${m2?.toFixed(4)} | ${m5?.toFixed(4)}  (ref: ${ref.tmc}/${ref.tma20}/${ref.tma50})`)
  }
}
