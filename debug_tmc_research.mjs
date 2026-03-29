/**
 * TMC Research: Test 6 standard money flow indicators used by professional analysts
 * 
 * Goal: Find the formula that:
 * 1. Trends upward in a bull market (cumulative behavior)
 * 2. Has zigzag (responds to daily price/volume changes)
 * 3. TMC stays above TMA20 during healthy uptrends
 * 4. TMC drops below TMA20 only during genuine reversals
 */

const symbol = 'PVD'
const url = `https://histdatafeed.vps.com.vn/tradingview/history?symbol=${symbol}&resolution=D&from=${Math.floor(Date.now()/1000) - 86400*400}&to=${Math.floor(Date.now()/1000)}`

const res = await fetch(url)
const json = await res.json()

const N = json.t.length
const dates = json.t.map(t => { const d = new Date(t*1000); return d.toLocaleDateString('vi-VN') })
const C = json.c  // close
const H = json.h  // high
const L = json.l  // low
const V = json.v  // volume
const O = json.o  // open

console.log(`\n=== PVD: ${N} sessions, ${dates[0]} → ${dates[N-1]} ===\n`)

// ─── Helper Functions ───
function MA(data, period) {
  return data.map((_, i) => {
    if (i < period - 1) return null
    const slice = data.slice(i - period + 1, i + 1)
    return slice.reduce((a, b) => a + b, 0) / slice.length
  })
}

function EMA(arr, period) {
  const k = 2 / (period + 1)
  const result = [arr[0]]
  for (let i = 1; i < arr.length; i++) {
    result.push(arr[i] * k + result[i - 1] * (1 - k))
  }
  return result
}

function cumulative(arr) {
  let sum = 0
  return arr.map(v => { sum += v || 0; return sum })
}

function normalize(arr) {
  const valid = arr.filter(v => v !== null && !isNaN(v))
  const min = Math.min(...valid), max = Math.max(...valid)
  if (max === min) return arr.map(() => 0.5)
  return arr.map(v => v === null ? null : (v - min) / (max - min))
}

// ─── 6 Standard Money Flow Indicators ───

// 1. OBV (On Balance Volume) - most classic
function calcOBV() {
  const obv = [0]
  for (let i = 1; i < N; i++) {
    if (C[i] > C[i-1]) obv.push(obv[i-1] + V[i])
    else if (C[i] < C[i-1]) obv.push(obv[i-1] - V[i])
    else obv.push(obv[i-1])
  }
  return obv
}

// 2. A/D Line (Accumulation/Distribution) - Chaikin
function calcAD() {
  const ad = [0]
  for (let i = 0; i < N; i++) {
    const range = H[i] - L[i]
    const clv = range === 0 ? 0 : ((C[i] - L[i]) - (H[i] - C[i])) / range
    const mfv = clv * V[i]
    if (i === 0) ad[0] = mfv
    else ad.push(ad[i-1] + mfv)
  }
  return ad
}

// 3. CMF (Chaikin Money Flow, period=20) - oscillator version
function calcCMF(period = 20) {
  return C.map((_, i) => {
    if (i < period - 1) return 0
    let sumMFV = 0, sumVol = 0
    for (let j = i - period + 1; j <= i; j++) {
      const range = H[j] - L[j]
      const clv = range === 0 ? 0 : ((C[j] - L[j]) - (H[j] - C[j])) / range
      sumMFV += clv * V[j]
      sumVol += V[j]
    }
    return sumVol === 0 ? 0 : sumMFV / sumVol
  })
}

// 4. MFI (Money Flow Index, period=14) - RSI with volume
function calcMFI(period = 14) {
  const tp = C.map((c, i) => (H[i] + L[i] + c) / 3) // typical price
  const rawMF = tp.map((t, i) => t * V[i]) // raw money flow
  
  return tp.map((_, i) => {
    if (i < period) return 50
    let posMF = 0, negMF = 0
    for (let j = i - period + 1; j <= i; j++) {
      if (tp[j] > tp[j-1]) posMF += rawMF[j]
      else if (tp[j] < tp[j-1]) negMF += rawMF[j]
    }
    if (negMF === 0) return 100
    const ratio = posMF / negMF
    return 100 - 100 / (1 + ratio)
  })
}

