// Deep test: EMA smoothed cumulative + more variants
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
// EMA for nullable arrays (skip nulls at start)
function emaN(arr, period) {
  const k = 2 / (period + 1)
  const result = new Array(arr.length).fill(null)
  let started = false
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] === null) continue
    if (!started) { result[i] = arr[i]; started = true; continue }
    const prev = result.slice(0, i).reverse().find(x => x !== null)
    result[i] = arr[i] * k + prev * (1 - k)
  }
  return result
}

const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
const j = await res.json()
const n = j.t.length
const dates = j.t.map(ts => new Date(ts * 1000).toISOString().slice(0, 10))
const C = j.c, O = j.o, H = j.h, L = j.l, V = j.v
console.log(`Records: ${n}, From: ${dates[0]}, To: ${dates[n-1]}`)

const formulas = {
  'F1: (C-prevC)*V': (c,o,h,l,v) => c.map((x,i) => i===0?0:(x-c[i-1])*v[i]),
  'F2: OBV':         (c,o,h,l,v) => c.map((x,i) => i===0?0:(x>c[i-1]?v[i]:x<c[i-1]?-v[i]:0)),
  'F4: Chaikin AD':  (c,o,h,l,v) => c.map((x,i) => { const r=h[i]-l[i]; return r===0?0:((x-l[i])-(h[i]-x))/r*v[i] }),
  'F10: sign(dC)*V': (c,o,h,l,v) => c.map((x,i) => i===0?0:Math.sign(x-c[i-1])*v[i]),
  'F11: stoch*V':    (c,o,h,l,v) => c.map((x,i) => { const r=h[i]-l[i]; return r===0?0.5*v[i]:(x-l[i])/r*v[i] }),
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

// ==========================================
// Test A: flow → cum → EMA smooth → global norm → SMA20/SMA50
// ==========================================
console.log('\n======= A: cum → EMA → norm → SMA =======')
const results = []
const dataWindows = [150, 200, 250, 300, 350, 400, 500, n]
const emaPeriods = [3, 5, 7, 10, 15, 20, 25, 30, 40, 50, 75, 100]

for (const [fname, fn] of Object.entries(formulas)) {
  for (const dw of dataWindows) {
    const si = Math.max(0, n - dw)
    const c=C.slice(si), o=O.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si)
    const flow = fn(c,o,h,l,v)
    const cumFlow = cum(flow)
    for (const ep of emaPeriods) {
      const smoothed = ema(cumFlow, ep)
      const tmc = norm(smoothed)
      const pad = new Array(si).fill(null)
      const full = [...pad, ...tmc]
      const m20 = sma(full, 20), m50 = sma(full, 50)
      results.push({ fname, dw, ep, score: score(full, m20, m50), method: 'A' })
    }
  }
}

// ==========================================
// Test B: flow → cum → norm → EMA20/EMA50 (instead of SMA)
// ==========================================
console.log('======= B: cum → norm → EMA20/EMA50 =======')
for (const [fname, fn] of Object.entries(formulas)) {
  for (const dw of dataWindows) {
    const si = Math.max(0, n - dw)
    const c=C.slice(si), o=O.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si)
    const flow = fn(c,o,h,l,v)
    const cumFlow = cum(flow)
    const tmc = norm(cumFlow)
    const pad = new Array(si).fill(null)
    const full = [...pad, ...tmc]
    // EMA instead of SMA for moving averages
    const m20 = emaN(full, 20), m50 = emaN(full, 50)
    results.push({ fname, dw, ep: 0, score: score(full, m20, m50), method: 'B-ema' })
  }
}

// ==========================================
// Test C: flow → cum → EMA → norm → EMA20/EMA50
// ==========================================
console.log('======= C: cum → EMA → norm → EMA20/EMA50 =======')
for (const [fname, fn] of Object.entries(formulas)) {
  for (const dw of dataWindows) {
    const si = Math.max(0, n - dw)
    const c=C.slice(si), o=O.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si)
    const flow = fn(c,o,h,l,v)
    const cumFlow = cum(flow)
    for (const ep of emaPeriods) {
      const smoothed = ema(cumFlow, ep)
      const tmc = norm(smoothed)
      const pad = new Array(si).fill(null)
      const full = [...pad, ...tmc]
      const m20 = emaN(full, 20), m50 = emaN(full, 50)
      results.push({ fname, dw, ep, score: score(full, m20, m50), method: 'C' })
    }
  }
}

