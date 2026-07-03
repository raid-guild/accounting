"use client";

import { useState } from "react";
import { PieChart } from "lucide-react";

import { formatCurrency, formatPercent } from "@/lib/portfolio/formatters";

export type AssetAllocationChartRow = {
  color: string;
  name: string;
  percent: number;
  symbol: string;
  usdValue: number;
};

type TooltipState = {
  row: AssetAllocationChartRow;
  x: number;
  y: number;
};

function getPiePoint({
  angle,
  radius,
}: {
  angle: number;
  radius: number;
}) {
  const radians = ((angle - 90) * Math.PI) / 180;

  return {
    x: 100 + radius * Math.cos(radians),
    y: 100 + radius * Math.sin(radians),
  };
}

function formatCoordinate(value: number) {
  return Number(value.toFixed(6)).toString();
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getPieSlicePath({
  endAngle,
  startAngle,
}: {
  endAngle: number;
  startAngle: number;
}) {
  const start = getPiePoint({ angle: startAngle, radius: 92 });
  const end = getPiePoint({ angle: endAngle, radius: 92 });
  const largeArcFlag = endAngle - startAngle > 180 ? 1 : 0;

  return [
    "M 100 100",
    `L ${formatCoordinate(start.x)} ${formatCoordinate(start.y)}`,
    `A 92 92 0 ${largeArcFlag} 1 ${formatCoordinate(
      end.x,
    )} ${formatCoordinate(end.y)}`,
    "Z",
  ].join(" ");
}

function getAssetTooltip(row: AssetAllocationChartRow) {
  return `${row.symbol}: ${formatPercent(row.percent)}%, ${formatCurrency(
    row.usdValue,
  )}`;
}

function getTooltipPosition({
  endAngle,
  startAngle,
}: {
  endAngle: number;
  startAngle: number;
}) {
  const point = getPiePoint({
    angle: startAngle + (endAngle - startAngle) / 2,
    radius: 70,
  });

  return {
    x: clamp(point.x, 34, 166),
    y: clamp(point.y, 28, 172),
  };
}

export function AssetAllocationChart({
  rows,
}: {
  rows: AssetAllocationChartRow[];
}) {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const visibleRows = rows.filter((row) => row.usdValue > 0);
  const slices = visibleRows.reduce<{
    cursor: number;
    items: {
      endAngle: number;
      row: AssetAllocationChartRow;
      startAngle: number;
    }[];
  }>(
    (accumulator, row) => {
      const startAngle = accumulator.cursor;
      const endAngle = startAngle + row.percent * 3.6;

      return {
        cursor: endAngle,
        items: [...accumulator.items, { endAngle, row, startAngle }],
      };
    },
    { cursor: 0, items: [] },
  ).items;

  return (
    <section className="rounded-lg border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="type-label-sm text-muted-foreground">Asset Allocation</p>
          <h2 className="mt-1 text-xl font-semibold">Treasury mix</h2>
        </div>
        <PieChart className="size-5 text-primary" aria-hidden="true" />
      </div>

      <div className="mt-6 grid items-center gap-6 lg:grid-cols-[minmax(20rem,1fr)_minmax(0,1fr)]">
        <div className="relative mx-auto aspect-square w-full max-w-72 sm:max-w-80 xl:max-w-96">
          <svg
            className="size-full drop-shadow-sm"
            viewBox="0 0 200 200"
            role="img"
            aria-label="Pie chart of treasury asset allocation"
          >
            {visibleRows.length > 0 ? (
              slices.map(({ endAngle, row, startAngle }) => {
                const nextTooltip = getTooltipPosition({
                  endAngle,
                  startAngle,
                });
                const sharedProps = {
                  "aria-label": getAssetTooltip(row),
                  className:
                    "outline-none transition-opacity hover:opacity-80 focus-visible:opacity-80",
                  fill: row.color,
                  onBlur: () => setTooltip(null),
                  onFocus: () => setTooltip({ row, ...nextTooltip }),
                  onPointerEnter: () => setTooltip({ row, ...nextTooltip }),
                  onPointerLeave: () => setTooltip(null),
                  stroke: "var(--card)",
                  strokeWidth: 2,
                  tabIndex: 0,
                };

                if (row.percent >= 99.99) {
                  return (
                    <circle
                      key={row.symbol}
                      cx="100"
                      cy="100"
                      r="92"
                      {...sharedProps}
                    />
                  );
                }

                return (
                  <path
                    key={row.symbol}
                    d={getPieSlicePath({ endAngle, startAngle })}
                    {...sharedProps}
                  />
                );
              })
            ) : (
              <circle
                cx="100"
                cy="100"
                r="92"
                fill="var(--muted)"
                stroke="var(--border)"
                strokeWidth="2"
              >
                <title>No portfolio allocation available</title>
              </circle>
            )}
            <circle cx="100" cy="100" r="42" fill="var(--card)" />
          </svg>

          {tooltip ? (
            <div
              className="pointer-events-none absolute z-20 w-36 -translate-x-1/2 -translate-y-1/2 rounded-md border border-border bg-card px-3 py-2 text-center text-sm leading-tight text-foreground shadow-xl"
              style={{
                left: `${tooltip.x / 2}%`,
                top: `${tooltip.y / 2}%`,
              }}
            >
              <p className="font-semibold">{tooltip.row.symbol}</p>
              <p>{formatPercent(tooltip.row.percent)}%</p>
              <p>{formatCurrency(tooltip.row.usdValue)}</p>
            </div>
          ) : null}
        </div>

        <div className="grid gap-3">
          {visibleRows.length > 0 ? (
            visibleRows.map((row) => (
              <div
                key={row.symbol}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 text-sm"
              >
                <span
                  className="size-3 rounded-full"
                  style={{ backgroundColor: row.color }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate font-medium">{row.symbol}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {row.name}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold">{formatPercent(row.percent)}%</p>
                  <p className="text-xs text-muted-foreground">
                    {formatCurrency(row.usdValue)}
                  </p>
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              No allocation data yet.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
