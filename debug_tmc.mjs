// =================================================================
// Exact reference values from the actual system tooltips
// =================================================================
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
function movAvg(arr, p) {
  return arr.map((_, i) => {
    if(i<p-1) return null
    const sl=arr.slice(i-p+1,i+1).filter(v=>v!==null)
    return sl.length ? sl.reduce((a,b)=>a+b,0)/sl.length : null
  })
}

const res = await fetch(url, {headers:{'User-Agent':'Mozilla/5.0'}})
const j = await res.json()
const n = j.t.length
const dates = j.t.map(ts => new Date(ts*1000).toISOString().slice(0,10))
const C = j.c, O = j.o, H = j.h, L = j.l, V = j.v
console.log(`Records: ${n}, From: ${dates[0]}, To: ${dates[n-1]}`)

const formulas = {
  'F1: (C-prevC)*V':    (c,o,h,l,v) => c.map((x,i) => i===0?0:(x-c[i-1])*v[i]),
  'F2: OBV':            (c,o,h,l,v) => c.map((x,i) => i===0?0:(x>c[i-1]?v[i]:x<c[i-1]?-v[i]:0)),
  'F3: (C-O)*V':        (c,o,h,l,v) => c.map((x,i) => (x-o[i])*v[i]),
  'F4: Chaikin AD':     (c,o,h,l,v) => c.map((x,i) => { const r=h[i]-l[i]; return r===0?0:((x-l[i])-(h[i]-x))/r*v[i] }),
  'F5: TP flow':        (c,o,h,l,v) => { const tp=c.map((x,i)=>(h[i]+l[i]+x)/3); return tp.map((x,i)=>i===0?0:(x-tp[i-1])*v[i]) },
  'F6: %change*V':      (c,o,h,l,v) => c.map((x,i) => i===0?0:((x/c[i-1])-1)*v[i]),
  'F7: MFI-style':      (c,o,h,l,v) => { const tp=c.map((x,i)=>(h[i]+l[i]+x)/3); return tp.map((x,i)=>i===0?0:(x>=tp[i-1]?1:-1)*tp[i]*v[i]) },
  'F8: dC only':        (c,o,h,l,v) => c.map((x,i) => i===0?0:x-c[i-1]),
  'F9: close itself':   (c,o,h,l,v) => c.map(x => x),
  'F10: sign(dC)*V':    (c,o,h,l,v) => c.map((x,i) => i===0?0:Math.sign(x-c[i-1])*v[i]),
  'F11: stoch*V':       (c,o,h,l,v) => c.map((x,i) => { const r=h[i]-l[i]; return r===0?0.5*v[i]:(x-l[i])/r*v[i] }),
  'F12: Williams AD':   (c,o,h,l,v) => c.map((x,i) => { if(i===0)return 0; const trh=Math.max(h[i],c[i-1]),trl=Math.min(l[i],c[i-1]); return x>c[i-1]?x-trl:x<c[i-1]?x-trh:0 }),
}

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

const results = []
const windows = [100,150,200,250,300,350,400,500,n]

for (const [fname, fn] of Object.entries(formulas)) {
  for (const win of windows) {
    const si = Math.max(0, n - win)
    const c=C.slice(si), o=O.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si)
    const flow = fn(c,o,h,l,v)
    
    // Method A: flow → cumulative → normalize
    const tmcA = norm(cum(flow))
    const padA = new Array(si).fill(null)
    const fA = [...padA, ...tmcA]
    const m20A = movAvg(fA, 20), m50A = movAvg(fA, 50)
    results.push({ fname, win, method: 'cum→norm', score: score(fA, m20A, m50A) })
    
    // Method B: flow → normalize only
    const tmcB = norm(flow)
    const fB = [...padA, ...tmcB]
    const m20B = movAvg(fB, 20), m50B = movAvg(fB, 50)
    results.push({ fname, win, method: 'norm-only', score: score(fB, m20B, m50B) })
  }
}

