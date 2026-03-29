// Fine-tune around F1 (C-prevC)*V + EMA + win~200
const REFS = {
  '2026-02-05': { tmc: 0.778,  tma20: 0.5826, tma50: 0.5324 },
  '2026-03-04': { tmc: 1.0000, tma20: 0.8126, tma50: 0.6667 },
  '2026-03-18': { tmc: 0.9955, tma20: 0.9807, tma50: 0.7613 },
  '2026-03-25': { tmc: 0.9761, tma20: 0.9585, tma50: 0.7926 },
}

const s = 800, to = Math.floor(Date.now()/1000), from = to - s*2*86400
const url = `https://histdatafeed.vps.com.vn/tradingview/history?symbol=PVD&resolution=D&from=${from}&to=${to}`

function cum(arr) { let s=0; return arr.map(v => { s+=v||0; return s }) }
function norm(arr) {
  const v = arr.filter(x => x!==null && !isNaN(x))
  const mn=Math.min(...v), mx=Math.max(...v)
  if(mx===mn) return arr.map(()=>0.5)
  return arr.map(x => x===null ? null : (x-mn)/(mx-mn))
}
function sma(arr, p) {
  return arr.map((_, i) => {
    if(i<p-1) return null
    const sl=arr.slice(i-p+1,i+1).filter(v=>v!==null)
    return sl.length ? sl.reduce((a,b)=>a+b,0)/sl.length : null
  })
}
function ema(arr, period) {
  const k = 2 / (period + 1)
  const result = [arr[0]]
  for (let i = 1; i < arr.length; i++) {
    result.push(arr[i] * k + result[i - 1] * (1 - k))
  }
  return result
}

const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
const j = await res.json()
const n = j.t.length
const dates = j.t.map(ts => new Date(ts * 1000).toISOString().slice(0, 10))
const C = j.c, O = j.o, H = j.h, L = j.l, V = j.v
console.log(`Records: ${n}, From: ${dates[0]}, To: ${dates[n-1]}`)

const F1 = (c,o,h,l,v) => c.map((x,i) => i===0?0:(x-c[i-1])*v[i])
const OBV = (c,o,h,l,v) => c.map((x,i) => i===0?0:(x>c[i-1]?v[i]:x<c[i-1]?-v[i]:0))

function score(fullTmc, fullTma20, fullTma50) {
  let err = 0, cnt = 0
  for (const [date, ref] of Object.entries(REFS)) {
    const idx = dates.indexOf(date)
    if (idx < 0) continue
    if (fullTmc[idx]!==null) { err += (fullTmc[idx] - ref.tmc)**2; cnt++ }
    if (fullTma20[idx]!==null) { err += (fullTma20[idx] - ref.tma20)**2; cnt++ }
    if (fullTma50[idx]!==null) { err += (fullTma50[idx] - ref.tma50)**2; cnt++ }
  }
  return cnt > 0 ? Math.sqrt(err/cnt) : 999
}

// Fine-grain search
const results = []
const dataWindows = Array.from({length: 30}, (_, i) => 170 + i * 5) // 170-315 step 5
const emaPeriods = [0, 5, 10, 15, 20, 22, 25, 27, 30, 33, 35, 40, 45, 50]

for (const fn of [['F1', F1], ['OBV', OBV]]) {
  for (const dw of dataWindows) {
    if (dw > n) continue
    const si = Math.max(0, n - dw)
    const c=C.slice(si), o=O.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si)
    const flow = fn[1](c,o,h,l,v)
    const cumFlow = cum(flow)
    
    for (const ep of emaPeriods) {
      const smoothed = ep === 0 ? cumFlow : ema(cumFlow, ep)
      const tmc = norm(smoothed)
      const pad = new Array(si).fill(null)
      const full = [...pad, ...tmc]
      const m20 = sma(full, 20), m50 = sma(full, 50)
      results.push({ fname: fn[0], dw, ep, score: score(full, m20, m50) })
    }
  }
}

results.sort((a, b) => a.score - b.score)
console.log('\n=== TOP 40 FINE-TUNED ===')
console.log('  RMSE   | Formula | DataWin | EMA')
console.log('---------|---------|---------|------')
for (const r of results.slice(0, 40)) {
  console.log(`${r.score.toFixed(5)} | ${r.fname.padEnd(7)} | ${String(r.dw).padStart(6)}  | ${String(r.ep).padStart(4)}`)
}

