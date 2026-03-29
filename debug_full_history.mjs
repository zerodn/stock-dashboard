// Test: full-history F1 cumulative normalization
// Reference: TMC stays near 1.0 after peak — suggests huge normalization range
const REFS = {
  '2026-02-05': { tmc: 0.778,  tma20: 0.5826, tma50: 0.5324 },
  '2026-03-04': { tmc: 1.0000, tma20: 0.8126, tma50: 0.6667 },
  '2026-03-18': { tmc: 0.9955, tma20: 0.9807, tma50: 0.7613 },
  '2026-03-25': { tmc: 0.9761, tma20: 0.9585, tma50: 0.7926 },
}
const s = 800, to = Math.floor(Date.now()/1000), from = to - s*2*86400
const url = `https://histdatafeed.vps.com.vn/tradingview/history?symbol=PVD&resolution=D&from=${from}&to=${to}`
const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
const j = await res.json()
const n = j.t.length
const dates = j.t.map(ts => new Date(ts*1000).toISOString().slice(0,10))
const C = j.c, O = j.o, H = j.h, L = j.l, V = j.v
console.log(`Total records: ${n}, From: ${dates[0]}, To: ${dates[n-1]}`)

function cumul(arr) { let s=0; return arr.map(v => { s+=v||0; return s }) }
function norm(arr) {
  const v = arr.filter(x=>x!==null&&!isNaN(x))
  const mn=Math.min(...v), mx=Math.max(...v)
  if(mx===mn) return arr.map(()=>0.5)
  return arr.map(x => x===null ? null : (x-mn)/(mx-mn))
}
function sma(arr, p) {
  return arr.map((_,i) => {
    if(i<p-1) return null
    return arr.slice(i-p+1,i+1).reduce((a,b)=>a+b,0)/p
  })
}
function ema(arr, p) {
  const k=2/(p+1), r=[arr[0]]
  for(let i=1;i<arr.length;i++) r.push(arr[i]*k+r[i-1]*(1-k))
  return r
}

function score(fTmc, fTma20, fTma50) {
  let err=0, cnt=0
  for(const [date, ref] of Object.entries(REFS)) {
    const idx=dates.indexOf(date); if(idx<0) continue
    if(fTmc[idx]!==null){err+=(fTmc[idx]-ref.tmc)**2;cnt++}
    if(fTma20[idx]!==null){err+=(fTma20[idx]-ref.tma20)**2;cnt++}
    if(fTma50[idx]!==null){err+=(fTma50[idx]-ref.tma50)**2;cnt++}
  }
  return cnt>0 ? Math.sqrt(err/cnt) : 999
}

const F1 = (c,v) => c.map((x,i) => i===0?0:(x-c[i-1])*v[i])
const OBV = (c,v) => c.map((x,i) => i===0?0:(x>c[i-1]?v[i]:x<c[i-1]?-v[i]:0))

// ========== STEP 1: Full-history cumulative analysis ==========
console.log('\n=== FULL HISTORY CUMULATIVE STATS ===')
const flowF1 = F1(C, V)
const flowOBV = OBV(C, V)
const cumF1 = cumul(flowF1)
const cumOBV = cumul(flowOBV)

console.log(`F1 cumulative: min=${Math.min(...cumF1).toExponential(3)}, max=${Math.max(...cumF1).toExponential(3)}`)
console.log(`OBV cumulative: min=${Math.min(...cumOBV).toExponential(3)}, max=${Math.max(...cumOBV).toExponential(3)}`)

// Show cumulative values at reference dates
console.log('\nDate       | cumF1           | cumOBV')
for(const date of Object.keys(REFS)) {
  const idx=dates.indexOf(date)
  if(idx<0){console.log(`${date} | NOT FOUND`);continue}
  console.log(`${date} | ${cumF1[idx].toFixed(0).padStart(15)} | ${cumOBV[idx].toFixed(0).padStart(12)}`)
}
// Also show min date
const minF1Idx = cumF1.indexOf(Math.min(...cumF1))
const minOBVIdx = cumOBV.indexOf(Math.min(...cumOBV))
console.log(`F1 min date: ${dates[minF1Idx]}, value: ${cumF1[minF1Idx].toFixed(0)}`)
console.log(`OBV min date: ${dates[minOBVIdx]}, value: ${cumOBV[minOBVIdx].toFixed(0)}`)

