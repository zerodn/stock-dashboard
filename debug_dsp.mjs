// Debug DSP formulas — find which gives volatile per-session behavior matching reference chart
// Reference: DSP ≈ 0.55 at Jan 12, drops to 0.16 at Jan 25, spikes to 0.85 at Mar 5,
//            drops to 0.3 at Mar 9, drifts to 0.17 by Mar 27. Y-axis min = 0.2164
const s = 800, to = Math.floor(Date.now()/1000), from = to - s*2*86400
const url = `https://histdatafeed.vps.com.vn/tradingview/history?symbol=PVD&resolution=D&from=${from}&to=${to}`
const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
const j = await res.json()
const n = j.t.length
const dates = j.t.map(ts => new Date(ts*1000).toISOString().slice(0,10))
const C = j.c, O = j.o, H = j.h, L = j.l, V = j.v
console.log(`Total records: ${n}`)

function norm(arr) {
  const v=arr.filter(x=>x!==null&&!isNaN(x))
  const mn=Math.min(...v),mx=Math.max(...v)
  if(mx===mn) return arr.map(()=>0.5)
  return arr.map(x=>x===null?null:(x-mn)/(mx-mn))
}
function rollingMM(arr, w) {
  return arr.map((v,i) => {
    const sl=arr.slice(Math.max(0,i-w+1),i+1)
    const mn=Math.min(...sl),mx=Math.max(...sl)
    return mx===mn ? 0.5 : (v-mn)/(mx-mn)
  })
}
function sma(arr,p) {
  return arr.map((_,i) => {
    if(i<p-1) return null
    return arr.slice(i-p+1,i+1).reduce((a,b)=>a+b,0)/p
  })
}
function cumul(arr){let s=0;return arr.map(v=>{s+=v||0;return s})}
function ema(arr,p){const k=2/(p+1),r=[arr[0]];for(let i=1;i<arr.length;i++)r.push(arr[i]*k+r[i-1]*(1-k));return r}

// Use 200-bar window (150 warmup + 50 display)
const si = Math.max(0, n - 200)
const c=C.slice(si), h=H.slice(si), l=L.slice(si), v=V.slice(si), o=O.slice(si)
const m = c.length

// Formula candidates
const formulas = {
  // Current (bad): cumulative Chaikin AD
  'CumChaikinAD':    () => {
    const clv = c.map((x,i)=>{ const r=h[i]-l[i]; return r===0?0:((x-l[i])-(h[i]-x))/r })
    return norm(cumul(clv.map((v2,i)=>v2*v[i])))
  },
  // Daily CLV = ((close-low)-(high-close))/(high-low), range -1..+1
  'CLV_globalNorm':  () => {
    const clv=c.map((x,i)=>{ const r=h[i]-l[i]; return r===0?0:((x-l[i])-(h[i]-x))/r })
    return norm(clv)
  },
  // Daily CLV → rolling min-max 50
  'CLV_roll50':      () => {
    const clv=c.map((x,i)=>{ const r=h[i]-l[i]; return r===0?0:((x-l[i])-(h[i]-x))/r })
    return rollingMM(clv, 50)
  },
  // (close - low) / (high - low) per session = half of CLV formula, 0..1
  'CSI_globalNorm':  () => {
    const csi=c.map((x,i)=>{ const r=h[i]-l[i]; return r===0?0.5:(x-l[i])/r })
    return norm(csi)
  },
  // CSI rolling min-max 50
  'CSI_roll50':      () => {
    const csi=c.map((x,i)=>{ const r=h[i]-l[i]; return r===0?0.5:(x-l[i])/r })
    return rollingMM(csi, 50)
  },
  // Daily CLV × volume (per session, NOT cum) → global norm
  'CLV_V_globalNorm':() => {
    const mf=c.map((x,i)=>{ const r=h[i]-l[i]; return r===0?0:((x-l[i])-(h[i]-x))/r*v[i] })
    return norm(mf)
  },
  // Daily CLV × volume → rolling min-max 50
  'CLV_V_roll50':    () => {
    const mf=c.map((x,i)=>{ const r=h[i]-l[i]; return r===0?0:((x-l[i])-(h[i]-x))/r*v[i] })
    return rollingMM(mf, 50)
  },
  // CLV EMA smoothed slightly, then norm
  'CLV_EMA5_norm':   () => {
    const clv=c.map((x,i)=>{ const r=h[i]-l[i]; return r===0?0:((x-l[i])-(h[i]-x))/r })
    return norm(ema(clv, 5))
  },
  // CSI EMA(5) → global norm
  'CSI_EMA5_norm':   () => {
    const csi=c.map((x,i)=>{ const r=h[i]-l[i]; return r===0?0.5:(x-l[i])/r })
    return norm(ema(csi, 5))
  },
  // Stochastic %K: (close - lowest_low_n) / (highest_high_n - lowest_low_n), n=20
  'Stoch20':         () => {
    return c.map((x,i)=>{
      const from2=Math.max(0,i-19),sl=l.slice(from2,i+1),sh=h.slice(from2,i+1)
      const mn=Math.min(...sl),mx=Math.max(...sh)
      return mx===mn?0.5:(x-mn)/(mx-mn)
    })
  },
  // Stochastic %K n=14
  'Stoch14':         () => {
    return c.map((x,i)=>{
      const from2=Math.max(0,i-13),sl=l.slice(from2,i+1),sh=h.slice(from2,i+1)
      const mn=Math.min(...sl),mx=Math.max(...sh)
      return mx===mn?0.5:(x-mn)/(mx-mn)
    })
  },
}

// Key reference dates to compare
const refDates = [
  '2026-01-12','2026-01-13','2026-01-19','2026-01-25','2026-01-28',
  '2026-02-12','2026-03-04','2026-03-05','2026-03-09','2026-03-18','2026-03-25','2026-03-27'
]

const pad = new Array(si).fill(null)
console.log('\n=== DSP values at key reference dates ===')
console.log('Reference visual: Jan25≈0.16, Mar5≈0.85, Mar9≈0.30, Mar27≈0.17')
console.log(`\n${'Formula'.padEnd(18)} | ${refDates.map(d=>d.slice(5)).join(' | ')}`)
console.log('-'.repeat(18+refDates.length*9))

for(const [fname, fn] of Object.entries(formulas)) {
  const dsp = fn()
  const full = [...pad, ...dsp]
  const vals = refDates.map(d=>{
    const idx=dates.indexOf(d)
    return idx>=0 && full[idx]!==null ? full[idx].toFixed(3) : ' --- '
  })
  console.log(`${fname.padEnd(18)} | ${vals.join(' | ')}`)
}

// Show standard deviation (volatility) of each formula in display window
console.log('\n=== Volatility (std dev) in display window ===')
console.log('Higher = more volatile (reference DSP is very volatile)')
for(const [fname, fn] of Object.entries(formulas)) {
  const dsp = fn()
  const disp = dsp.slice(dsp.length-50)
  const mean = disp.reduce((a,b)=>a+b,0)/disp.length
  const std = Math.sqrt(disp.reduce((a,b)=>a+(b-mean)**2,0)/disp.length)
  const mx = Math.max(...disp), mn = Math.min(...disp)
  console.log(`${fname.padEnd(18)} | std=${std.toFixed(4)}, range=[${mn.toFixed(4)}, ${mx.toFixed(4)}]`)
}
