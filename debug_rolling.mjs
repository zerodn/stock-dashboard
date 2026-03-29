// Test ROLLING min-max normalization (stochastic of cumulative flow)
const REFS = {
  '2026-02-05': { tmc: 0.778,  tma20: 0.5826, tma50: 0.5324 },
  '2026-03-04': { tmc: 1.0000, tma20: 0.8126, tma50: 0.6667 },
  '2026-03-18': { tmc: 0.9955, tma20: 0.9807, tma50: 0.7613 },
  '2026-03-25': { tmc: 0.9761, tma20: 0.9585, tma50: 0.7926 },
}

const s = 800, to = Math.floor(Date.now()/1000), from = to - s*2*86400
const url = `https://histdatafeed.vps.com.vn/tradingview/history?symbol=PVD&resolution=D&from=${from}&to=${to}`

function cum(arr) { let s=0; return arr.map(v => { s+=v||0; return s }) }

// ROLLING min-max: at each point, normalize using min/max of last `w` values
function rollingNorm(arr, w) {
  return arr.map((val, i) => {
    if (val === null) return null
    const start = Math.max(0, i - w + 1)
    const window = arr.slice(start, i + 1).filter(x => x !== null && !isNaN(x))
    if (window.length === 0) return null
    const mn = Math.min(...window), mx = Math.max(...window)
    if (mx === mn) return 0.5
    return (val - mn) / (mx - mn)
  })
}

// Global min-max normalization
function norm(arr) {
  const v = arr.filter(x => x !== null && !isNaN(x))
  const mn = Math.min(...v), mx = Math.max(...v)
  if (mx === mn) return arr.map(() => 0.5)
  return arr.map(x => x === null ? null : (x - mn) / (mx - mn))
}

function movAvg(arr, p) {
  return arr.map((_, i) => {
    if (i < p - 1) return null
    const sl = arr.slice(i - p + 1, i + 1).filter(v => v !== null)
    return sl.length ? sl.reduce((a, b) => a + b, 0) / sl.length : null
  })
}

const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
const j = await res.json()
const n = j.t.length
const dates = j.t.map(ts => new Date(ts * 1000).toISOString().slice(0, 10))
const C = j.c, O = j.o, H = j.h, L = j.l, V = j.v
console.log(`Records: ${n}, From: ${dates[0]}, To: ${dates[n - 1]}`)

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
    if (fullTmc[idx] !== null) { err += (fullTmc[idx] - ref.tmc) ** 2; cnt++ }
    if (fullTma20[idx] !== null) { err += (fullTma20[idx] - ref.tma20) ** 2; cnt++ }
    if (fullTma50[idx] !== null) { err += (fullTma50[idx] - ref.tma50) ** 2; cnt++ }
  }
  return cnt > 0 ? Math.sqrt(err / cnt) : 999
}

// ==========================================
// Test 1: Rolling normalization of cumulative flow
// ==========================================
console.log('\n======= ROLLING NORMALIZATION OF CUMULATIVE FLOW =======')
const results = []
const dataWindows = [200, 250, 300, 350, 400, 500, n]
const normWindows = [20, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300]

for (const [fname, fn] of Object.entries(formulas)) {
  for (const dw of dataWindows) {
    const si = Math.max(0, n - dw)
    const c = C.slice(si), o = O.slice(si), h = H.slice(si), l = L.slice(si), v = V.slice(si)
    const flow = fn(c, o, h, l, v)
    const cumFlow = cum(flow)

    for (const nw of normWindows) {
      const tmc = rollingNorm(cumFlow, nw)
      const pad = new Array(si).fill(null)
      const full = [...pad, ...tmc]
      const m20 = movAvg(full, 20), m50 = movAvg(full, 50)
      results.push({ fname, dw, nw, score: score(full, m20, m50) })
    }
  }
}

results.sort((a, b) => a.score - b.score)
console.log('\n  RMSE   | Formula                | DataWin | NormWin')
console.log('---------|------------------------|---------|--------')
for (const r of results.slice(0, 30)) {
  console.log(`${r.score.toFixed(5)} | ${r.fname.padEnd(22)} | ${String(r.dw).padStart(6)}  | ${String(r.nw).padStart(5)}`)
}

