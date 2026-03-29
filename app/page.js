"use client"

import { useEffect, useState, useCallback } from "react"
import { fetchStock } from "../lib/api"
import { MA, moneyFlow, cumulative, normalize, EMA, rollingSum, calcTMC, calcDSP } from "../lib/indicators"

import {
  LineChart,
  Line,
  ComposedChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  Cell,
  Legend,
  ReferenceLine
} from "recharts"

const TABS = [
  "TỔNG QUAN",
  "BLACKBOX",
  "TÀI CHÍNH",
  "CÂN ĐỐI KẾ TOÁN",
  "KẾT QUẢ KINH DOANH",
  "LƯU CHUYỂN TIỀN TỆ",
  "CHỈ SỐ TÀI CHÍNH",
  "CHỈ TIÊU KẾ HOẠCH"
]

const SESSION_OPTIONS = [50, 100, 150, 200]

function round4(v) {
  if (v === null || v === undefined) return null
  return Math.round(v * 10000) / 10000
}

// Convert YYYY-MM-DD → DD-MM-YYYY for X-axis display
function fmtDate(dateStr) {
  if (!dateStr) return ''
  const parts = dateStr.split('-')
  if (parts.length !== 3) return dateStr
  return `${parts[2]}-${parts[1]}-${parts[0]}`
}