results.sort((a,b) => a.score - b.score)
console.log('\n=== TOP 20 BEST MATCHES ===')
console.log('  RMSE   | Formula                | Window | Method')
console.log('---------|------------------------|--------|----------')
for (const r of results.slice(0, 20)) {
  console.log(`${r.score.toFixed(5)} | ${r.fname.padEnd(22)} | ${String(r.win).padStart(5)}  | ${r.method}`)
}

// Detailed comparison for top 3
for (let rank = 0; rank < 3; rank++) {
  const best = results[rank]
  console.log(`\n=== #${rank+1}: ${best.fname}, win=${best.win}, ${best.method}, RMSE=${best.score.toFixed(5)} ===`)
  const bsi = Math.max(0, n - best.win)
  const bc=C.slice(bsi), bo=O.slice(bsi), bh=H.slice(bsi), bl=L.slice(bsi), bv=V.slice(bsi)
  const bflow = formulas[best.fname](bc,bo,bh,bl,bv)
  const btmc = best.method === 'cum→norm' ? norm(cum(bflow)) : norm(bflow)
  const bpad = new Array(bsi).fill(null)
  const bfull = [...bpad, ...btmc]
  const btma20 = movAvg(bfull, 20), btma50 = movAvg(bfull, 50)
  
  console.log('Date       |  TMC calc |  TMC ref  |  TMA20 calc | TMA20 ref | TMA50 calc | TMA50 ref')
  for (const [date, ref] of Object.entries(REFS)) {
    const idx = dates.indexOf(date)
    if (idx < 0) { console.log(`${date} | NOT FOUND`); continue }
    const tc = bfull[idx]?.toFixed(4)??'null', m2 = btma20[idx]?.toFixed(4)??'null', m5 = btma50[idx]?.toFixed(4)??'null'
    console.log(`${date}  |  ${tc}   |  ${ref.tmc.toFixed(4)}  |   ${m2}    |  ${ref.tma20.toFixed(4)}  |   ${m5}    |  ${ref.tma50.toFixed(4)}`)
  }
}

// =============================================
// TEST: COMPUTE FULL, NORMALIZE DISPLAY ONLY
// =============================================
console.log('\n\n======= DISPLAY-ONLY NORMALIZATION =======')
console.log('Compute cumulative over full warmup, normalize only over last 50 (displayed) sessions')

const bestFormulas = {
  'F1: (C-prevC)*V':  (c,o,h,l,v) => c.map((x,i) => i===0?0:(x-c[i-1])*v[i]),
  'F2: OBV':          (c,o,h,l,v) => c.map((x,i) => i===0?0:(x>c[i-1]?v[i]:x<c[i-1]?-v[i]:0)),
  'F10: sign(dC)*V':  (c,o,h,l,v) => c.map((x,i) => i===0?0:Math.sign(x-c[i-1])*v[i]),
  'F11: stoch*V':     (c,o,h,l,v) => c.map((x,i) => { const r=h[i]-l[i]; return r===0?0.5*v[i]:(x-l[i])/r*v[i] }),
}

function scoreRun(fullTmc, fullTma20, fullTma50) {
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

const dispResults = []
const displaySize = 50

for (const [fname, fn] of Object.entries(bestFormulas)) {
  for (const win of [100,150,200,250,300,350,400,500,n]) {
    const si = Math.max(0, n - win)
    const c=C.slice(si), o=O.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si)
    const flow = fn(c,o,h,l,v)
    const cumArr = cum(flow)
    
    // Take last `displaySize` of cumulative, normalize only those
    const dispStart = cumArr.length - displaySize
    if (dispStart < 0) continue
    const dispCum = cumArr.slice(dispStart)
    const tmcDisp = norm(dispCum)
    
    // Map to full-length array
    const full = new Array(n).fill(null)
    const globalStart = si + dispStart
    for (let k = 0; k < tmcDisp.length; k++) {
      full[globalStart + k] = tmcDisp[k]
    }
    const m20 = movAvg(full, 20), m50 = movAvg(full, 50)
    const sc = scoreRun(full, m20, m50)
    dispResults.push({ fname, win, score: sc })
  }
}

