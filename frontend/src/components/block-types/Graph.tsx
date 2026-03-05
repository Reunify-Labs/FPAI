"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { getVariantStyles } from "./variantStyles"
import type { BlockVariant } from "@/types/block-types"
import { useIsDark, type ThemeColors } from "@/context/ThemeContext"
import type { GraphType, ParsedGraph } from "@/lib/graphFromTable"

type GraphBlockProps = {
  chart: ParsedGraph
  variant?: BlockVariant
  COLORS: ThemeColors
  onAnalyze?: () => void
  onConvertType?: (targetType: GraphType) => void
  isPendingConversion?: boolean
  pendingTargetType?: GraphType
}

type PlotBounds = { left: number; top: number; width: number; height: number }

const GRAPH_COLORS = [
  "#C47500",
  "#4F8EF7",
  "#3CB179",
  "#D86C6C",
  "#8A63D2",
  "#1EA7A8",
  "#D4952F",
]

function buildPalette(fallback: string, count: number): string[] {
  const palette = [...GRAPH_COLORS]
  if (!palette.includes(fallback)) palette.unshift(fallback)
  return Array.from({ length: count }, (_, i) => palette[i % palette.length])
}

function circlePoint(cx: number, cy: number, radius: number, angleRad: number): { x: number; y: number } {
  return {
    x: cx + radius * Math.cos(angleRad),
    y: cy + radius * Math.sin(angleRad),
  }
}

