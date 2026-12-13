import { Children, isValidElement, type ReactNode } from "react";
import { ReferenceArea, ReferenceLine, ReferencePoint } from "./reference-tags";
import type {
  ChartReferenceSpec,
  ReferenceAreaProps,
  ReferenceLineProps,
  ReferencePointProps,
} from "./types";

const FOREIGN =
  "only accepts <ReferenceLine>, <ReferenceArea> or <ReferencePoint> children";
const LINE_RULE =
  "<ReferenceLine> needs exactly one of y, x, or all four of x1, y1, x2, y2";
const AREA_RULE =
  "<ReferenceArea> needs at least one of xMin, xMax, yMin, yMax";
const POINT_RULE = "<ReferencePoint> needs both x and y";

/** What the enclosing chart kind allows a reference to name. */
export interface CollectReferenceOptions {
  /** The chart draws a second value axis, so `axis="y2"` is meaningful. */
  readonly secondAxis?: boolean;
}

/**
 * Reads the reference carriers out of an MDX chart's children and validates
 * each into a spec the option builders draw. Whitespace text is skipped;
 * anything else is an author mistake and comes back as an `Error` the chart
 * renders in its own alert face. Zero children yields `[]`.
 *
 * @example
 * collectChartReferences(<><ReferenceLine y={1200} label="Plan" /></>)
 * // [{ kind: "line", y: 1200, label: "Plan" }]
 */
export function collectChartReferences(
  children: ReactNode,
  options: CollectReferenceOptions = {},
): ChartReferenceSpec[] | Error {
  const specs: ChartReferenceSpec[] = [];
  for (const child of nonBlankChildren(children)) {
    const spec = specOf(child, options);
    if (spec instanceof Error) return spec;
    specs.push(spec);
  }
  return specs;
}

/** One child's spec, or the misuse it reports. */
function specOf(
  child: unknown,
  options: CollectReferenceOptions,
): ChartReferenceSpec | Error {
  if (!isValidElement(child)) return new Error(FOREIGN);
  if (child.type === ReferenceLine) {
    return lineSpec(child.props as ReferenceLineProps, options);
  }
  if (child.type === ReferenceArea) {
    return areaSpec(child.props as ReferenceAreaProps);
  }
  if (child.type === ReferencePoint) {
    return pointSpec(child.props as ReferencePointProps);
  }
  return new Error(FOREIGN);
}

function lineSpec(
  props: ReferenceLineProps,
  options: CollectReferenceOptions,
): ChartReferenceSpec | Error {
  if (props.axis === "y2" && options.secondAxis !== true) {
    return new Error('<ReferenceLine axis="y2"> only draws on <ComboChart>');
  }
  const sloped = allSet([props.x1, props.y1, props.x2, props.y2]);
  const named = [isSet(props.y), isSet(props.x), sloped].filter(Boolean);
  if (named.length !== 1) return new Error(LINE_RULE);
  return compact({
    kind: "line" as const,
    source: props.data,
    x: props.x,
    y: props.y,
    x1: props.x1,
    y1: props.y1,
    x2: props.x2,
    y2: props.y2,
    label: props.label,
    fmt: props.fmt,
    color: props.color,
    style: props.style,
    axis: props.axis,
    hideValue: props.hideValue,
  });
}

function areaSpec(props: ReferenceAreaProps): ChartReferenceSpec | Error {
  const bounds = [props.xMin, props.xMax, props.yMin, props.yMax];
  if (!bounds.some(isSet)) return new Error(AREA_RULE);
  return compact({
    kind: "area" as const,
    source: props.data,
    xMin: props.xMin,
    xMax: props.xMax,
    yMin: props.yMin,
    yMax: props.yMax,
    label: props.label,
    color: props.color,
  });
}

function pointSpec(props: ReferencePointProps): ChartReferenceSpec | Error {
  if (!isSet(props.x) || !isSet(props.y)) return new Error(POINT_RULE);
  return compact({
    kind: "point" as const,
    source: props.data,
    x: props.x,
    y: props.y,
    label: props.label,
    color: props.color,
  });
}

function nonBlankChildren(children: ReactNode): readonly unknown[] {
  return Children.toArray(children).filter(
    (child) => typeof child !== "string" || child.trim() !== "",
  );
}

function isSet(value: unknown): boolean {
  return value !== undefined && value !== null;
}

function allSet(values: readonly unknown[]): boolean {
  return values.every(isSet);
}

/** Drops the props the author left unset, so a spec carries only its choices. */
function compact<T extends object>(spec: T): T {
  return Object.fromEntries(
    Object.entries(spec).filter(([, value]) => value !== undefined),
  ) as T;
}