// 5. Chaikin Oscillator = EMA(3) of AD - EMA(10) of AD
function calcChaikinOsc() {
  const ad = calcAD()
  const ema3 = EMA(ad, 3)
  const ema10 = EMA(ad, 10)
  return ema3.map((v, i) => v - ema10[i])
}

// 6. Original MoneyFlow (price change × volume)
function calcMoneyFlow() {
  return C.map((c, i) => i === 0 ? 0 : (c - C[i-1]) * V[i])
}

// ─── Test Matrix ───
// For each indicator, test different processing pipelines:
// A) Raw → EMA(period) → normalize
// B) Cumulative → EMA(period) → normalize
// C) Raw → cumulative → normalize (no EMA)

const WARMUP = 150
const displayStart = N - (N - WARMUP)  // show last (N-WARMUP) sessions
const win = N - WARMUP < 50 ? N : N - WARMUP
const ds = N - win  // display start index

console.log(`Display window: ${win} sessions (from index ${ds} to ${N-1})`)
console.log(`Display dates: ${dates[ds]} → ${dates[N-1]}\n`)

// Get display slice helper
function displaySlice(arr) { return arr.slice(ds) }

// Evaluate an indicator: zigzag level, TMC vs TMA20 relationship
function evaluate(name, fullArr) {
  const arr = displaySlice(fullArr)
  const tmc = normalize(arr)
  const tma20Full = MA(normalize(fullArr), 20)
  const tma20 = displaySlice(tma20Full)
  
  // Zigzag: std of day-over-day changes
  const diffs = []
  for (let i = 1; i < tmc.length; i++) {
    if (tmc[i] !== null && tmc[i-1] !== null) diffs.push(tmc[i] - tmc[i-1])
  }
  const meanDiff = diffs.reduce((a, b) => a + b, 0) / diffs.length
  const zigzag = Math.sqrt(diffs.reduce((a, d) => a + (d - meanDiff)**2, 0) / diffs.length)
  
  // TMC above TMA20 %
  let aboveCount = 0, totalCount = 0
  for (let i = 0; i < tmc.length; i++) {
    if (tmc[i] !== null && tma20[i] !== null) {
      totalCount++
      if (tmc[i] >= tma20[i]) aboveCount++
    }
  }
  const abovePct = totalCount > 0 ? (aboveCount / totalCount * 100) : 0
  
  // TMC above TMA20 in last 15 sessions?
  let lastAbove = 0, lastTotal = 0
  for (let i = Math.max(0, tmc.length - 15); i < tmc.length; i++) {
    if (tmc[i] !== null && tma20[i] !== null) {
      lastTotal++
      if (tmc[i] >= tma20[i]) lastAbove++
    }
  }
  const lastAbovePct = lastTotal > 0 ? (lastAbove / lastTotal * 100) : 0
  
  // Range of TMC values
  const validTmc = tmc.filter(v => v !== null && !isNaN(v))
  const tmcMin = Math.min(...validTmc).toFixed(3)
  const tmcMax = Math.max(...validTmc).toFixed(3)
  
  // Show last 5 values
  const last5 = tmc.slice(-5).map(v => v?.toFixed(3) || 'null').join(', ')
  const last5tma = tma20.slice(-5).map(v => v?.toFixed(3) || 'null').join(', ')
  
  return { name, zigzag: zigzag.toFixed(4), abovePct: abovePct.toFixed(0), 
           lastAbovePct: lastAbovePct.toFixed(0), tmcMin, tmcMax, last5, last5tma }
}

// ─── Run All Tests ───
const results = []

// 1. OBV variants
const obv = calcOBV()
results.push(evaluate('OBV+EMA(10)+norm', EMA(obv, 10)))
results.push(evaluate('OBV+EMA(15)+norm', EMA(obv, 15)))
results.push(evaluate('OBV+EMA(20)+norm', EMA(obv, 20)))
results.push(evaluate('OBV+EMA(30)+norm', EMA(obv, 30)))

// 2. A/D Line variants
const ad = calcAD()
results.push(evaluate('AD+EMA(10)+norm', EMA(ad, 10)))
results.push(evaluate('AD+EMA(15)+norm', EMA(ad, 15)))
results.push(evaluate('AD+EMA(20)+norm', EMA(ad, 20)))
results.push(evaluate('AD+EMA(30)+norm', EMA(ad, 30)))

