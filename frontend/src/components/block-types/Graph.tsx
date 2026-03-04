"use client"

import React from "react"
import { FONTS } from "@/lib/constants"
import { getVariantStyles } from "./variantStyles"
import type { BlockVariant } from "@/types/block-types"
import type { ThemeColors } from "@/context/ThemeContext"
import type { ParsedGraph } from "@/lib/graphFromTable"

type GraphBlockProps = {
  chart: ParsedGraph
  variant?: BlockVariant
  COLORS: ThemeColors
  onAnalyze?: () => void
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
}: GraphBlockProps) {
  const styles = getVariantStyles(COLORS)[variant]
  const width = 720
  const height = getGraphHeight(variant)
  const bounds: PlotBounds = { left: 60, top: 16, width: width - 90, height: height - 60 }

  const seriesNames = chart.series.map((s) => s.name || "Series")
  const colors = buildPalette(COLORS.accent, chart.series.length)
  const pieColors = buildPalette(COLORS.accent, chart.labels?.length ?? 0)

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

    // Placeholder for graph types not yet fully rendered
    // histogram, box_plot, treemap, sunburst, radar, word_cloud, density_plot,
    // violin_plot, error_bars, bullet_graph, candlestick, ohlc, population_pyramid
    const labels = chart.labels ?? []
    return (
      <>
        <text
          x={width / 2}
          y={height / 2 - 10}
          textAnchor="middle"
          style={{ fontFamily: FONTS.mono, fontSize: "11px", fill: COLORS.textTertiary, textTransform: "uppercase", letterSpacing: "0.08em" }}
        >
          {formatGraphLabel(chart.type)}
        </text>
        <text
          x={width / 2}
          y={height / 2 + 14}
          textAnchor="middle"
          style={{ fontFamily: FONTS.sans, fontSize: "13px", fill: COLORS.textSecondary }}
        >
          {labels.length} labels, {chart.series.length} series
        </text>
      </>
    )
  })()

  if (!graphSvg) return null

  return (
    <div style={{ overflowX: "auto", margin: variant === "card" ? "8px 0" : "10px 0" }}>
      {onAnalyze && variant !== "card" ? (
        <div style={{ marginBottom: "8px", display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={onAnalyze}
            style={{
              fontFamily: FONTS.sans,
              fontSize: "12px",
              fontWeight: 500,
              padding: "6px 12px",
              borderRadius: "6px",
              border: `1px solid ${COLORS.border}`,
              background: "rgba(255,255,255,0.04)",
              color: COLORS.accent,
              cursor: "pointer",
            }}
          >
            Analyze table
          </button>
        </div>
      ) : null}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          width: "100%",
          height: `${height}px`,
          display: "block",
          border: `1px solid ${COLORS.border}`,
          borderRadius: "10px",
          background: COLORS.hover,
        }}
      >
        {graphSvg}
      </svg>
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