dispResults.sort((a,b) => a.score - b.score)
console.log('\n  RMSE   | Formula                | Window')
console.log('---------|------------------------|---------')
for (const r of dispResults.slice(0, 15)) {
  console.log(`${r.score.toFixed(5)} | ${r.fname.padEnd(22)} | ${String(r.win).padStart(5)}`)
}

// Best display-only
const bd = dispResults[0]
console.log(`\n=== BEST DISPLAY-NORM: ${bd.fname}, win=${bd.win}, RMSE=${bd.score.toFixed(5)} ===`)
const bdsi = Math.max(0, n - bd.win)
const bdc=C.slice(bdsi), bdo=O.slice(bdsi), bdh=H.slice(bdsi), bdl=L.slice(bdsi), bdv=V.slice(bdsi)
const bdflow = bestFormulas[bd.fname](bdc,bdo,bdh,bdl,bdv)
const bdcum = cum(bdflow)
const bdDispStart = bdcum.length - displaySize
const bdtmc = norm(bdcum.slice(bdDispStart))
const bdfull = new Array(n).fill(null)
for (let k = 0; k < bdtmc.length; k++) bdfull[bdsi + bdDispStart + k] = bdtmc[k]
const bdtma20 = movAvg(bdfull, 20), bdtma50 = movAvg(bdfull, 50)

console.log('Date       |  TMC calc |  TMC ref  |  TMA20 calc | TMA20 ref | TMA50 calc | TMA50 ref')
for (const [date, ref] of Object.entries(REFS)) {
  const idx = dates.indexOf(date)
  if (idx < 0) continue
  const tc = bdfull[idx]?.toFixed(4)??'null', m2 = bdtma20[idx]?.toFixed(4)??'null', m5 = bdtma50[idx]?.toFixed(4)??'null'
  console.log(`${date}  |  ${tc}   |  ${ref.tmc.toFixed(4)}  |   ${m2}    |  ${ref.tma20.toFixed(4)}  |   ${m5}    |  ${ref.tma50.toFixed(4)}`)
}

// =============================================
// TEST: Compute full, normalize over WARMUP+DISPLAY but MA ONLY OVER DISPLAY
// =============================================
console.log('\n\n======= FULL NORM, MA OVER DISPLAY =======')
console.log('Full cumulative normalized, but MA20/MA50 computed only from displayed 50 TMC values')

const maResults = []
for (const [fname, fn] of Object.entries(bestFormulas)) {
  for (const win of [100,150,200,250,300,350,400,500,n]) {
    const si = Math.max(0, n - win)
    const c=C.slice(si), o=O.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si)
    const flow = fn(c,o,h,l,v)
    const tmcAll = norm(cum(flow))
    const pad = new Array(si).fill(null)
    const full = [...pad, ...tmcAll]
    
    // MA computed over full (including warmup data before display)
    const m20 = movAvg(full, 20), m50 = movAvg(full, 50)
    const sc = scoreRun(full, m20, m50)
    maResults.push({ fname, win, score: sc })
  }
}
// Already tested this above, skip

// =============================================
// CRITICAL: raw cumOBV values comparison
// =============================================
console.log('\n\n======= RAW DATA DEBUG: OBV cum values around peak =======')
const obvFn = (c,o,h,l,v) => c.map((x,i) => i===0?0:(x>c[i-1]?v[i]:x<c[i-1]?-v[i]:0))
const allOBV = obvFn(C,O,H,L,V)
const cumOBV = cum(allOBV)
const peakIdx = dates.indexOf('2026-03-04')
console.log('Date       | Close  | Volume    | OBV flow  | cumOBV     | ΔClose')
for (let i = Math.max(0,peakIdx-3); i <= Math.min(n-1, peakIdx+20); i++) {
  const dc = i>0 ? (C[i]-C[i-1]).toFixed(3) : '0'
  console.log(`${dates[i]} | ${C[i].toFixed(2).padStart(6)} | ${String(V[i]).padStart(9)} | ${String(allOBV[i]).padStart(9)} | ${cumOBV[i].toFixed(0).padStart(10)} | ${dc}`)
}
