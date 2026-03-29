export function MA(data, period) {
  return data.map((_, i, arr) => {
    if (i < period - 1) return null
    const slice = arr.slice(i - period + 1, i + 1)
    const valid = slice.filter(v => v !== null && v !== undefined)
    if (valid.length === 0) return null
    return valid.reduce((a, b) => a + b, 0) / valid.length
  })
}

export function moneyFlow(close, volume) {
  return close.map((c, i) => {
    if (i === 0) return 0
    return (c - close[i - 1]) * volume[i]
  })
}

export function cumulative(arr) {
  let sum = 0
  return arr.map(v => {
    sum += v || 0
    return sum
  })
}

export function normalize(arr) {
  const valid = arr.filter(v => v !== null && v !== undefined && !isNaN(v))
  if (valid.length === 0) return arr.map(() => null)
  const min = Math.min(...valid)
  const max = Math.max(...valid)
  if (max === min) return arr.map(v => (v === null || v === undefined) ? null : 0.5)
  return arr.map(v => (v === null || v === undefined) ? null : (v - min) / (max - min))
}

export function EMA(arr, period) {
  const k = 2 / (period + 1)
  const result = [arr[0]]
  for (let i = 1; i < arr.length; i++) {
    result.push(arr[i] * k + result[i - 1] * (1 - k))
  }
  return result
}

// O(n) rolling sum
export function rollingSum(arr, period) {
  const result = []
  let sum = 0
  for (let i = 0; i < arr.length; i++) {
    sum += arr[i] || 0
    if (i >= period) sum -= arr[i - period] || 0
    result.push(sum)
  }
  return result
}

// Chaikin Money Flow (20) → cumulative → normalize
// CMF is the standard indicator for money flow cycle analysis
// CLV = ((Close-Low) - (High-Close)) / (High-Low) — measures close position within bar
// CMF(20) = SUM(CLV × Volume, 20) / SUM(Volume, 20) — normalized buying/selling pressure
// Cumulative CMF → trending indicator with natural zigzag
export function calcTMC(close, high, low, volume) {
  const period = 20
  const cmf = close.map((_, i) => {
    if (i < period - 1) return 0
    let sumMFV = 0, sumVol = 0
    for (let j = i - period + 1; j <= i; j++) {
      const range = high[j] - low[j]
      const clv = range === 0 ? 0 : ((close[j] - low[j]) - (high[j] - close[j])) / range
      sumMFV += clv * volume[j]
      sumVol += volume[j]
    }
    return sumVol === 0 ? 0 : sumMFV / sumVol
  })
  return normalize(cumulative(cmf))
}

// Stochastic %K(14): volatile per-session formula matching reference chart shape
// DSP = (close - lowestLow_14) / (highestHigh_14 - lowestLow_14)
export function calcDSP(close, high, low, volume) {
  const period = 14
  return close.map((c, i) => {
    const start = Math.max(0, i - period + 1)
    const highs = high.slice(start, i + 1)
    const lows = low.slice(start, i + 1)
    const highestHigh = Math.max(...highs)
    const lowestLow = Math.min(...lows)
    if (highestHigh === lowestLow) return 0.5
    return (c - lowestLow) / (highestHigh - lowestLow)
  })
}