// Detailed for best
const best = results[0]
console.log(`\n=== BEST: ${best.fname}, dw=${best.dw}, ema=${best.ep}, RMSE=${best.score.toFixed(5)} ===`)
const bsi = Math.max(0, n - best.dw)
const bc=C.slice(bsi), bo=O.slice(bsi), bh=H.slice(bsi), bl=L.slice(bsi), bv=V.slice(bsi)
const bflow = best.fname === 'F1' ? F1(bc,bo,bh,bl,bv) : OBV(bc,bo,bh,bl,bv)
const bcum = cum(bflow)
const bsmoothed = best.ep === 0 ? bcum : ema(bcum, best.ep)
const btmc = norm(bsmoothed)
const bpad = new Array(bsi).fill(null)
const bfull = [...bpad, ...btmc]
const bm20 = sma(bfull, 20), bm50 = sma(bfull, 50)

console.log('Date       |  TMC calc |  TMC ref  | Δ TMC  |  TMA20 calc | TMA20 ref | Δ TMA20 |  TMA50 calc | TMA50 ref | Δ TMA50')
for (const [date, ref] of Object.entries(REFS)) {
  const idx = dates.indexOf(date)
  if (idx < 0) continue
  const tc = bfull[idx], m2 = bm20[idx], m5 = bm50[idx]
  const fmt = v => v!==null ? v.toFixed(4) : 'null'
  const delta = (a,b) => a!==null ? (a-b).toFixed(4) : 'N/A'
  console.log(`${date}  |  ${fmt(tc)}   |  ${ref.tmc.toFixed(4)}  | ${delta(tc,ref.tmc).padStart(7)} |   ${fmt(m2)}    |  ${ref.tma20.toFixed(4)}  | ${delta(m2,ref.tma20).padStart(7)} |   ${fmt(m5)}    |  ${ref.tma50.toFixed(4)}  | ${delta(m5,ref.tma50).padStart(7)}`)
}

// Also show OBV without EMA for comparison (our original best at those specific dates)
console.log('\n=== COMPARISON: OBV no-EMA win=250 ===')
const si2 = Math.max(0, n - 250)
const c2=C.slice(si2), o2=O.slice(si2), h2=H.slice(si2), l2=L.slice(si2), v2=V.slice(si2)
const tmc2 = norm(cum(OBV(c2,o2,h2,l2,v2)))
const pad2 = new Array(si2).fill(null)
const full2 = [...pad2, ...tmc2]
const m20_2 = sma(full2, 20), m50_2 = sma(full2, 50)
console.log('Date       |  TMC calc |  TMC ref  | Δ TMC  |  TMA20 calc | TMA20 ref | Δ TMA20 |  TMA50 calc | TMA50 ref | Δ TMA50')
for (const [date, ref] of Object.entries(REFS)) {
  const idx = dates.indexOf(date)
  if (idx < 0) continue
  const tc = full2[idx], m2 = m20_2[idx], m5 = m50_2[idx]
  const fmt = v => v!==null ? v.toFixed(4) : 'null'
  const delta = (a,b) => a!==null ? (a-b).toFixed(4) : 'N/A'
  console.log(`${date}  |  ${fmt(tc)}   |  ${ref.tmc.toFixed(4)}  | ${delta(tc,ref.tmc).padStart(7)} |   ${fmt(m2)}    |  ${ref.tma20.toFixed(4)}  | ${delta(m2,ref.tma20).padStart(7)} |   ${fmt(m5)}    |  ${ref.tma50.toFixed(4)}  | ${delta(m5,ref.tma50).padStart(7)}`)
}

// Now test: what if MAs are computed BEFORE normalization?
// i.e., MA of raw cumulative, then normalize TMC, TMA20, TMA50 all together
console.log('\n\n=== TEST: MA before norm (unified normalization) ===')
const results4 = []