function pieSlicePath(cx: number, cy: number, radius: number, startAngle: number, endAngle: number): string {
  const start = circlePoint(cx, cy, radius, startAngle)
  const end = circlePoint(cx, cy, radius, endAngle)
  const largeArcFlag = endAngle - startAngle > Math.PI ? 1 : 0
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${end.x} ${end.y} Z`
}

function legend({ COLORS, labels, colors }: { COLORS: ThemeColors; labels: string[]; colors: string[] }) {
  return (
    <div style={{ marginTop: "10px", display: "flex", flexWrap: "wrap", gap: "8px 14px", fontFamily: FONTS.sans, fontSize: "12px", color: COLORS.textSecondary }}>
      {labels.map((label, i) => (
        <div key={`${label}-${i}`} style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
          <span style={{ width: "10px", height: "10px", borderRadius: "2px", background: colors[i] }} />
          <span>{label}</span>
        </div>
      ))}
    </div>
  )
}

function getGraphHeight(variant: BlockVariant): number {
  if (variant === "textbook") return 340
  if (variant === "card") return 220
  return 280
}

function valueRange(values: number[]): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const value of values) {
    if (value < min) min = value
    if (value > max) max = value
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 }
  if (min === max) return { min: min - 1, max: max + 1 }
  return { min, max }
}

function yFromValue(value: number, bounds: PlotBounds, minY: number, maxY: number): number {
  const pct = (value - minY) / (maxY - minY)
  return bounds.top + bounds.height - pct * bounds.height
}

/** Format graph type for display label */
function formatGraphLabel(type: string): string {
  return type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

export const GraphBlock = React.memo(function GraphBlock({
  chart,
  variant = "view",
  COLORS,
  onAnalyze,
  onConvertType,
  isPendingConversion = false,
  pendingTargetType,
}: GraphBlockProps) {
  const isDark = useIsDark()
  const styles = getVariantStyles(COLORS)[variant]
  const width = 720
  const height = getGraphHeight(variant)
  const bounds: PlotBounds = { left: 60, top: 16, width: width - 90, height: height - 60 }

  const seriesNames = chart.series.map((s) => s.name || "Series")
  const colors = buildPalette(COLORS.accent, chart.series.length)
  const pieColors = buildPalette(COLORS.accent, chart.labels?.length ?? 0)
  const pendingLabel = pendingTargetType ? `Converting to ${formatGraphLabel(pendingTargetType)}` : "Converting graph"

  const graphSvg = (() => {
    if (chart.type === "pie" || chart.type === "donut") {
      const labels = chart.labels ?? []
      const values = chart.series[0]?.values ?? []
      const total = values.reduce((sum, value) => sum + value, 0)
      if (!labels.length || !values.length || total <= 0) return null

      const cx = width / 2
      const cy = Math.max(90, height / 2 - 8)
      const radius = Math.min(width, height) * 0.28
      const innerRadius = chart.type === "donut" ? radius * 0.55 : 0
      const cumulative = values.reduce<number[]>((acc, value) => {
        const prev = acc.length > 0 ? acc[acc.length - 1] : 0
        acc.push(prev + value)
        return acc
      }, [])

      return (
        <>
          {values.map((value, i) => {
            const sliceAngle = (value / total) * Math.PI * 2
            const startValue = i === 0 ? 0 : cumulative[i - 1]
            const start = -Math.PI / 2 + (startValue / total) * Math.PI * 2
            const end = start + sliceAngle
            return (
              <path
                key={`slice-${i}`}
                d={pieSlicePath(cx, cy, radius, start, end)}
                fill={pieColors[i]}
                stroke={COLORS.bg}
                strokeWidth={1}
              />
            )
          })}
          {chart.type === "donut" && (
            <circle cx={cx} cy={cy} r={innerRadius} fill={COLORS.bg} />
          )}
        </>
      )
    }

    if (chart.type === "bar" || chart.type === "stacked_bar") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length === 0) return null
      const allValues = chart.type === "stacked_bar"
        ? labels.map((_, li) => chart.series.reduce((sum, s) => sum + (s.values[li] ?? 0), 0))
        : chart.series.flatMap((s) => s.values)
      if (allValues.length === 0) return null
      const minY = Math.min(0, ...allValues)
      const maxY = Math.max(0, ...allValues)
      const yZero = yFromValue(0, bounds, minY, maxY)

      const groupWidth = bounds.width / labels.length
      const groupInner = groupWidth * 0.74
      const barWidth = chart.type === "stacked_bar"
        ? Math.max(4, groupInner)
        : Math.max(4, groupInner / chart.series.length)
      const yTicks = 4

      return (
        <>
          {Array.from({ length: yTicks + 1 }, (_, i) => {
            const y = bounds.top + (bounds.height / yTicks) * i
            return (
              <line
                key={`grid-${i}`}
                x1={bounds.left}
                y1={y}
                x2={bounds.left + bounds.width}
                y2={y}
                stroke={COLORS.borderLight}
                strokeWidth={1}
              />
            )
          })}
          {chart.type === "stacked_bar"
            ? labels.map((_, li) => {
                const xGroup = bounds.left + li * groupWidth
                const xStart = xGroup + (groupWidth - groupInner) / 2
                let cumY = yZero
                return chart.series.map((series, sIdx) => {
                  const value = series.values[li] ?? 0
                  const barH = Math.abs(yFromValue(value, bounds, minY, maxY) - yFromValue(0, bounds, minY, maxY))
                  cumY -= barH
                  return (
                    <rect
                      key={`bar-${sIdx}-${li}`}
                      x={xStart}
                      y={cumY}
                      width={Math.max(2, barWidth - 1)}
                      height={Math.max(1, barH)}
                      fill={colors[sIdx]}
                      rx={sIdx === chart.series.length - 1 ? 2 : 0}
                    />
                  )
                })
              })
            : chart.series.map((series, sIdx) =>
                series.values.map((value, i) => {
                  const xGroup = bounds.left + i * groupWidth
                  const xStart = xGroup + (groupWidth - groupInner) / 2
                  const x = xStart + sIdx * barWidth
                  const yValue = yFromValue(value, bounds, minY, maxY)
                  const y = Math.min(yZero, yValue)
                  const barHeight = Math.abs(yZero - yValue)
                  return (
                    <rect
                      key={`bar-${sIdx}-${i}`}
                      x={x}
                      y={y}
                      width={Math.max(2, barWidth - 1)}
                      height={Math.max(1, barHeight)}
                      fill={colors[sIdx]}
                      rx={2}
                    />
                  )
                }),
              )
          }
          <line x1={bounds.left} y1={yZero} x2={bounds.left + bounds.width} y2={yZero} stroke={COLORS.borderMedium} strokeWidth={1} />
          {labels.map((label, i) => {
            const x = bounds.left + i * groupWidth + groupWidth / 2
            return (
              <text
                key={`xlabel-${i}`}
                x={x}
                y={height - 14}
                textAnchor="middle"
                style={{ fontFamily: FONTS.sans, fontSize: "11px", fill: COLORS.textTertiary }}
              >
                {label}
              </text>
            )
          })}
        </>
      )
    }

    if (chart.type === "horizontal_bar") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length === 0) return null
      const allValues = chart.series.flatMap((s) => s.values)
      if (allValues.length === 0) return null
      const maxVal = Math.max(0, ...allValues)
      const barHeight = Math.max(4, (bounds.height / labels.length) * 0.7)
      const gap = (bounds.height / labels.length) * 0.3

      return (
        <>
          {labels.map((label, i) => {
            const y = bounds.top + i * (barHeight + gap)
            const value = chart.series[0]?.values[i] ?? 0
            const barW = maxVal > 0 ? (value / maxVal) * bounds.width : 0
            return (
              <g key={`hbar-${i}`}>
                <rect x={bounds.left} y={y} width={Math.max(2, barW)} height={barHeight} fill={colors[0]} rx={2} />
                <text x={bounds.left - 8} y={y + barHeight / 2} textAnchor="end" dominantBaseline="middle" style={{ fontFamily: FONTS.sans, fontSize: "11px", fill: COLORS.textTertiary }}>
                  {label}
                </text>
              </g>
            )
          })}
        </>
      )
    }

    if (chart.type === "line" || chart.type === "area" || chart.type === "stacked_area") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length === 0) return null
      const allValues = chart.series.flatMap((s) => s.values)
      if (allValues.length === 0) return null
      const minY = Math.min(0, ...allValues)
      const maxY = Math.max(0, ...allValues)
      const baselineValue = Math.min(maxY, Math.max(minY, 0))
      const baselineY = yFromValue(baselineValue, bounds, minY, maxY)
      const stepX = labels.length > 1 ? bounds.width / (labels.length - 1) : bounds.width

      return (
        <>
          <line x1={bounds.left} y1={baselineY} x2={bounds.left + bounds.width} y2={baselineY} stroke={COLORS.borderLight} />
          <line x1={bounds.left} y1={bounds.top} x2={bounds.left} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          {chart.series.map((series, sIdx) => {
            const points = series.values.map((value, i) => {
              const x = bounds.left + i * stepX
              const y = yFromValue(value, bounds, minY, maxY)
              return { x, y }
            })
            const pointPath = points.map((p) => `${p.x},${p.y}`).join(" ")
            const areaPath =
              points.length > 0
                ? `M ${points[0].x} ${baselineY} L ${points.map((p) => `${p.x} ${p.y}`).join(" L ")} L ${points[points.length - 1].x} ${baselineY} Z`
                : ""

            return (
              <g key={`series-${sIdx}`}>
                {(chart.type === "area" || chart.type === "stacked_area") && areaPath ? (
                  <path d={areaPath} fill={colors[sIdx]} fillOpacity={0.18} stroke="none" />
                ) : null}
                <polyline fill="none" stroke={colors[sIdx]} strokeWidth={2} points={pointPath} />
                {points.map((p, pIdx) => (
                  <circle key={`point-${sIdx}-${pIdx}`} cx={p.x} cy={p.y} r={2.4} fill={colors[sIdx]} />
                ))}
              </g>
            )
          })}
          {labels.map((label, i) => {
            const x = bounds.left + i * stepX
            return (
              <text
                key={`xlabel-${i}`}
                x={x}
                y={height - 14}
                textAnchor="middle"
                style={{ fontFamily: FONTS.sans, fontSize: "11px", fill: COLORS.textTertiary }}
              >
                {label}
              </text>
            )
          })}
        </>
      )
    }

    if (chart.type === "scatter" || chart.type === "bubble") {
      const xValues = chart.xValues ?? []
      if (!xValues.length || chart.series.length === 0) return null
      const yValues = chart.series.flatMap((s) => s.values)
      if (!yValues.length) return null
      const xRange = valueRange(xValues)
      const yRange = valueRange(yValues)

      const xFromValue = (value: number) =>
        bounds.left + ((value - xRange.min) / (xRange.max - xRange.min)) * bounds.width

      return (
        <>
          <line x1={bounds.left} y1={bounds.top + bounds.height} x2={bounds.left + bounds.width} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          <line x1={bounds.left} y1={bounds.top} x2={bounds.left} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          {chart.series.map((series, sIdx) =>
            series.values.map((value, i) => (
              <circle
                key={`scatter-${sIdx}-${i}`}
                cx={xFromValue(xValues[i])}
                cy={yFromValue(value, bounds, yRange.min, yRange.max)}
                r={chart.type === "bubble" ? Math.max(4, Math.min(20, Math.abs(value) / 2)) : 4}
                fill={colors[sIdx]}
                fillOpacity={chart.type === "bubble" ? 0.6 : 0.85}
              />
            )),
          )}
        </>
      )
    }

    if (chart.type === "histogram") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length === 0) return null
      const values = chart.series[0]?.values ?? []
      if (!values.length) return null
      const maxVal = Math.max(0, ...values)
      const barW = bounds.width / values.length
      return (
        <>
          {Array.from({ length: 5 }, (_, i) => {
            const y = bounds.top + (bounds.height / 4) * i
            return <line key={`g-${i}`} x1={bounds.left} y1={y} x2={bounds.left + bounds.width} y2={y} stroke={COLORS.borderLight} />
          })}
          {values.map((v, i) => {
            const h = maxVal > 0 ? (v / maxVal) * bounds.height : 0
            return <rect key={`h-${i}`} x={bounds.left + i * barW} y={bounds.top + bounds.height - h} width={Math.max(1, barW)} height={Math.max(1, h)} fill={colors[0]} fillOpacity={0.85} />
          })}
          <line x1={bounds.left} y1={bounds.top + bounds.height} x2={bounds.left + bounds.width} y2={bounds.top + bounds.height} stroke={COLORS.borderMedium} />
          <line x1={bounds.left} y1={bounds.top} x2={bounds.left} y2={bounds.top + bounds.height} stroke={COLORS.borderMedium} />
          {labels.map((l, i) => (
            <text key={`xl-${i}`} x={bounds.left + i * barW + barW / 2} y={height - 14} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textTertiary }}>{l}</text>
          ))}
        </>
      )
    }

    if (chart.type === "box_plot") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length < 5) return null
      const allVals = chart.series.flatMap((s) => s.values)
      const { min: minY, max: maxY } = valueRange(allVals)
      const groupW = bounds.width / labels.length
      return (
        <>
          <line x1={bounds.left} y1={bounds.top} x2={bounds.left} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          <line x1={bounds.left} y1={bounds.top + bounds.height} x2={bounds.left + bounds.width} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          {labels.map((label, i) => {
            const cx = bounds.left + i * groupW + groupW / 2
            const boxW = Math.max(8, groupW * 0.5)
            const yMin = yFromValue(chart.series[0].values[i], bounds, minY, maxY)
            const yQ1 = yFromValue(chart.series[1].values[i], bounds, minY, maxY)
            const yMed = yFromValue(chart.series[2].values[i], bounds, minY, maxY)
            const yQ3 = yFromValue(chart.series[3].values[i], bounds, minY, maxY)
            const yMax = yFromValue(chart.series[4].values[i], bounds, minY, maxY)
            return (
              <g key={`box-${i}`}>
                <line x1={cx} y1={yMin} x2={cx} y2={yMax} stroke={colors[0]} strokeWidth={1} />
                <line x1={cx - boxW / 4} y1={yMin} x2={cx + boxW / 4} y2={yMin} stroke={colors[0]} strokeWidth={1.5} />
                <line x1={cx - boxW / 4} y1={yMax} x2={cx + boxW / 4} y2={yMax} stroke={colors[0]} strokeWidth={1.5} />
                <rect x={cx - boxW / 2} y={yQ3} width={boxW} height={Math.abs(yQ1 - yQ3)} fill={colors[0]} fillOpacity={0.25} stroke={colors[0]} strokeWidth={1.5} rx={2} />
                <line x1={cx - boxW / 2} y1={yMed} x2={cx + boxW / 2} y2={yMed} stroke={colors[0]} strokeWidth={2} />
                <text x={cx} y={height - 14} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "11px", fill: COLORS.textTertiary }}>{label}</text>
              </g>
            )
          })}
        </>
      )
    }

    if (chart.type === "treemap") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length === 0) return null
      const values = chart.series[0]?.values ?? []
      if (!values.length) return null
      const total = values.reduce((s, v) => s + Math.abs(v), 0)
      if (total <= 0) return null
      const sorted = values.map((v, i) => ({ v: Math.abs(v), i })).sort((a, b) => b.v - a.v)
      const rects: { x: number; y: number; w: number; h: number; i: number }[] = []
      const layoutTM = (items: typeof sorted, rx: number, ry: number, rw: number, rh: number) => {
        if (items.length === 0) return
        if (items.length === 1) { rects.push({ x: rx, y: ry, w: rw, h: rh, i: items[0].i }); return }
        const itemTotal = items.reduce((s, it) => s + it.v, 0)
        const vert = rw >= rh
        let cum = 0
        let splitIdx = 1
        for (let k = 0; k < items.length - 1; k++) { cum += items[k].v; if (cum >= itemTotal / 2) { splitIdx = k + 1; break } }
        const first = items.slice(0, splitIdx)
        const second = items.slice(splitIdx)
        const ratio = first.reduce((s, it) => s + it.v, 0) / itemTotal
        if (vert) { layoutTM(first, rx, ry, rw * ratio, rh); layoutTM(second, rx + rw * ratio, ry, rw * (1 - ratio), rh) }
        else { layoutTM(first, rx, ry, rw, rh * ratio); layoutTM(second, rx, ry + rh * ratio, rw, rh * (1 - ratio)) }
      }
      layoutTM(sorted, bounds.left, bounds.top, bounds.width, bounds.height)
      return (
        <>
          {rects.map((r) => (
            <g key={`tm-${r.i}`}>
              <rect x={r.x} y={r.y} width={Math.max(1, r.w)} height={Math.max(1, r.h)} fill={pieColors[r.i]} fillOpacity={0.75} stroke={COLORS.bg} strokeWidth={2} rx={3} />
              {r.w > 36 && r.h > 20 && (
                <text x={r.x + r.w / 2} y={r.y + r.h / 2} textAnchor="middle" dominantBaseline="middle" style={{ fontFamily: FONTS.sans, fontSize: r.w > 80 ? "12px" : "10px", fill: "#fff", fontWeight: 500 }}>{labels[r.i]}</text>
              )}
            </g>
          ))}
        </>
      )
    }

    if (chart.type === "sunburst") {
      const labels = chart.labels ?? []
      const values = chart.series[0]?.values ?? []
      if (!labels.length || !values.length) return null
      const total = values.reduce((s, v) => s + v, 0)
      if (total <= 0) return null
      const cx = width / 2
      const cy = Math.max(90, height / 2 - 8)
      const r3 = Math.min(width, height) * 0.32
      const r2 = r3 * 0.65
      const r1 = r3 * 0.35
      const cumulative = values.reduce<number[]>((acc, v) => { acc.push((acc.length > 0 ? acc[acc.length - 1] : 0) + v); return acc }, [])
      const arcPath = (innerR: number, outerR: number, startAngle: number, endAngle: number) => {
        const os = circlePoint(cx, cy, outerR, startAngle)
        const oe = circlePoint(cx, cy, outerR, endAngle)
        const is_ = circlePoint(cx, cy, innerR, endAngle)
        const ie = circlePoint(cx, cy, innerR, startAngle)
        const large = endAngle - startAngle > Math.PI ? 1 : 0
        return `M ${os.x} ${os.y} A ${outerR} ${outerR} 0 ${large} 1 ${oe.x} ${oe.y} L ${is_.x} ${is_.y} A ${innerR} ${innerR} 0 ${large} 0 ${ie.x} ${ie.y} Z`
      }
      return (
        <>
          {values.map((value, i) => {
            const startVal = i === 0 ? 0 : cumulative[i - 1]
            const start = -Math.PI / 2 + (startVal / total) * Math.PI * 2
            const end = start + (value / total) * Math.PI * 2
            return (
              <g key={`sun-${i}`}>
                <path d={arcPath(r1, r2, start, end)} fill={pieColors[i]} fillOpacity={0.6} stroke={COLORS.bg} strokeWidth={1} />
                <path d={arcPath(r2, r3, start, end)} fill={pieColors[i]} stroke={COLORS.bg} strokeWidth={1} />
              </g>
            )
          })}
          <circle cx={cx} cy={cy} r={r1} fill={COLORS.bg} />
        </>
      )
    }

    if (chart.type === "radar") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length === 0) return null
      const cx = width / 2
      const cy = height / 2 - 8
      const radius = Math.min(width, height) * 0.3
      const angleStep = (Math.PI * 2) / labels.length
      const allVals = chart.series.flatMap((s) => s.values)
      const maxVal = Math.max(1, ...allVals)
      return (
        <>
          {[0.25, 0.5, 0.75, 1.0].map((ring) => {
            const r = radius * ring
            const pts = labels.map((_, i) => { const a = -Math.PI / 2 + i * angleStep; return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}` }).join(" ")
            return <polygon key={`ring-${ring}`} points={pts} fill="none" stroke={COLORS.borderLight} strokeWidth={1} />
          })}
          {labels.map((label, i) => {
            const a = -Math.PI / 2 + i * angleStep
            const lx = cx + (radius + 18) * Math.cos(a)
            const ly = cy + (radius + 18) * Math.sin(a)
            return (
              <g key={`axis-${i}`}>
                <line x1={cx} y1={cy} x2={cx + radius * Math.cos(a)} y2={cy + radius * Math.sin(a)} stroke={COLORS.borderLight} />
                <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textTertiary }}>{label}</text>
              </g>
            )
          })}
          {chart.series.map((series, sIdx) => {
            const pts = series.values.map((v, i) => { const a = -Math.PI / 2 + i * angleStep; const r = (v / maxVal) * radius; return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}` }).join(" ")
            return (
              <g key={`data-${sIdx}`}>
                <polygon points={pts} fill={colors[sIdx]} fillOpacity={0.15} stroke={colors[sIdx]} strokeWidth={2} />
                {series.values.map((v, i) => { const a = -Math.PI / 2 + i * angleStep; const r = (v / maxVal) * radius; return <circle key={`pt-${sIdx}-${i}`} cx={cx + r * Math.cos(a)} cy={cy + r * Math.sin(a)} r={3} fill={colors[sIdx]} /> })}
              </g>
            )
          })}
        </>
      )
    }

    if (chart.type === "word_cloud") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length === 0) return null
      const values = chart.series[0]?.values ?? []
      if (!values.length) return null
      const maxVal = Math.max(1, ...values)
      const minVal = Math.min(...values)
      const range = maxVal - minVal || 1
      const sorted = labels.map((l, i) => ({ label: l, value: values[i] ?? 0, i })).sort((a, b) => b.value - a.value)
      const cols = Math.ceil(Math.sqrt(sorted.length * 1.5))
      const rows = Math.ceil(sorted.length / cols)
      const cellW = bounds.width / cols
      const cellH = bounds.height / rows
      return (
        <>
          {sorted.map((item, idx) => {
            const col = idx % cols
            const row = Math.floor(idx / cols)
            const size = 10 + ((item.value - minVal) / range) * 22
            return (
              <text key={`wc-${item.i}`} x={bounds.left + col * cellW + cellW / 2} y={bounds.top + row * cellH + cellH / 2} textAnchor="middle" dominantBaseline="middle" style={{ fontFamily: FONTS.sans, fontSize: `${size}px`, fontWeight: size > 20 ? 600 : 400, fill: pieColors[item.i], fillOpacity: 0.85 }}>{item.label}</text>
            )
          })}
        </>
      )
    }

    if (chart.type === "density_plot") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length === 0) return null
      const allVals = chart.series.flatMap((s) => s.values)
      if (!allVals.length) return null
      const { min: minY, max: maxY } = valueRange(allVals)
      const stepX = labels.length > 1 ? bounds.width / (labels.length - 1) : bounds.width
      const baseline = bounds.top + bounds.height
      return (
        <>
          <line x1={bounds.left} y1={baseline} x2={bounds.left + bounds.width} y2={baseline} stroke={COLORS.borderLight} />
          <line x1={bounds.left} y1={bounds.top} x2={bounds.left} y2={baseline} stroke={COLORS.borderLight} />
          {chart.series.map((series, sIdx) => {
            const points = series.values.map((v, i) => ({ x: bounds.left + i * stepX, y: yFromValue(v, bounds, minY, maxY) }))
            if (points.length < 2) return null
            let areaD = `M ${points[0].x} ${baseline} L ${points[0].x} ${points[0].y}`
            let lineD = `M ${points[0].x} ${points[0].y}`
            for (let i = 0; i < points.length - 1; i++) {
              const p0 = points[i], p1 = points[i + 1], cpx = (p0.x + p1.x) / 2
              areaD += ` C ${cpx} ${p0.y}, ${cpx} ${p1.y}, ${p1.x} ${p1.y}`
              lineD += ` C ${cpx} ${p0.y}, ${cpx} ${p1.y}, ${p1.x} ${p1.y}`
            }
            areaD += ` L ${points[points.length - 1].x} ${baseline} Z`
            return (
              <g key={`density-${sIdx}`}>
                <path d={areaD} fill={colors[sIdx]} fillOpacity={0.2} stroke="none" />
                <path d={lineD} fill="none" stroke={colors[sIdx]} strokeWidth={2} />
              </g>
            )
          })}
          {labels.map((l, i) => (
            <text key={`xl-${i}`} x={bounds.left + i * stepX} y={height - 14} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textTertiary }}>{l}</text>
          ))}
        </>
      )
    }

    if (chart.type === "violin_plot") {
      const labels = chart.labels ?? []
      if (labels.length < 3 || chart.series.length === 0) return null

      // Column 1 = Y-axis numeric positions (parse from string labels)
      const yVals: number[] = []
      for (const l of labels) {
        const n = parseFloat(l.replace(/[^\d.\-eE]/g, ""))
        if (!isFinite(n)) return null
        yVals.push(n)
      }
      const yMin = Math.min(...yVals)
      const yMax = Math.max(...yVals)
      if (yMin === yMax) return null

      // Sort by Y value so path draws top-to-bottom correctly
      const order = yVals.map((_, i) => i).sort((a, b) => yVals[a] - yVals[b])
      const sortedY = order.map(i => yVals[i])

      const slotW = bounds.width / chart.series.length
      const maxHalfW = slotW * 0.40
      const yPos = (v: number) => yFromValue(v, bounds, yMin, yMax)

      return (
        <>
          {Array.from({ length: 5 }, (_, i) => {
            const y = bounds.top + (bounds.height / 4) * i
            return <line key={`g-${i}`} x1={bounds.left} y1={y} x2={bounds.left + bounds.width} y2={y} stroke={COLORS.borderLight} strokeWidth={0.5} />
          })}
          <line x1={bounds.left} y1={bounds.top} x2={bounds.left} y2={bounds.top + bounds.height} stroke={COLORS.borderMedium} strokeWidth={1} />
          {chart.series.map((series, sIdx) => {
            const cx = bounds.left + sIdx * slotW + slotW / 2
            const rawValues = order.map(i => series.values[i] ?? 0)
            const maxDensity = Math.max(1e-9, ...rawValues)
            const pts = sortedY.map((_, i) => ({
              y: yPos(sortedY[i]),
              hw: (rawValues[i] / maxDensity) * maxHalfW,
            }))

            // Smooth closed path: taper to cx at top and bottom, cubic bezier sides
            let d = `M ${cx} ${pts[0].y}`
            for (let i = 0; i < pts.length; i++) {
              if (i === 0) {
                d += ` L ${cx + pts[i].hw} ${pts[i].y}`
              } else {
                const p0 = pts[i - 1], p1 = pts[i]
                const midY = (p0.y + p1.y) / 2
                d += ` C ${cx + p0.hw} ${midY} ${cx + p1.hw} ${midY} ${cx + p1.hw} ${p1.y}`
              }
            }
            d += ` L ${cx} ${pts[pts.length - 1].y}`
            for (let i = pts.length - 1; i >= 0; i--) {
              if (i === pts.length - 1) {
                d += ` L ${cx - pts[i].hw} ${pts[i].y}`
              } else {
                const p0 = pts[i + 1], p1 = pts[i]
                const midY = (p0.y + p1.y) / 2
                d += ` C ${cx - p0.hw} ${midY} ${cx - p1.hw} ${midY} ${cx - p1.hw} ${p1.y}`
              }
            }
            d += " Z"

            const midIdx = Math.floor(pts.length / 2)
            const { y: medY, hw: medHW } = pts[midIdx]
            return (
              <g key={`v-${sIdx}`}>
                <path d={d} fill={colors[sIdx]} fillOpacity={0.3} stroke={colors[sIdx]} strokeWidth={1.5} />
                <line x1={cx - medHW} y1={medY} x2={cx + medHW} y2={medY} stroke={colors[sIdx]} strokeWidth={2} />
                <circle cx={cx} cy={medY} r={3} fill={COLORS.bg} stroke={colors[sIdx]} strokeWidth={2} />
                <text x={cx} y={height - 14} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "11px", fill: COLORS.textTertiary }}>
                  {series.name}
                </text>
              </g>
            )
          })}
          {[yMin, (yMin + yMax) / 2, yMax].map((val, i) => (
            <text key={`yl-${i}`} x={bounds.left - 6} y={yPos(val)} textAnchor="end" dominantBaseline="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textTertiary }}>
              {Number.isInteger(val) ? val : val.toFixed(1)}
            </text>
          ))}
        </>
      )
    }

    if (chart.type === "error_bars") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length < 2) return null
      const values = chart.series[0]?.values ?? []
      const errors = chart.series[1]?.values ?? []
      if (!values.length) return null
      const allVals = [...values.map((v, i) => v + (errors[i] ?? 0)), ...values.map((v, i) => v - (errors[i] ?? 0))]
      const { min: minY, max: maxY } = valueRange(allVals)
      const stepX = labels.length > 1 ? bounds.width / (labels.length - 1) : bounds.width
      return (
        <>
          <line x1={bounds.left} y1={bounds.top + bounds.height} x2={bounds.left + bounds.width} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          <line x1={bounds.left} y1={bounds.top} x2={bounds.left} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          <polyline fill="none" stroke={colors[0]} strokeWidth={2} points={values.map((v, i) => `${bounds.left + i * stepX},${yFromValue(v, bounds, minY, maxY)}`).join(" ")} />
          {values.map((v, i) => {
            const x = bounds.left + i * stepX
            const y = yFromValue(v, bounds, minY, maxY)
            const yTop = yFromValue(v + (errors[i] ?? 0), bounds, minY, maxY)
            const yBot = yFromValue(v - (errors[i] ?? 0), bounds, minY, maxY)
            return (
              <g key={`eb-${i}`}>
                <line x1={x} y1={yTop} x2={x} y2={yBot} stroke={colors[0]} strokeWidth={1.5} />
                <line x1={x - 6} y1={yTop} x2={x + 6} y2={yTop} stroke={colors[0]} strokeWidth={1.5} />
                <line x1={x - 6} y1={yBot} x2={x + 6} y2={yBot} stroke={colors[0]} strokeWidth={1.5} />
                <circle cx={x} cy={y} r={4} fill={colors[0]} />
              </g>
            )
          })}
          {labels.map((l, i) => (
            <text key={`xl-${i}`} x={bounds.left + i * stepX} y={height - 14} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textTertiary }}>{l}</text>
          ))}
        </>
      )
    }

    if (chart.type === "bullet_graph") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length < 2) return null
      const actual = chart.series[0]?.values ?? []
      const target = chart.series[1]?.values ?? []
      if (!actual.length) return null
      const maxVal = Math.max(...actual, ...target)
      const rowH = Math.min(40, bounds.height / labels.length)
      const gap = Math.max(4, (bounds.height - rowH * labels.length) / Math.max(1, labels.length))
      return (
        <>
          {labels.map((label, i) => {
            const y = bounds.top + i * (rowH + gap)
            const actW = maxVal > 0 ? (actual[i] / maxVal) * bounds.width : 0
            const tgtX = maxVal > 0 ? bounds.left + (target[i] / maxVal) * bounds.width : bounds.left
            return (
              <g key={`bg-${i}`}>
                <rect x={bounds.left} y={y} width={bounds.width} height={rowH} fill={COLORS.borderLight} fillOpacity={0.3} rx={3} />
                <rect x={bounds.left} y={y + rowH * 0.2} width={Math.max(2, actW)} height={rowH * 0.6} fill={colors[0]} rx={2} />
                <line x1={tgtX} y1={y + 2} x2={tgtX} y2={y + rowH - 2} stroke={COLORS.textPrimary} strokeWidth={2.5} />
                <text x={bounds.left - 8} y={y + rowH / 2} textAnchor="end" dominantBaseline="middle" style={{ fontFamily: FONTS.sans, fontSize: "11px", fill: COLORS.textTertiary }}>{label}</text>
              </g>
            )
          })}
        </>
      )
    }

    if (chart.type === "candlestick") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length < 4) return null
      const allVals = chart.series.flatMap((s) => s.values)
      const { min: minY, max: maxY } = valueRange(allVals)
      const groupW = bounds.width / labels.length
      const candleW = Math.max(4, groupW * 0.6)
      return (
        <>
          <line x1={bounds.left} y1={bounds.top} x2={bounds.left} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          <line x1={bounds.left} y1={bounds.top + bounds.height} x2={bounds.left + bounds.width} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          {Array.from({ length: 5 }, (_, i) => <line key={`g-${i}`} x1={bounds.left} y1={bounds.top + (bounds.height / 4) * i} x2={bounds.left + bounds.width} y2={bounds.top + (bounds.height / 4) * i} stroke={COLORS.borderLight} strokeWidth={0.5} />)}
          {labels.map((label, i) => {
            const cx = bounds.left + i * groupW + groupW / 2
            const open = chart.series[0].values[i], high = chart.series[1].values[i], low = chart.series[2].values[i], close = chart.series[3].values[i]
            const bullish = close >= open
            const color = bullish ? "#3CB179" : "#D86C6C"
            const bodyTop = yFromValue(Math.max(open, close), bounds, minY, maxY)
            const bodyBot = yFromValue(Math.min(open, close), bounds, minY, maxY)
            return (
              <g key={`cs-${i}`}>
                <line x1={cx} y1={yFromValue(high, bounds, minY, maxY)} x2={cx} y2={yFromValue(low, bounds, minY, maxY)} stroke={color} strokeWidth={1} />
                <rect x={cx - candleW / 2} y={bodyTop} width={candleW} height={Math.max(1, bodyBot - bodyTop)} fill={color} fillOpacity={bullish ? 0.3 : 0.8} stroke={color} strokeWidth={1} rx={1} />
                {groupW > 30 && <text x={cx} y={height - 14} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textTertiary }}>{label}</text>}
              </g>
            )
          })}
        </>
      )
    }

    if (chart.type === "ohlc") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length < 4) return null
      const allVals = chart.series.flatMap((s) => s.values)
      const { min: minY, max: maxY } = valueRange(allVals)
      const groupW = bounds.width / labels.length
      const tickW = Math.max(3, groupW * 0.3)
      return (
        <>
          <line x1={bounds.left} y1={bounds.top} x2={bounds.left} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          <line x1={bounds.left} y1={bounds.top + bounds.height} x2={bounds.left + bounds.width} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          {labels.map((label, i) => {
            const cx = bounds.left + i * groupW + groupW / 2
            const open = chart.series[0].values[i], high = chart.series[1].values[i], low = chart.series[2].values[i], close = chart.series[3].values[i]
            const bullish = close >= open
            const color = bullish ? "#3CB179" : "#D86C6C"
            return (
              <g key={`ohlc-${i}`}>
                <line x1={cx} y1={yFromValue(high, bounds, minY, maxY)} x2={cx} y2={yFromValue(low, bounds, minY, maxY)} stroke={color} strokeWidth={1.5} />
                <line x1={cx - tickW} y1={yFromValue(open, bounds, minY, maxY)} x2={cx} y2={yFromValue(open, bounds, minY, maxY)} stroke={color} strokeWidth={1.5} />
                <line x1={cx} y1={yFromValue(close, bounds, minY, maxY)} x2={cx + tickW} y2={yFromValue(close, bounds, minY, maxY)} stroke={color} strokeWidth={1.5} />
                {groupW > 30 && <text x={cx} y={height - 14} textAnchor="middle" style={{ fontFamily: FONTS.sans, fontSize: "10px", fill: COLORS.textTertiary }}>{label}</text>}
              </g>
            )
          })}
        </>
      )
    }

    if (chart.type === "population_pyramid") {
      const labels = chart.labels ?? []
      if (!labels.length || chart.series.length < 2) return null
      const leftVals = chart.series[0]?.values ?? []
      const rightVals = chart.series[1]?.values ?? []
      if (!leftVals.length) return null
      const maxVal = Math.max(...leftVals, ...rightVals)
      const midX = bounds.left + bounds.width / 2
      const halfW = bounds.width / 2 - 30
      const rowH = Math.min(20, bounds.height / labels.length)
      const gap = Math.max(2, (bounds.height - rowH * labels.length) / Math.max(1, labels.length))
      return (
        <>
          <line x1={midX} y1={bounds.top} x2={midX} y2={bounds.top + bounds.height} stroke={COLORS.borderLight} />
          {labels.map((label, i) => {
            const y = bounds.top + i * (rowH + gap)
            const leftW = maxVal > 0 ? (leftVals[i] / maxVal) * halfW : 0
            const rightW = maxVal > 0 ? (rightVals[i] / maxVal) * halfW : 0
            return (
              <g key={`pp-${i}`}>
                <rect x={midX - leftW} y={y} width={Math.max(1, leftW)} height={rowH} fill={colors[0]} fillOpacity={0.8} rx={2} />
                <rect x={midX} y={y} width={Math.max(1, rightW)} height={rowH} fill={colors[1]} fillOpacity={0.8} rx={2} />
                <text x={midX} y={y + rowH / 2} textAnchor="middle" dominantBaseline="middle" style={{ fontFamily: FONTS.sans, fontSize: "9px", fill: COLORS.textPrimary, fontWeight: 500 }}>{label}</text>
              </g>
            )
          })}
        </>
      )
    }

    return null
  })()

  if (!graphSvg) return null

  return (
    <div style={{ overflowX: "auto", margin: variant === "card" ? "8px 0" : "10px 0" }}>
      {(onAnalyze || onConvertType) && variant !== "card" ? (
        <div style={{ marginBottom: "8px", display: "flex", justifyContent: "flex-end", gap: "8px", flexWrap: "wrap" }}>
          {isPendingConversion ? (
            <span
              style={{
                marginRight: "auto",
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "6px 10px",
                borderRadius: "999px",
                border: `1px solid ${COLORS.border}`,
                background: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                color: COLORS.textSecondary,
                fontFamily: FONTS.sans,
                fontSize: "12px",
                fontWeight: 500,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: "12px",
                  height: "12px",
                  borderRadius: "999px",
                  border: `2px solid ${COLORS.border}`,
                  borderTopColor: COLORS.accent,
                  animation: "spin 0.9s linear infinite",
                }}
              />
              {pendingLabel}
            </span>
          ) : null}
          {onAnalyze ? (
            <button
              type="button"
              onClick={onAnalyze}
              disabled={isPendingConversion}
              style={{
                fontFamily: FONTS.sans,
                fontSize: "12px",
                fontWeight: 500,
                padding: "6px 12px",
                borderRadius: "6px",
                border: `1px solid ${COLORS.border}`,
                background: "rgba(255,255,255,0.04)",
                color: COLORS.accent,
                cursor: isPendingConversion ? "not-allowed" : "pointer",
                opacity: isPendingConversion ? 0.55 : 1,
              }}
            >
              Analyze graph
            </button>
          ) : null}
          {onConvertType ? (
            <>
              {(["bar", "line", "pie"] as GraphType[])
                .filter((target) => target !== chart.type)
                .map((target) => (
                  <button
                    key={`to-${target}`}
                    type="button"
                    onClick={() => onConvertType(target)}
                    disabled={isPendingConversion}
                    style={{
                      fontFamily: FONTS.sans,
                      fontSize: "12px",
                      fontWeight: 500,
                      padding: "6px 12px",
                      borderRadius: "6px",
                      border: `1px solid ${COLORS.border}`,
                      background: "rgba(255,255,255,0.04)",
                      color: COLORS.textSecondary,
                      cursor: isPendingConversion ? "not-allowed" : "pointer",
                      opacity: isPendingConversion ? 0.55 : 1,
                    }}
                  >
                    {`To ${target}`}
                  </button>
                ))}
            </>
          ) : null}
        </div>
      ) : null}
      <div style={{ position: "relative" }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{
            width: "100%",
            height: `${height}px`,
            display: "block",
            border: `1px solid ${COLORS.border}`,
            borderRadius: "10px",
            background: COLORS.hover,
            opacity: isPendingConversion ? 0.72 : 1,
            transition: "opacity 0.18s ease",
          }}
        >
          {graphSvg}
        </svg>
        {isPendingConversion ? (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: "10px",
              background: isDark ? "rgba(12,14,18,0.22)" : "rgba(255,255,255,0.28)",
              backdropFilter: "blur(1.5px)",
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "flex-start",
              padding: "12px",
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                width: "180px",
                height: "10px",
                borderRadius: "999px",
                background: isDark
                  ? "linear-gradient(90deg, rgba(255,255,255,0.08) 18%, rgba(255,255,255,0.2) 50%, rgba(255,255,255,0.08) 82%)"
                  : "linear-gradient(90deg, rgba(0,0,0,0.05) 18%, rgba(0,0,0,0.14) 50%, rgba(0,0,0,0.05) 82%)",
                backgroundSize: "220% 100%",
                animation: "fpSkeletonShimmer 1.2s linear infinite",
                border: `1px solid ${COLORS.border}`,
              }}
            />
          </div>
        ) : null}
      </div>
      {legend({
        COLORS,
        labels: chart.type === "pie" || chart.type === "donut" ? (chart.labels ?? []) : seriesNames,
        colors: chart.type === "pie" || chart.type === "donut" ? pieColors : colors,
      })}
      <div style={{ marginTop: "4px", fontFamily: FONTS.sans, fontSize: styles.table.fontSize, color: COLORS.textDimmed }}>
        {formatGraphLabel(chart.type)} graph
      </div>
    </div>
  )
})