// 3. CMF cumulative
const cmf = calcCMF(20)
results.push(evaluate('CMF20+cum+norm', cumulative(cmf)))
results.push(evaluate('CMF20+cum+EMA10+norm', EMA(cumulative(cmf), 10)))
results.push(evaluate('CMF20+cum+EMA20+norm', EMA(cumulative(cmf), 20)))

// 4. MFI variants 
const mfi = calcMFI(14)
results.push(evaluate('MFI14+cum+norm', cumulative(mfi.map(v => v - 50)))) // center at 0
results.push(evaluate('MFI14+cum+EMA10+norm', EMA(cumulative(mfi.map(v => v - 50)), 10)))
results.push(evaluate('MFI14+cum+EMA20+norm', EMA(cumulative(mfi.map(v => v - 50)), 20)))
results.push(evaluate('MFI14/100 direct', mfi.map(v => v/100))) // direct oscillator

// 5. Chaikin Oscillator cumulative
const chaikinOsc = calcChaikinOsc()
results.push(evaluate('ChaikinOsc+cum+norm', cumulative(chaikinOsc)))
results.push(evaluate('ChaikinOsc+cum+EMA10', EMA(cumulative(chaikinOsc), 10)))

// 6. Original MoneyFlow
const mf = calcMoneyFlow()
results.push(evaluate('MF+cum+EMA(10)+norm', EMA(cumulative(mf), 10)))
results.push(evaluate('MF+cum+EMA(15)+norm', EMA(cumulative(mf), 15)))
results.push(evaluate('MF+cum+EMA(20)+norm', EMA(cumulative(mf), 20)))
results.push(evaluate('MF+cum+EMA(30)+norm', EMA(cumulative(mf), 30)))

// 7. Positive-only MF (current formula)
const mfPos = calcMoneyFlow().map(f => Math.max(0, f))
results.push(evaluate('MF+(pos)+cum+EMA10', EMA(cumulative(mfPos), 10)))

// ─── Print Results Table ───
console.log('┌─────────────────────────────────┬─────────┬──────────┬───────────┬──────────────────────────────┬──────────────────────────────┐')
console.log('│ Formula                         │ Zigzag  │ >TMA20 % │ Last15 %  │ TMC Last 5 values            │ TMA20 Last 5 values          │')
console.log('├─────────────────────────────────┼─────────┼──────────┼───────────┼──────────────────────────────┼──────────────────────────────┤')

// Sort by a score: we want HIGH zigzag + HIGH abovePct + HIGH lastAbovePct
results.sort((a, b) => {
  const scoreA = parseFloat(a.zigzag) * 100 + parseFloat(a.abovePct) * 0.3 + parseFloat(a.lastAbovePct) * 0.5
  const scoreB = parseFloat(b.zigzag) * 100 + parseFloat(b.abovePct) * 0.3 + parseFloat(b.lastAbovePct) * 0.5
  return scoreB - scoreA
})

for (const r of results) {
  const name = r.name.padEnd(31)
  const zig = r.zigzag.padStart(7)
  const above = (r.abovePct + '%').padStart(8)
  const lastAbove = (r.lastAbovePct + '%').padStart(9)
  const last5 = r.last5.padEnd(28)
  const last5tma = r.last5tma.padEnd(28)
  console.log(`│ ${name} │ ${zig} │ ${above} │ ${lastAbove} │ ${last5} │ ${last5tma} │`)
}
console.log('└─────────────────────────────────┴─────────┴──────────┴───────────┴──────────────────────────────┴──────────────────────────────┘')

console.log('\n--- Scoring: Zigzag × 100 + AbovePct × 0.3 + Last15AbovePct × 0.5 (higher = better) ---')
console.log('--- Target: Zigzag > 0.01 (visible) + AbovePct > 70% + Last15 > 50% ---\n')

// ─── Detailed view of top 3 candidates ───
console.log('\n=== TOP 3 CANDIDATES - Detailed daily values (last 20 sessions) ===\n')

const top3Names = results.slice(0, 3).map(r => r.name)

