export type ChartType = "bar" | "pie" | "line" | "scatter" | "area"

export type ChartSeries = {
  name: string
  values: number[]
}

export type ParsedChart = {
  type: ChartType
  labels?: string[]
  xValues?: number[]
  series: ChartSeries[]
}

function parseNumericCell(value: string): number | null {
  const raw = value.trim()
  if (!raw) return null

  let normalized = raw
    .replace(/,/g, "")
    .replace(/[$%]/g, "")
    .replace(/\s+/g, "")

  if (/^\(.*\)$/.test(normalized)) {
    normalized = `-${normalized.slice(1, -1)}`
  }

  if (!/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(normalized)) return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

function normalizeTable(headers: string[], body: string[][]): { headers: string[]; body: string[][] } | null {
  const cleanHeaders = headers.map((h) => h.trim()).filter((h) => h.length > 0)
  if (cleanHeaders.length < 2) return null

  const expectedColumns = cleanHeaders.length
  const cleanBody = body
    .map((row) => row.map((cell) => cell.trim()))
    .filter((row) => row.some((cell) => cell.length > 0))
    .map((row) => row.slice(0, expectedColumns))

  if (cleanBody.length === 0) return null
  if (cleanBody.some((row) => row.length < expectedColumns)) return null

  return { headers: cleanHeaders, body: cleanBody }
}

function allZero(values: number[]): boolean {
  return values.every((v) => v === 0)
}

export function parseChartFromTable(type: ChartType, headers: string[], body: string[][]): ParsedChart | null {
  const normalized = normalizeTable(headers, body)
  if (!normalized) return null

  const cleanHeaders = normalized.headers
  const cleanBody = normalized.body

  if (type === "pie") {
    if (cleanHeaders.length < 2) return null

    const preferredHeader = /(percent|share|ratio|portion|weight|%)/i
    const numericColumns = cleanHeaders
      .slice(1)
      .map((header, idx) => ({ colIndex: idx + 1, header }))
      .filter(({ colIndex }) => cleanBody.every((row) => {
        const value = parseNumericCell(row[colIndex])
        return value != null && value >= 0
      }))

    if (numericColumns.length === 0) return null
    const picked = numericColumns.find((col) => preferredHeader.test(col.header)) ?? numericColumns[0]

    const labels: string[] = []
    const values: number[] = []
    for (const row of cleanBody) {
      const label = row[0]
      const value = parseNumericCell(row[picked.colIndex])
      if (!label || value == null || value < 0) return null
      labels.push(label)
      values.push(value)
    }
    if (labels.length === 0 || allZero(values)) return null
    return {
      type,
      labels,
      series: [{ name: picked.header, values }],
    }
  }

  if (type === "scatter") {
    if (cleanHeaders.length < 2) return null

    const xValues: number[] = []
    const series: ChartSeries[] = cleanHeaders.slice(1).map((name) => ({ name, values: [] }))

    for (const row of cleanBody) {
      const x = parseNumericCell(row[0])
      if (x == null) return null
      xValues.push(x)

      for (let col = 1; col < cleanHeaders.length; col++) {
        const y = parseNumericCell(row[col])
        if (y == null) return null
        series[col - 1].values.push(y)
      }
    }

    if (xValues.length === 0) return null
    if (series.length === 0 || series.every((s) => allZero(s.values))) return null

    return {
      type,
      xValues,
      series,
    }
  }

  if (cleanHeaders.length < 2) return null
  const labels: string[] = []
  const series: ChartSeries[] = cleanHeaders.slice(1).map((name) => ({ name, values: [] }))

  for (const row of cleanBody) {
    const label = row[0]
    if (!label) return null
    labels.push(label)

    for (let col = 1; col < cleanHeaders.length; col++) {
      const value = parseNumericCell(row[col])
      if (value == null) return null
      series[col - 1].values.push(value)
    }
  }

  if (labels.length === 0) return null
  if (series.length === 0 || series.every((s) => allZero(s.values))) return null

  return {
    type,
    labels,
    series,
  }
}