export default function Page() {
  const [symbol, setSymbol] = useState("PVD")
  const [inputSymbol, setInputSymbol] = useState("PVD")
  const [sessions, setSessions] = useState(50)
  const [activeTab, setActiveTab] = useState("BLACKBOX")
  const [speedPeriod, setSpeedPeriod] = useState(1)
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [lastUpdate, setLastUpdate] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    // Fetch extra records as warmup for EMA(30) + MA50 + stable normalization
    // F1 formula + EMA(30) + global norm, dataWin=200 gives best visual match (TMA50min ≈ 0.44)
    const WARMUP = 250
    const fetchSize = sessions + WARMUP
    const raw = await fetchStock(symbol, fetchSize)

    if (raw.length === 0) {
      setData([])
      setLoading(false)
      return
    }

    const close = raw.map(d => d.close)
    const high = raw.map(d => d.high)
    const low = raw.map(d => d.low)
    const volume = raw.map(d => d.volume)

    // Normalize over only the WARMUP+sessions window (not full long history)
    // so values are consistent regardless of how much history is cached upstream
    const normWindow = Math.min(raw.length, fetchSize)
    const wClose = close.slice(-normWindow)
    const wVol = volume.slice(-normWindow)
    const wHigh = high.slice(-normWindow)
    const wLow = low.slice(-normWindow)

    const tmcFull = calcTMC(wClose, wHigh, wLow, wVol)
    const dspFull = calcDSP(wClose, wHigh, wLow, wVol)
    // Pad front with nulls to align with raw.length
    const pad = raw.length - normWindow
    const tmc = [...Array(pad).fill(null), ...tmcFull]
    const dsp = [...Array(pad).fill(null), ...dspFull]

    const tma20 = MA(tmc, 20)
    const tma50 = MA(tmc, 50)

    const dspMA5 = MA(dsp, 5)
    const dspMA20 = MA(dsp, 20)

    const flow = moneyFlow(close, volume)
    const cumFlow = cumulative(flow)
    const normCumFlow = normalize(cumFlow)
    const normClose = normalize(close)

    const maxAbsFlow = Math.max(...flow.map(v => Math.abs(v)), 1)

    // === DM/DS: Money Inflow & Stock Outflow by Cycle ===
    const DM_PERIODS = [3, 5, 10, 20, 50, 200]
    const bf = wClose.map((c, i) => i === 0 ? 0 : Math.max(0, (c - wClose[i - 1]) * wVol[i]))
    const sf = wClose.map((c, i) => i === 0 ? 0 : Math.max(0, (wClose[i - 1] - c) * wVol[i]))
    const dmRaw = {}, dsRaw = {}
    for (const p of DM_PERIODS) { dmRaw[p] = rollingSum(bf, p); dsRaw[p] = rollingSum(sf, p) }
    const allDmV = DM_PERIODS.flatMap(p => dmRaw[p])
    const dmGMin = Math.min(...allDmV), dmGMax = Math.max(...allDmV)
    const dmN = {}, dsN = {}
    for (const p of DM_PERIODS) dmN[p] = dmRaw[p].map(v => dmGMax > dmGMin ? (v - dmGMin) / (dmGMax - dmGMin) : 0.5)
    const allDsV = DM_PERIODS.flatMap(p => dsRaw[p])
    const dsGMin = Math.min(...allDsV), dsGMax = Math.max(...allDsV)
    for (const p of DM_PERIODS) dsN[p] = dsRaw[p].map(v => dsGMax > dsGMin ? (v - dsGMin) / (dsGMax - dsGMin) : 0.5)

    // Speed chart: raw moneyFlow rolling sum (pos=buy, neg=sell) + velocity
    const rawMF = wClose.map((c, i) => i === 0 ? 0 : (c - wClose[i - 1]) * wVol[i])
    const SPEED_PERIODS = [1, 3, 5, 10, 20, 50, 200]
    const spd = {}
    for (const p of SPEED_PERIODS) {
      const rs = p === 1 ? rawMF : rollingSum(rawMF, p)
      const mx = Math.max(...rs.map(v => Math.abs(v)), 1)
      const nb = rs.map(v => v / mx)
      const vel = nb.map((v, i) => i === 0 ? 0 : v - nb[i - 1])
      spd[p] = { bar: nb, line: EMA(nb, Math.min(10, Math.max(3, p))) }
    }

    const merged = raw.map((d, i) => {
      const idx = i - pad
      const obj = {
        date: d.date,
        tmc: round4(tmc[i]),
        tma20: round4(tma20[i]),
        tma50: round4(tma50[i]),
        dsp: round4(dsp[i]),
        dspMA5: round4(dspMA5[i]),
        dspMA20: round4(dspMA20[i]),
        flow: round4(flow[i] / maxAbsFlow * 0.3),
        normCumFlow: round4(normCumFlow[i]),
        normClose: round4(normClose[i]),
      }
      if (idx >= 0) {
        for (const p of DM_PERIODS) {
          obj[`dm${p}`] = round4(dmN[p][idx])
          obj[`ds${p}`] = round4(dsN[p][idx])
        }
        for (const p of SPEED_PERIODS) {
          obj[`sb${p}`] = round4(spd[p].bar[idx])
          obj[`sl${p}`] = round4(spd[p].line[idx])
        }
      }
      return obj
    })

    setData(merged.slice(-sessions))

    const now = new Date()
    setLastUpdate(
      `${now.getHours()} giờ ${now.getMinutes()} phút ngày ${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()}`
    )
    setLoading(false)
  }, [symbol, sessions])

  useEffect(() => {
    load()
  }, [load])

  function handleSearch(e) {
    e.preventDefault()
    if (inputSymbol.trim()) {
      setSymbol(inputSymbol.trim().toUpperCase())
    }
  }

  return (
    <div style={{ fontFamily: "Arial, sans-serif", padding: 16, maxWidth: 1500, margin: "0 auto" }}>
      {/* Header */}
      <h2 style={{ color: "#c60", borderBottom: "2px solid #c60", paddingBottom: 8, marginBottom: 12, textTransform: "uppercase", fontSize: 18 }}>
        Chi tiết cổ phiếu
      </h2>

      {/* Stock Info Row */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 12, flexWrap: "wrap" }}>
        <form onSubmit={handleSearch} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <label style={{ fontWeight: "bold", fontSize: 13 }}>PHÂN TÍCH CỔ PHIẾU:</label>
          <input
            value={inputSymbol}
            onChange={e => setInputSymbol(e.target.value.toUpperCase())}
            style={{
              border: "1px solid #999", padding: "4px 8px", width: 70,
              fontWeight: "bold", textAlign: "center", fontSize: 13
            }}
          />
          <button
            type="submit"
            style={{
              padding: "5px 14px", background: "#c60", color: "white",
              border: "none", cursor: "pointer", fontWeight: "bold", fontSize: 12
            }}
          >
            Tìm
          </button>
        </form>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 2, marginBottom: 12, flexWrap: "wrap", justifyContent: "flex-end" }}>
        {TABS.map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: "6px 10px",
              background: activeTab === tab ? "#c60" : "#e8a040",
              color: "white",
              border: "none",
              cursor: "pointer",
              fontWeight: "bold",
              fontSize: 11,
              whiteSpace: "nowrap"
            }}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Session Selector + Update Time */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid #999", padding: "4px 10px" }}>
          <label style={{ fontWeight: "bold", fontSize: 13 }}>CHỌN SỐ PHIÊN:</label>
          <select
            value={sessions}
            onChange={e => setSessions(Number(e.target.value))}
            style={{ padding: "2px 6px", fontSize: 13 }}
          >
            {SESSION_OPTIONS.map(n => (
              <option key={n} value={n}>{n} Phiên</option>
            ))}
          </select>
          <span style={{ fontSize: 13 }}>gần nhất</span>
        </div>
        {lastUpdate && (
          <span style={{ color: "#c60", fontWeight: "bold", fontSize: 13 }}>
            Cập nhật lúc: {lastUpdate}
          </span>
        )}
      </div>

      {loading && (
        <p style={{ textAlign: "center", padding: 40, color: "#666" }}>Đang tải dữ liệu...</p>
      )}

      {!loading && data.length > 0 && (
        <>
          {/* Two charts side by side */}
          <div style={{ display: "flex", gap: 16, marginBottom: 16, flexWrap: "wrap" }}>
            {/* Chart 1: Money Flow Cycle */}
            <div style={{ flex: 1, minWidth: 450, border: "1px solid #c60", padding: 12 }}>
              <h4 style={{ color: "#c60", textAlign: "center", margin: "0 0 8px", fontSize: 14 }}>
                Dữ liệu dự báo chu kỳ dòng tiền
              </h4>
              <ResponsiveContainer width="100%" height={320}>
                <LineChart data={data}>
                  <CartesianGrid stroke="#e8e8e8" strokeDasharray="" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={fmtDate}
                    tick={{ fontSize: 8, angle: -60, textAnchor: "end" }}
                    height={75}
                    interval={1}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tickFormatter={v => v.toFixed(4)}
                    tick={{ fontSize: 10 }}
                    width={60}
                  />
                  <Tooltip labelFormatter={fmtDate} formatter={(v) => v?.toFixed(4)} />
                  <Legend
                    wrapperStyle={{ fontSize: 12 }}
                    formatter={(value) => <span style={{ color: "#333" }}>{value}</span>}
                  />
                  <Line type="monotone" dataKey="tmc" name="TMC" stroke="#333" dot={{ r: 2, fill: "#333", strokeWidth: 0 }} activeDot={{ r: 4 }} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="tma20" name="TMA20" stroke="#e88020" dot={false} strokeWidth={1.5} strokeDasharray="6 3" />
                  <Line type="monotone" dataKey="tma50" name="TMA50" stroke="#2a8c2a" dot={false} strokeWidth={1.5} strokeDasharray="6 3" />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Chart 2: Supply-Demand Cycle */}
            <div style={{ flex: 1, minWidth: 450, border: "1px solid #c60", padding: 12 }}>
              <h4 style={{ color: "#c60", textAlign: "center", margin: "0 0 8px", fontSize: 14 }}>
                Dữ liệu dự báo chu kỳ cung cầu
              </h4>
              <ResponsiveContainer width="100%" height={320}>
                <LineChart data={data}>
                  <CartesianGrid stroke="#e8e8e8" strokeDasharray="" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={fmtDate}
                    tick={{ fontSize: 8, angle: -60, textAnchor: "end" }}
                    height={75}
                    interval={1}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tickFormatter={v => v.toFixed(4)}
                    tick={{ fontSize: 10 }}
                    width={60}
                  />
                  <Tooltip labelFormatter={fmtDate} formatter={(v) => v?.toFixed(4)} />
                  <Legend
                    wrapperStyle={{ fontSize: 12 }}
                    formatter={(value) => <span style={{ color: "#333" }}>{value}</span>}
                  />
                  <Line type="monotone" dataKey="dsp" name="DSPI" stroke="#333" dot={{ r: 2, fill: "#333", strokeWidth: 0 }} activeDot={{ r: 4 }} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="dspMA5" name="DSPIMA5" stroke="#e88020" dot={false} strokeWidth={1.5} strokeDasharray="6 3" />
                  <Line type="monotone" dataKey="dspMA20" name="DSPIMA20" stroke="#2a8c2a" dot={false} strokeWidth={1.5} strokeDasharray="6 3" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Row 2: DM & DS Charts */}
          <div style={{ display: "flex", gap: 16, marginBottom: 16, flexWrap: "wrap" }}>
            {/* Chart: Tiền vào theo chu kỳ */}
            <div style={{ flex: 1, minWidth: 450, border: "1px solid #c60", padding: 12 }}>
              <h4 style={{ color: "#c60", textAlign: "center", margin: "0 0 8px", fontSize: 14 }}>
                Tổng tiền - Tiền vào theo chu kỳ
              </h4>
              <ResponsiveContainer width="100%" height={320}>
                <LineChart data={data}>
                  <CartesianGrid stroke="#e8e8e8" />
                  <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fontSize: 8, angle: -60, textAnchor: "end" }} height={75} interval={1} />
                  <YAxis domain={[0, 1]} tick={{ fontSize: 10 }} width={50} />
                  <Tooltip labelFormatter={fmtDate} formatter={(v) => v?.toFixed(4)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="dm3" name="DM03" stroke="#2196F3" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="dm5" name="DM05" stroke="#E91E63" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="dm10" name="DM10" stroke="#F44336" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="dm20" name="DM20" stroke="#FF9800" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="dm50" name="DM50" stroke="#1565C0" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="dm200" name="DM200" stroke="#795548" dot={false} strokeWidth={1.5} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Chart: Cổ phiếu bán ra theo chu kỳ */}
            <div style={{ flex: 1, minWidth: 450, border: "1px solid #c60", padding: 12 }}>
              <h4 style={{ color: "#c60", textAlign: "center", margin: "0 0 8px", fontSize: 14 }}>
                Tổng tiền - Cổ phiếu bán ra theo chu kỳ
              </h4>
              <ResponsiveContainer width="100%" height={320}>
                <LineChart data={data}>
                  <CartesianGrid stroke="#e8e8e8" />
                  <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fontSize: 8, angle: -60, textAnchor: "end" }} height={75} interval={1} />
                  <YAxis domain={[0, 1]} tick={{ fontSize: 10 }} width={50} />
                  <Tooltip labelFormatter={fmtDate} formatter={(v) => v?.toFixed(4)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="ds3" name="DS03" stroke="#2196F3" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="ds5" name="DS05" stroke="#E91E63" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="ds10" name="DS10" stroke="#F44336" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="ds20" name="DS20" stroke="#FF9800" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="ds50" name="DS50" stroke="#1565C0" dot={false} strokeWidth={1.5} />
                  <Line type="monotone" dataKey="ds200" name="DS200" stroke="#795548" dot={false} strokeWidth={1.5} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Speed Chart: Tiền và tốc độ tiền vào */}
          <div style={{ border: "1px solid #c60", padding: 12, marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <h4 style={{ color: "#c60", margin: 0, fontSize: 14 }}>
                Tổng tiền - Tiền và tốc độ tiền vào theo chu kỳ
              </h4>
              <div style={{ display: "flex", gap: 2 }}>
                {[1, 3, 5, 10, 20, 50, 200].map(p => (
                  <button key={p} onClick={() => setSpeedPeriod(p)}
                    style={{
                      padding: "4px 8px", fontSize: 11, fontWeight: "bold",
                      background: speedPeriod === p ? "#c60" : "#e8a040",
                      color: "white", border: "none", cursor: "pointer"
                    }}>
                    {p} ngày
                  </button>
                ))}
              </div>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart data={data}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tickFormatter={fmtDate} tick={{ fontSize: 8, angle: -60, textAnchor: "end" }} height={75} interval={0} />
                <YAxis domain={[0, 'auto']} tick={{ fontSize: 10 }} width={50} />
                <Tooltip labelFormatter={fmtDate} formatter={(v) => v?.toFixed(4)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey={`sb${speedPeriod}`} name="Dòng tiền" barSize={8}>
                  {data.map((entry, index) => (
                    <Cell key={index} fill={entry[`sb${speedPeriod}`] >= 0 ? "#4CAF50" : "#F44336"} />
                  ))}
                </Bar>
                <Line type="monotone" dataKey={`sl${speedPeriod}`} name="Tốc độ" stroke="#1565C0" dot={false} strokeWidth={2} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Chart 3: Combined Money + Price */}
          <div style={{ border: "1px solid #c60", padding: 12 }}>
            <h4 style={{ color: "#c60", textAlign: "center", margin: "0 0 8px", fontSize: 14 }}>
              Tổng tiền - Chỉ số tiền và cổ phiếu
            </h4>
            <ResponsiveContainer width="100%" height={380}>
              <ComposedChart data={data}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={fmtDate}
                  tick={{ fontSize: 8, angle: -60, textAnchor: "end" }}
                  height={75}
                  interval={0}
                />
                <YAxis domain={[-0.4, 1.2]} tick={{ fontSize: 11 }} />
                <Tooltip labelFormatter={fmtDate} />
                <Legend
                  wrapperStyle={{ fontSize: 12 }}
                  formatter={(value) => <span style={{ color: "#333" }}>{value}</span>}
                />
                <ReferenceLine y={0} stroke="#999" strokeDasharray="3 3" />
                <Bar dataKey="flow" name="Dòng tiền" barSize={6}>
                  {data.map((entry, index) => (
                    <Cell key={index} fill={entry.flow >= 0 ? "#e88020" : "#2a8c2a"} />
                  ))}
                </Bar>
                <Line type="monotone" dataKey="normCumFlow" name="Tổng tiền tích lũy" stroke="#333" dot={{ r: 1.5 }} strokeWidth={1.5} />
                <Line type="monotone" dataKey="normClose" name="Giá cổ phiếu" stroke="#e88020" dot={{ r: 1.5 }} strokeWidth={1.5} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </>
      )}

      {!loading && data.length === 0 && (
        <p style={{ color: "red", textAlign: "center", padding: 40, fontSize: 14 }}>
          Không tìm thấy dữ liệu cho mã <strong>{symbol}</strong>
        </p>
      )}
    </div>
  )
}
