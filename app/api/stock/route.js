import { NextResponse } from "next/server"

// VPS Securities - TradingView compatible public API
const VPS_BASE = "https://histdatafeed.vps.com.vn/tradingview/history"

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  const symbol = (searchParams.get("symbol") || "VNM").toUpperCase()
  const size = Math.min(parseInt(searchParams.get("size") || "100"), 1000)

  // Request more calendar days to cover the required trading sessions
  // ~1 trading session per 1.5 calendar days (accounts for weekends + holidays)
  const toTimestamp = Math.floor(Date.now() / 1000)
  const fromTimestamp = toTimestamp - Math.ceil(size * 2) * 86400

  const url = `${VPS_BASE}?symbol=${encodeURIComponent(symbol)}&resolution=D&from=${fromTimestamp}&to=${toTimestamp}`

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" },
      next: { revalidate: 300 }
    })

    if (!res.ok) {
      return NextResponse.json({ error: `VPS API error: ${res.status}` }, { status: res.status })
    }

    const json = await res.json()

    if (json.s !== "ok" || !json.t || !Array.isArray(json.t)) {
      return NextResponse.json({ data: [] })
    }

    // Convert TradingView format to OHLCV array, take last `size` records
    const data = json.t
      .map((ts, i) => ({
        date: new Date(ts * 1000).toISOString().split("T")[0],
        open: json.o[i] ?? 0,
        high: json.h[i] ?? 0,
        low: json.l[i] ?? 0,
        close: json.c[i] ?? 0,
        volume: json.v[i] ?? 0
      }))
      .filter(d => d.close > 0)
      .slice(-size)

    return NextResponse.json({ data })
  } catch (e) {
    console.error("Stock API error:", e)
    return NextResponse.json({ error: "Failed to fetch stock data" }, { status: 500 })
  }
}