// ========== STEP 2: Try full-history normalization (no window) ==========
console.log('\n=== FULL HISTORY: F1 or OBV, global norm, with/without EMA ===')
const results = []

const formulas = [
  ['F1', F1(C,V)],
  ['OBV', OBV(C,V)],
]
const emaPeriods = [0, 3, 5, 7, 10, 13, 15, 20, 27, 30, 50]

for(const [fname, rawFlow] of formulas) {
  const cumFlow = cumul(rawFlow)
  for(const ep of emaPeriods) {
    const smoothed = ep===0 ? cumFlow : ema(cumFlow, ep)
    const tmc = norm(smoothed)
    const tma20 = sma(tmc, 20)
    const tma50 = sma(tmc, 50)
    results.push({ fname, ep, tmc, tma20, tma50, rmse: score(tmc, tma20, tma50) })
  }
  // Also try EMA on raw flow THEN cumulate THEN norm
  for(const ep of [3,5,7,10,13,15,20,27,30,50]) {
    const smoothedFlow = ema(rawFlow, ep)
    const cumSmoothed = cumul(smoothedFlow)
    const tmc = norm(cumSmoothed)
    const tma20 = sma(tmc, 20)
    const tma50 = sma(tmc, 50)
    results.push({ fname: fname+'_preEMA', ep, tmc, tma20, tma50, rmse: score(tmc, tma20, tma50) })
  }
}

results.sort((a,b)=>a.rmse-b.rmse)
console.log('\n  RMSE   | Formula         | EMA period')
console.log('---------|-----------------|------------')
for(const r of results.slice(0,20)) {
  console.log(`${r.rmse.toFixed(5)} | ${r.fname.padEnd(15)} | ${r.ep}`)
}

// Detailed for best
for(let rank=0;rank<3;rank++) {
  const best = results[rank]
  console.log(`\n=== #${rank+1}: ${best.fname} ema=${best.ep} RMSE=${best.rmse.toFixed(5)} ===`)
  console.log('Date       |  TMC calc |  TMC ref  |   Δ    | TMA20 calc | TMA20 ref |   Δ    | TMA50 calc | TMA50 ref |   Δ')
  for(const [date, ref] of Object.entries(REFS)) {
    const idx=dates.indexOf(date); if(idx<0) continue
    const tc=best.tmc[idx], m2=best.tma20[idx], m5=best.tma50[idx]
    const fmt=v=>v!=null?v.toFixed(4):'null'
    const d=(a,b)=>a!=null?((a-b>=0?'+':'')+(a-b).toFixed(4)):'N/A'
    console.log(`${date}  | ${fmt(tc)}    | ${ref.tmc.toFixed(4)}    | ${d(tc,ref.tmc).padStart(7)} | ${fmt(m2)}     | ${ref.tma20.toFixed(4)}    | ${d(m2,ref.tma20).padStart(7)} | ${fmt(m5)}     | ${ref.tma50.toFixed(4)}    | ${d(m5,ref.tma50).padStart(7)}`)
  }
}

// ========== STEP 3: Show what the curve looks like (display window) ==========
const best = results[0]
console.log(`\n=== DISPLAY WINDOW (last 50 sessions) for best formula ===`)
console.log(`Formula: ${best.fname} ema=${best.ep}`)
console.log('Date       |   TMC  |  TMA20 |  TMA50')
for(let i=n-50;i<n;i++) {
  const tc=best.tmc[i], m2=best.tma20[i], m5=best.tma50[i]
  const fmt=v=>v!=null?v.toFixed(4):'  null'
  if(i%5===0 || Object.keys(REFS).includes(dates[i]))
    console.log(`${dates[i]}  | ${fmt(tc)} | ${fmt(m2)} | ${fmt(m5)}`)
}
// Min value in last 50 sessions (what Y-axis would start at)
const disp50 = best.tma50.slice(n-50)
const nonNullDisp = disp50.filter(x=>x!==null)
console.log(`\nTMA50 min in display window: ${nonNullDisp.length>0?Math.min(...nonNullDisp).toFixed(4):'N/A'} (reference Y-axis start: 0.4385)`)
