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
const dates = j.t.map(ts => new Date(ts*1000).toISOString().slice(0, 10))
const C = j.c, V = j.v
console.log(`Records: ${n}, From: ${dates[0]}, To: ${dates[n-1]}`)

function ema(arr, p) {
  const k = 2 / (p + 1)
  const r = [arr[0]]
  for (let i = 1; i < arr.length; i++) r.push(arr[i] * k + r[i-1] * (1 - k))
  return r
}
function rollingMM(arr, w) {
  return arr.map((v, i) => {
    const sl = arr.slice(Math.max(0, i - w + 1), i + 1)
    const mn = Math.min(...sl), mx = Math.max(...sl)
    return mx === mn ? 0.5 : (v - mn) / (mx - mn)
  })
}
function sma(arr, p) {
  return arr.map((_, i) => {
    if (i < p - 1) return null
    return arr.slice(i - p + 1, i + 1).reduce((a, b) => a + b, 0) / p
  })
}

// The new formula: moneyFlow → EMA(10) → rollingMinMax(50)
// Test different warmup window sizes to see which gives best match
const results = []

for (const warmup of [50, 80, 100, 120, 150, 170, 200, 250, 300, 400, n]) {
  const si = Math.max(0, n - warmup)
  const c = C.slice(si), v = V.slice(si)
  const flow = c.map((x, i) => i === 0 ? 0 : (x - c[i-1]) * v[i])
  const smooth = ema(flow, 10)
  const tmc = rollingMM(smooth, 50)
  const tma20 = sma(tmc, 20)
  const tma50 = sma(tmc, 50)
  const pad = new Array(si).fill(null)
  const fTmc = [...pad, ...tmc]
  const fTma20 = [...pad, ...tma20]
  const fTma50 = [...pad, ...tma50]

  let err = 0, cnt = 0
  for (const [date, ref] of Object.entries(REFS)) {
    const idx = dates.indexOf(date)
    if (idx < 0) continue
    if (fTmc[idx] !== null) { err += (fTmc[idx] - ref.tmc) ** 2; cnt++ }
    if (fTma20[idx] !== null) { err += (fTma20[idx] - ref.tma20) ** 2; cnt++ }
    if (fTma50[idx] !== null) { err += (fTma50[idx] - ref.tma50) ** 2; cnt++ }
  }
  results.push({ warmup, fTmc, fTma20, fTma50, rmse: cnt > 0 ? Math.sqrt(err/cnt) : 999 })
}

results.sort((a, b) => a.rmse - b.rmse)

console.log('\n  RMSE   | Warmup window')
console.log('---------|------------------')
for (const r of results) {
  console.log(`${r.rmse.toFixed(5)} | ${String(r.warmup).padStart(5)} bars`)
}

// Detailed view for best
const best = results[0]
console.log(`\n=== BEST window=${best.warmup}, RMSE=${best.rmse.toFixed(5)} ===`)
console.log('Date       |  TMC calc |  TMC ref  |   Δ TMC  |  TMA20 calc | TMA20 ref |  Δ TMA20 |  TMA50 calc | TMA50 ref |  Δ TMA50')
for (const [date, ref] of Object.entries(REFS)) {
  const idx = dates.indexOf(date)
  if (idx < 0) continue
  const tc = best.fTmc[idx], m2 = best.fTma20[idx], m5 = best.fTma50[idx]
  const fmt = v => v != null ? v.toFixed(4) : 'null'
  const dlt = (a, b) => a != null ? ((a-b >= 0 ? '+' : '') + (a-b).toFixed(4)) : 'N/A'
  console.log(`${date}  |   ${fmt(tc)}  |   ${ref.tmc.toFixed(4)}  | ${dlt(tc, ref.tmc).padStart(8)} |    ${fmt(m2)}   |   ${ref.tma20.toFixed(4)}  | ${dlt(m2, ref.tma20).padStart(8)} |    ${fmt(m5)}   |   ${ref.tma50.toFixed(4)}  | ${dlt(m5, ref.tma50).padStart(8)}`)
}

// Previous best for comparison
console.log('\n=== PREVIOUS BEST (F1 + EMA(27) cumulative + global norm, win=170) ===')
function globalNorm(arr) {
  const v = arr.filter(x => x !== null && !isNaN(x))
  const mn = Math.min(...v), mx = Math.max(...v)
  if (mx === mn) return arr.map(() => 0.5)
  return arr.map(x => x === null ? null : (x - mn) / (mx - mn))
}
function cumul(arr) { let s=0; return arr.map(v => { s+=v||0; return s }) }

const si2 = Math.max(0, n - 170)
const c2 = C.slice(si2), v2 = V.slice(si2)
const flow2 = c2.map((x, i) => i === 0 ? 0 : (x - c2[i-1]) * v2[i])
const tmc2 = globalNorm(ema(cumul(flow2), 27))
const pad2 = new Array(si2).fill(null)
const fTmc2 = [...pad2, ...tmc2]
const fTma20_2 = sma(fTmc2, 20), fTma50_2 = sma(fTmc2, 50)

let e2=0, c2cnt=0
for (const [date, ref] of Object.entries(REFS)) {
  const idx = dates.indexOf(date)
  if (idx < 0) continue
  if (fTmc2[idx] !== null) { e2 += (fTmc2[idx] - ref.tmc)**2; c2cnt++ }
  if (fTma20_2[idx] !== null) { e2 += (fTma20_2[idx] - ref.tma20)**2; c2cnt++ }
  if (fTma50_2[idx] !== null) { e2 += (fTma50_2[idx] - ref.tma50)**2; c2cnt++ }
}
console.log(`RMSE: ${Math.sqrt(e2/c2cnt).toFixed(5)}`)
for (const [date, ref] of Object.entries(REFS)) {
  const idx = dates.indexOf(date)
  if (idx < 0) continue
  const tc = fTmc2[idx], m2 = fTma20_2[idx], m5 = fTma50_2[idx]
  const fmt = v => v != null ? v.toFixed(4) : 'null'
  const dlt = (a, b) => a != null ? ((a-b >= 0 ? '+' : '') + (a-b).toFixed(4)) : 'N/A'
  console.log(`${date}  |   ${fmt(tc)}  |   ${ref.tmc.toFixed(4)}  | ${dlt(tc, ref.tmc).padStart(8)} |    ${fmt(m2)}   |   ${ref.tma20.toFixed(4)}  | ${dlt(m2, ref.tma20).padStart(8)} |    ${fmt(m5)}   |   ${ref.tma50.toFixed(4)}  | ${dlt(m5, ref.tma50).padStart(8)}`)
}
