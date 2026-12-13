import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { ChartFigure } from "./chart-heading";
import { DEFAULT_CHART_HEIGHT } from "./chart-height";
import { chartFrameProps } from "./frame-props";
import type { RegisteredMap } from "./map-geojson";
import { ChartError, ChartLoading } from "./states";
import { toMapArea } from "./to-map-area";
import { toMapOption } from "./to-map-option";
import { toMapPoints } from "./to-map-points";
import type { MapProps } from "./types";
import { useChartTokens } from "./use-chart-tokens";
import { useMapSource } from "./use-map-source";

/**
 * The layer one `<Map>` draws, read off its bindings: regions when it names
 * an `id` and a `value`, points when it names `lat` and `lon`. Both is a
 * mistake (one tag, one layer) and neither is a mistake too — each says what
 * the tag is missing instead of drawing an empty box.
 */
type MapLayer =
  | { readonly kind: "area"; readonly id: string; readonly value: string }
  | { readonly kind: "points"; readonly lat: string; readonly lon: string }
  | { readonly kind: "misuse"; readonly message: string };

/**
 * The `<Map>` MDX widget: a choropleth or a point layer over a GeoJSON
 * document the page names by `geojson` — its shapes are a project file
 * (`data/…`), not a built-in geography. Which layer is drawn is the bindings:
 * `id` + `value` fill each region a shape names, `lat` + `lon` place a dot per
 * row (with an optional `value` colouring it). Both layers read the page's
 * query registry — no query of their own — so `filters` narrows what draws
 * and a filtered-empty fence keeps the empty face at the map's height.
 * A document that cannot be read, a binding that names no layer, and a column
 * the rows do not return each show their face in the map's place, naming the
 * file, the binding or the column.
 *
 * @example
 * <Map data="revenue_by_country" geojson="data/world-countries.geojson" id="country" value="revenue" />
 */
export function MapWidget(props: MapProps): ReactElement {
  const height = props.height ?? DEFAULT_CHART_HEIGHT;
  const layer = readLayer(props);
  const { map, error, loading } = useMapSource(
    props.geojson,
    props.feature ?? "name",
    props.loader,
  );
  if (layer.kind === "misuse") return face(props, height, layer.message);
  if (loading) {
    return (
      <ChartFigure title={props.title} subtitle={props.subtitle}>
        <ChartLoading height={height} />
      </ChartFigure>
    );
  }
  if (error !== undefined || map === undefined) {
    return (
      <ChartFigure title={props.title} subtitle={props.subtitle}>
        <ChartError
          name={props.geojson}
          message={error ?? "did not load"}
          height={height}
        />
      </ChartFigure>
    );
  }
  return layer.kind === "area" ? (
    <AreaMap {...props} {...layer} map={map} height={height} />
  ) : (
    <PointMap {...props} {...layer} map={map} height={height} />
  );
}

/** The misuse face, titled like the drawn map would be. */
function face(props: MapProps, height: number, message: string): ReactElement {
  return (
    <ChartFigure title={props.title} subtitle={props.subtitle}>
      <ChartError name="Map" message={message} height={height} />
    </ChartFigure>
  );
}

/** The choropleth: each matched row fills the shape the document names. */
function AreaMap({
  id,
  value,
  map,
  height,
  ...props
}: MapProps & {
  readonly id: string;
  readonly value: string;
  readonly map: RegisteredMap;
  readonly height: number;
}): ReactElement {
  const tokens = useChartTokens();
  const shape = map;
  // The tag's props, with the two bindings this layer read put back: the
  // aria description and the tooltip names both columns.
  const tag: MapProps = { ...props, id, value };
  return (
    <BoundChart
      {...chartFrameProps({ ...tag, height })}
      renderer={tag.renderer}
      regionField={tag.select === "crossfilter" ? id : undefined}
      model={(rows) => toMapArea(rows, { id, value }, shape.featureNames)}
      isEmpty={(model) => model.regions.length === 0}
      option={(model) => toMapOption(model, shape.name, tag, tokens)}
    />
  );
}

/** The point layer: one dot per row at its coordinate. */
function PointMap({
  lat,
  lon,
  map,
  height,
  ...props
}: MapProps & {
  readonly lat: string;
  readonly lon: string;
  readonly map: RegisteredMap;
  readonly height: number;
}): ReactElement {
  const tokens = useChartTokens();
  const shape = map;
  const tag: MapProps = { ...props, lat, lon };
  return (
    <BoundChart
      {...chartFrameProps({ ...tag, height })}
      renderer={tag.renderer}
      model={(rows) =>
        toMapPoints(rows, {
          lat,
          lon,
          ...(tag.value === undefined ? {} : { value: tag.value }),
        })
      }
      isEmpty={(model) => model.points.length === 0}
      option={(model) => toMapOption(model, shape.name, tag, tokens)}
    />
  );
}

/**
 * The layer the tag's bindings describe. A choropleth row needs both the id
 * and the measure it colours; a point needs both coordinates; naming one of a
 * pair says which half is missing rather than drawing nothing.
 */
function readLayer(props: MapProps): MapLayer {
  const area = props.id !== undefined && props.value !== undefined;
  const points = props.lat !== undefined && props.lon !== undefined;
  if (area && points) {
    return {
      kind: "misuse",
      message:
        "binds both a choropleth (id, value) and a point layer (lat, lon) — one <Map> draws one layer",
    };
  }
  if (area) return { kind: "area", id: props.id!, value: props.value! };
  if (points) return { kind: "points", lat: props.lat!, lon: props.lon! };
  return { kind: "misuse", message: missingHalf(props) };
}

/** What a half-bound tag is missing, named with the value the author wrote. */
function missingHalf(props: MapProps): string {
  if (props.id !== undefined) {
    return `id "${props.id}" needs value: the column that colours each region`;
  }
  if (props.lat !== undefined) {
    return `lat "${props.lat}" needs lon: the coordinate columns come as a pair`;
  }
  if (props.lon !== undefined) {
    return `lon "${props.lon}" needs lat: the coordinate columns come as a pair`;
  }
  return "names no layer — set id and value for regions, or lat and lon for points";
}