for (const fn of [['F1', F1], ['OBV', OBV]]) {
  for (const dw of [150, 175, 200, 225, 250, 300]) {
    const si = Math.max(0, n - dw)
    const c=C.slice(si), o=O.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si)
    const flow = fn[1](c,o,h,l,v)
    const cumFlow = cum(flow)
    
    for (const ep of [0, 20, 25, 30, 35, 40, 50]) {
      const smoothed = ep === 0 ? cumFlow : ema(cumFlow, ep)
      
      // Compute MAs of raw smoothed cumulative
      const rawMA20 = sma(smoothed, 20)
      const rawMA50 = sma(smoothed, 50)
      
      // Normalize all three using the same min/max (from TMC)
      const valid = smoothed.filter(x => x !== null && !isNaN(x))
      const mn = Math.min(...valid), mx = Math.max(...valid)
      if (mx === mn) continue
      
      const tmcN = smoothed.map(x => x === null ? null : (x - mn) / (mx - mn))
      const ma20N = rawMA20.map(x => x === null ? null : (x - mn) / (mx - mn))
      const ma50N = rawMA50.map(x => x === null ? null : (x - mn) / (mx - mn))
      
      const pad = new Array(si).fill(null)
      const full = [...pad, ...tmcN]
      const fm20 = [...pad, ...ma20N]
      const fm50 = [...pad, ...ma50N]
      
      const sc = score(full, fm20, fm50)
      results4.push({ fname: fn[0], dw, ep, score: sc })
    }
  }
}

results4.sort((a, b) => a.score - b.score)
console.log('\n  RMSE   | Formula | DataWin | EMA')
console.log('---------|---------|---------|------')
for (const r of results4.slice(0, 20)) {
  console.log(`${r.score.toFixed(5)} | ${r.fname.padEnd(7)} | ${String(r.dw).padStart(6)}  | ${String(r.ep).padStart(4)}`)
}

// Detailed for best MA-before-norm
if (results4.length > 0) {
  const b4 = results4[0]
  console.log(`\n=== BEST MA-before-norm: ${b4.fname}, dw=${b4.dw}, ema=${b4.ep}, RMSE=${b4.score.toFixed(5)} ===`)
  const s4 = Math.max(0, n - b4.dw)
  const c4=C.slice(s4), o4=O.slice(s4), h4=H.slice(s4), l4=L.slice(s4), v4=V.slice(s4)
  const flow4 = b4.fname === 'F1' ? F1(c4,o4,h4,l4,v4) : OBV(c4,o4,h4,l4,v4)
  const cum4 = cum(flow4)
  const sm4 = b4.ep === 0 ? cum4 : ema(cum4, b4.ep)
  const rawMA20_4 = sma(sm4, 20), rawMA50_4 = sma(sm4, 50)
  const valid4 = sm4.filter(x => x!==null && !isNaN(x))
  const mn4 = Math.min(...valid4), mx4 = Math.max(...valid4)
  const t4 = sm4.map(x => (x-mn4)/(mx4-mn4))
  const m20_4 = rawMA20_4.map(x => x===null?null:(x-mn4)/(mx4-mn4))
  const m50_4 = rawMA50_4.map(x => x===null?null:(x-mn4)/(mx4-mn4))
  const pad4 = new Array(s4).fill(null)
  const full4 = [...pad4, ...t4], fm20_4 = [...pad4, ...m20_4], fm50_4 = [...pad4, ...m50_4]
  
  console.log('Date       |  TMC calc |  TMC ref  | Δ TMC  |  TMA20 calc | TMA20 ref | Δ TMA20 |  TMA50 calc | TMA50 ref | Δ TMA50')
  for (const [date, ref] of Object.entries(REFS)) {
    const idx = dates.indexOf(date)
    if (idx < 0) continue
    const tc = full4[idx], m2 = fm20_4[idx], m5 = fm50_4[idx]
    const fmt = v => v!==null ? v.toFixed(4) : 'null'
    const delta = (a,b) => a!==null ? (a-b).toFixed(4) : 'N/A'
    console.log(`${date}  |  ${fmt(tc)}   |  ${ref.tmc.toFixed(4)}  | ${delta(tc,ref.tmc).padStart(7)} |   ${fmt(m2)}    |  ${ref.tma20.toFixed(4)}  | ${delta(m2,ref.tma20).padStart(7)} |   ${fmt(m5)}    |  ${ref.tma50.toFixed(4)}  | ${delta(m5,ref.tma50).padStart(7)}`)
  }
}
