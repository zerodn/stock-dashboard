export async function fetchStock(symbol = "VNM", size = 100) {
  try {
    const res = await fetch(
      `/api/stock?symbol=${encodeURIComponent(symbol)}&size=${size}`
    )

    if (!res.ok) {
      console.error("API error:", res.status)
      return []
    }

    const json = await res.json()
    return json.data || []
  } catch (e) {
    console.error("API error:", e)
    return []
  }
}
