# ADR-0043 — Reference marks draw as silent overlay series and widen the axis that holds them

Status: accepted
Date: 2026-12-12

## Context

A chart's annotation — a target line, a highlighted band, a marked point — is not a row of data. It has no tooltip value, must not be selectable, must not narrow a cross-filter when a reader drags across it, and must not appear as a legend item a toggle could predicate. Drawing one as an extra data series would give it all four behaviours by accident.

ECharts offers `markLine`, `markArea` and `markPoint` on any cartesian series. Two placements are possible: attach the mark to an existing data series, or declare a dataless series that carries only the mark. The first depends on which data series exists and which axis it reads — a combo chart with a measure on the right axis needs the mark on that axis, and a chart whose series list changes shape (`series` split, stacked/100%) moves the host. The second keeps the annotation independent of the data: one silent `line` series with `data: []` and the mark.

A mark's coordinates are filtered against the axis extent: `MarkLineView` applies `containData`, so a target above every plotted value does not draw at all. An author who writes a stretch target would see nothing and have no error to read.

## Decision drivers

- An annotation must never participate in data interactions: no tooltip row, no legend item, no click or brush selection.
- A reference must draw regardless of how many data series the chart has, or which axis they read.
- A target outside the data's range is a normal thing to write and must be visible, not silently dropped.
- The label must stay inside the plot at the axis's top and must not rotate on a vertical line.
- One mechanism for every cartesian chart here (line, bar, area, combo, scatter), not per-kind code.

## Options considered

| Option                                                     | Pro                                                                         | Con                                                                                                                       |
| ---------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| A `markLine` on the first data series                      | No extra series; the legend is untouched                                    | Couples the mark to series order and axis; a combo's `y2` mark needs a measure on that axis; a dataless chart has no host |
| A dataless silent overlay series per mark                  | Independent of the data; one axis index picks the right axis; one mechanism | Adds a series to `getOption()`; echarts would collect it into the legend unless the legend's `data` is pinned             |
| Data-space annotations drawn as a custom echarts graphic   | No series at all                                                            | Reimplements coordinate conversion, labels, clipping and theming; the engine already owns all four                        |
| Fake a data point at the reference value to widen the axis | Reuses the axis' own extent logic                                           | Puts a non-datum into the series data: it enters tooltips, labels and any export, and lies about the query                |

## Decision

A reference mark is one silent, dataless `line` series carrying `markLine`, `markArea` or `markPoint`, appended after the data series. The overlay is `silent: true`, its mark animates nothing and disables emphasis, so no pointer gesture reaches it. A `y2` mark sets `yAxisIndex: 1`.

The chart's legend is pinned to the data series' names whenever overlays exist (`chartChromeOption`'s third argument), so a mark never becomes a legend item.

An axis changes only when a mark falls outside the data's extent: `referenceValueExtent`/`referenceXExtent` return no bound for an inside mark, so the axis echarts computed is left untouched — same ticks, same ends, same baseline. An outside mark moves that end to the next round tick, one whose step is 1, 2, 3 or 5 times a power of ten, so the top label is never an odd figure such as a raw data maximum. A value axis widens over numbers, a time axis over parsed dates (exactly on the day), and a category axis over nothing — a category absent from the ordinal domain has no pixel. Replacing the axis extent with raw extremes was the first attempt and is recorded below as the reason for the round-step rule.

The label sits under the line's end (`insideEndBottom`) and is never rotated (`rotate: 0`): a target at the axis's top would clip a label placed above it, and a vertical line would otherwise read sideways. The label's text is `label (value)`, the value alone with no label, and the label alone under `hideValue`; it formats through the tag's `fmt` or the axis's own format and range, so it shares the ticks' unit.

## Consequences

- `getOption().series` carries one extra dataless series per mark; readers that count series (tests, export helpers) must account for the overlays, and e2e assertions read them with partial matching because echarts normalises mark entries with empty `label`/`emphasis` objects.
- A chart whose fence returns no rows still shows its empty face; references on an empty fence do not draw, consistent with every chart here.
- A category `x` outside the data's domain draws nothing; the value and time axes cover the common out-of-range case.
- The overlay's ink is the theme's muted foreground, its line dashed by default, so it reads as an annotation rather than as another measure in both modes.
- An inside mark changes nothing about the axis; an outside one can move an end (and only that end) to a round step, so a chart with a target never loses its baseline or gains colliding tick labels.
- Adding a new mark kind extends `referenceOverlay`'s tagged switch and its tag carrier; the option builders consume the overlay unchanged.