// Rebuild the top 3 with full daily view
const allFormulas = {
  'OBV+EMA(10)+norm': () => EMA(calcOBV(), 10),
  'OBV+EMA(15)+norm': () => EMA(calcOBV(), 15),
  'OBV+EMA(20)+norm': () => EMA(calcOBV(), 20),
  'OBV+EMA(30)+norm': () => EMA(calcOBV(), 30),
  'AD+EMA(10)+norm': () => EMA(calcAD(), 10),
  'AD+EMA(15)+norm': () => EMA(calcAD(), 15),
  'AD+EMA(20)+norm': () => EMA(calcAD(), 20),
  'AD+EMA(30)+norm': () => EMA(calcAD(), 30),
  'CMF20+cum+norm': () => cumulative(calcCMF(20)),
  'CMF20+cum+EMA10+norm': () => EMA(cumulative(calcCMF(20)), 10),
  'CMF20+cum+EMA20+norm': () => EMA(cumulative(calcCMF(20)), 20),
  'MFI14+cum+norm': () => cumulative(calcMFI(14).map(v => v - 50)),
  'MFI14+cum+EMA10+norm': () => EMA(cumulative(calcMFI(14).map(v => v - 50)), 10),
  'MFI14+cum+EMA20+norm': () => EMA(cumulative(calcMFI(14).map(v => v - 50)), 20),
  'MFI14/100 direct': () => calcMFI(14).map(v => v/100),
  'ChaikinOsc+cum+norm': () => cumulative(calcChaikinOsc()),
  'ChaikinOsc+cum+EMA10': () => EMA(cumulative(calcChaikinOsc()), 10),
  'MF+cum+EMA(10)+norm': () => EMA(cumulative(calcMoneyFlow()), 10),
  'MF+cum+EMA(15)+norm': () => EMA(cumulative(calcMoneyFlow()), 15),
  'MF+cum+EMA(20)+norm': () => EMA(cumulative(calcMoneyFlow()), 20),
  'MF+cum+EMA(30)+norm': () => EMA(cumulative(calcMoneyFlow()), 30),
  'MF+(pos)+cum+EMA10': () => EMA(cumulative(calcMoneyFlow().map(f => Math.max(0, f))), 10),
}

for (const fname of top3Names) {
  if (!allFormulas[fname]) continue
  const raw = allFormulas[fname]()
  const sliced = displaySlice(raw)
  const tmc = normalize(sliced)
  const tma20 = MA(tmc, 20)
  
  console.log(`--- ${fname} ---`)
  console.log('Date         | TMC    | TMA20  | TMC>TMA20')
  for (let i = Math.max(0, tmc.length - 25); i < tmc.length; i++) {
    const d = dates[ds + i]?.padEnd(12) || '?'
    const t = tmc[i] !== null ? tmc[i].toFixed(4) : '  null'
    const m = tma20[i] !== null ? tma20[i].toFixed(4) : '  null'
    const above = (tmc[i] !== null && tma20[i] !== null) ? (tmc[i] >= tma20[i] ? '  ✓' : '  ✗') : '  -'
    console.log(`${d} | ${t} | ${m} | ${above}`)
  }
  console.log()
}

// ─── Expert Analysis Summary ───
console.log('=== EXPERT ANALYSIS ===')
console.log(`
TIÊU CHÍ ĐÁNH GIÁ CHO "DỰ BÁO CHU KỲ DÒNG TIỀN":

1. ZIGZAG (Biến động phiên): 
   - Mỗi ngày TMC phải thay đổi rõ rệt để trader nhận biết dòng tiền vào/ra
   - Std of daily change > 0.01 = visible zigzag

2. XU HƯỚNG (Trending):
   - TMC phải trending UP trong uptrend (PVD tăng từ Jan→Mar)
   - TMC > TMA20 > TMA50 = healthy uptrend
   
3. TÍN HIỆU (Signal):
   - TMC cắt xuống TMA20 = cảnh báo dòng tiền yếu
   - TMC < TMA20 < TMA50 = dòng tiền ra mạnh (bearish)

4. LOGIC TÀI CHÍNH:
   - Dựa trên volume + price action (không chỉ price)
   - Phải phản ánh áp lực mua/bán thực sự
`)