// Detailed output for top 3
for (let rank = 0; rank < 3; rank++) {
  const best = results[rank]
  console.log(`\n=== #${rank + 1}: ${best.fname}, dataWin=${best.dw}, normWin=${best.nw}, RMSE=${best.score.toFixed(5)} ===`)
  const bsi = Math.max(0, n - best.dw)
  const bc = C.slice(bsi), bo = O.slice(bsi), bh = H.slice(bsi), bl = L.slice(bsi), bv = V.slice(bsi)
  const bflow = formulas[best.fname](bc, bo, bh, bl, bv)
  const btmc = rollingNorm(cum(bflow), best.nw)
  const bpad = new Array(bsi).fill(null)
  const bfull = [...bpad, ...btmc]
  const btma20 = movAvg(bfull, 20), btma50 = movAvg(bfull, 50)

  console.log('Date       |  TMC calc |  TMC ref  | Δ TMC  |  TMA20 calc | TMA20 ref | Δ TMA20 |  TMA50 calc | TMA50 ref | Δ TMA50')
  for (const [date, ref] of Object.entries(REFS)) {
    const idx = dates.indexOf(date)
    if (idx < 0) { console.log(`${date} | NOT FOUND`); continue }
    const tc = bfull[idx], m2 = btma20[idx], m5 = btma50[idx]
    const d1 = tc !== null ? (tc - ref.tmc).toFixed(4) : 'N/A'
    const d2 = m2 !== null ? (m2 - ref.tma20).toFixed(4) : 'N/A'
    const d3 = m5 !== null ? (m5 - ref.tma50).toFixed(4) : 'N/A'
    console.log(`${date}  |  ${tc?.toFixed(4) ?? 'null'}   |  ${ref.tmc.toFixed(4)}  | ${d1} |   ${m2?.toFixed(4) ?? 'null'}    |  ${ref.tma20.toFixed(4)}  | ${d2}  |   ${m5?.toFixed(4) ?? 'null'}    |  ${ref.tma50.toFixed(4)}  | ${d3}`)
  }
}

// ==========================================
// Test 2: Rolling normalization of RAW flow (not cumulative)
// ==========================================
console.log('\n\n======= ROLLING NORMALIZATION OF RAW FLOW (NO CUMULATIVE) =======')
const results2 = []

for (const [fname, fn] of Object.entries(formulas)) {
  for (const dw of dataWindows) {
    const si = Math.max(0, n - dw)
    const c = C.slice(si), o = O.slice(si), h = H.slice(si), l = L.slice(si), v = V.slice(si)
    const flow = fn(c, o, h, l, v)

    for (const nw of normWindows) {
      const tmc = rollingNorm(flow, nw)
      const pad = new Array(si).fill(null)
      const full = [...pad, ...tmc]
      const m20 = movAvg(full, 20), m50 = movAvg(full, 50)
      results2.push({ fname, dw, nw, score: score(full, m20, m50) })
    }
  }
}

results2.sort((a, b) => a.score - b.score)
console.log('\n  RMSE   | Formula                | DataWin | NormWin')
console.log('---------|------------------------|---------|--------')
for (const r of results2.slice(0, 15)) {
  console.log(`${r.score.toFixed(5)} | ${r.fname.padEnd(22)} | ${String(r.dw).padStart(6)}  | ${String(r.nw).padStart(5)}`)
}

// ==========================================
// Test 3: EMA smoothing of cumulative, then global norm
// ==========================================
console.log('\n\n======= EMA SMOOTH + GLOBAL NORM =======')
function ema(arr, period) {
  const k = 2 / (period + 1)
  const result = [arr[0]]
  for (let i = 1; i < arr.length; i++) {
    result.push(arr[i] * k + result[i - 1] * (1 - k))
  }
  return result
}

const results3 = []
const emaPeriods = [3, 5, 10, 15, 20, 30, 50]

for (const [fname, fn] of Object.entries(formulas)) {
  for (const dw of dataWindows) {
    const si = Math.max(0, n - dw)
    const c = C.slice(si), o = O.slice(si), h = H.slice(si), l = L.slice(si), v = V.slice(si)
    const flow = fn(c, o, h, l, v)
    const cumFlow = cum(flow)

    for (const ep of emaPeriods) {
      const smoothed = ema(cumFlow, ep)
      const tmc = norm(smoothed)
      const pad = new Array(si).fill(null)
      const full = [...pad, ...tmc]
      const m20 = movAvg(full, 20), m50 = movAvg(full, 50)
      results3.push({ fname, dw, ep, score: score(full, m20, m50) })
    }
  }
}

results3.sort((a, b) => a.score - b.score)
console.log('\n  RMSE   | Formula                | DataWin | EMA period')
console.log('---------|------------------------|---------|----------')
for (const r of results3.slice(0, 15)) {
  console.log(`${r.score.toFixed(5)} | ${r.fname.padEnd(22)} | ${String(r.dw).padStart(6)}  | ${String(r.ep).padStart(5)}`)
}