// ==========================================
// Test D: flow → EMA → cum → norm → SMA20/SMA50
// ==========================================
console.log('======= D: EMA(flow) → cum → norm → SMA =======')
for (const [fname, fn] of Object.entries(formulas)) {
  for (const dw of dataWindows) {
    const si = Math.max(0, n - dw)
    const c=C.slice(si), o=O.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si)
    const flow = fn(c,o,h,l,v)
    for (const ep of emaPeriods) {
      const smoothedFlow = ema(flow, ep)
      const cumFlow = cum(smoothedFlow)
      const tmc = norm(cumFlow)
      const pad = new Array(si).fill(null)
      const full = [...pad, ...tmc]
      const m20 = sma(full, 20), m50 = sma(full, 50)
      results.push({ fname, dw, ep, score: score(full, m20, m50), method: 'D' })
    }
  }
}

// Sort all results
results.sort((a, b) => a.score - b.score)
console.log('\n\n=== TOP 30 ACROSS ALL METHODS ===')
console.log('  RMSE   | Method | Formula                | DataWin | EMA')
console.log('---------|--------|------------------------|---------|------')
for (const r of results.slice(0, 30)) {
  console.log(`${r.score.toFixed(5)} | ${r.method.padEnd(6)} | ${r.fname.padEnd(22)} | ${String(r.dw).padStart(6)}  | ${String(r.ep).padStart(4)}`)
}

// Detailed for top 5
for (let rank = 0; rank < 5; rank++) {
  const best = results[rank]
  console.log(`\n=== #${rank+1}: ${best.method} ${best.fname}, dw=${best.dw}, ema=${best.ep}, RMSE=${best.score.toFixed(5)} ===`)
  const bsi = Math.max(0, n - best.dw)
  const bc=C.slice(bsi), bo=O.slice(bsi), bh=H.slice(bsi), bl=L.slice(bsi), bv=V.slice(bsi)
  const bflow = formulas[best.fname](bc,bo,bh,bl,bv)
  
  let btmc
  if (best.method === 'A') {
    btmc = norm(ema(cum(bflow), best.ep))
  } else if (best.method === 'B-ema') {
    btmc = norm(cum(bflow))
  } else if (best.method === 'C') {
    btmc = norm(ema(cum(bflow), best.ep))
  } else if (best.method === 'D') {
    btmc = norm(cum(ema(bflow, best.ep)))
  }
  
  const bpad = new Array(bsi).fill(null)
  const bfull = [...bpad, ...btmc]
  
  let bm20, bm50
  if (best.method === 'B-ema' || best.method === 'C') {
    bm20 = emaN(bfull, 20); bm50 = emaN(bfull, 50)
  } else {
    bm20 = sma(bfull, 20); bm50 = sma(bfull, 50)
  }

  console.log('Date       |  TMC calc |  TMC ref  | Δ    |  TMA20 calc | TMA20 ref | Δ    |  TMA50 calc | TMA50 ref | Δ')
  for (const [date, ref] of Object.entries(REFS)) {
    const idx = dates.indexOf(date)
    if (idx < 0) continue
    const tc = bfull[idx], m2 = bm20[idx], m5 = bm50[idx]
    const fmt = v => v!==null ? v.toFixed(4) : 'null'
    const delta = (a,b) => a!==null ? (a-b).toFixed(4) : 'N/A'
    console.log(`${date}  |  ${fmt(tc)}   |  ${ref.tmc.toFixed(4)}  | ${delta(tc,ref.tmc)} |   ${fmt(m2)}    |  ${ref.tma20.toFixed(4)}  | ${delta(m2,ref.tma20)} |   ${fmt(m5)}    |  ${ref.tma50.toFixed(4)}  | ${delta(m5,ref.tma50)}`)
  }
}
