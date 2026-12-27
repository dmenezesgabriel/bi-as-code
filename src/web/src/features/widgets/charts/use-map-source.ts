import * as echarts from "echarts/core";
import { useEffect, useState } from "react";
import { loadChartFeatures } from "./chart-registration";
import {
  MapSourceError,
  mapDocumentUrl,
  parseMapGeoJson,
  type MapLoader,
  type RegisteredMap,
} from "./map-geojson";

/**
 * The documents a page has already read, by source and feature. A map and a
 * filter-drawn second copy of the same map share one read; a failed read is
 * never cached, so a remount retries.
 */
const READ = new Map<string, RegisteredMap>();

/**
 * Reads a shape document over HTTP and parses it, keyed by the page's
 * project-relative path. The only place a map touches the network: a missing
 * file, a non-200 answer and a broken document each come back as a
 * `MapSourceError` naming the source and the reason the page can show. It is
 * the hook's default; a story or a test hands its own `MapLoader` instead.
 *
 * @example
 * useMapSource("data/world.geojson", "name");
 * // { source: "data/world.geojson", featureNames: Set { "Brazil", … }, … }
 */
const loadMapGeoJson: MapLoader = async (source, feature) => {
  const response = await fetch(mapDocumentUrl(source));
  if (!response.ok) {
    throw new MapSourceError(source, `answered HTTP ${response.status}`);
  }
  return parseMapGeoJson(await response.text(), source, feature);
};

/** The three faces a shape document has: loading, read, or refused. */
export interface MapSourceState {
  readonly map?: RegisteredMap;
  readonly error?: string;
  /** True until the document (a cached one included) is in hand. */
  readonly loading: boolean;
}

/**
 * The shape document `source` names, registered with echarts under its own
 * name so both map shapes can reference it. A document read once is reused
 * for the rest of the page's life, and the widget draws its loading face
 * until it lands — a map without shapes has nothing to paint. Registration
 * happens here rather than in the option builder: the option stays pure, and
 * a repaint never re-registers.
 *
 * @example
 * const { map, error, loading } = useMapSource("data/world.geojson", "name");
 */
export function useMapSource(
  source: string,
  feature: string,
  loader: MapLoader = loadMapGeoJson,
): MapSourceState {
  const key = `${source}::${feature}`;
  const [state, setState] = useState<MapSourceState>(() => initial(key));
  useEffect(() => {
    const ready = READ.get(key);
    if (ready !== undefined) {
      setState({ map: ready, loading: false });
      return;
    }
    let live = true;
    setState({ loading: true });
    void (async () => {
      try {
        const map = await loader(source, feature);
        await loadChartFeatures(["map"]);
        READ.set(key, map);
        registerShapes(map);
        if (live) setState({ map, loading: false });
      } catch (error: unknown) {
        if (live) setState({ loading: false, error: detailOf(error) });
      }
    })();
    return () => {
      live = false;
    };
  }, [key, source, feature, loader]);
  return state;
}

function initial(key: string): MapSourceState {
  const ready = READ.get(key);
  return ready === undefined
    ? { loading: true }
    : { map: ready, loading: false };
}

/**
 * Registers the document's shapes under the source's own name. `registerMap`
 * takes a GeoJSON document whose `properties.name` echarts parses; a page
 * joining on another property passes `nameProperty` in the series instead,
 * so the document is registered once and read two ways.
 */
function registerShapes(map: RegisteredMap): void {
  echarts.registerMap(map.name, map.document as never);
}

/** The reason a read failed, without repeating the source the face names. */
function detailOf(error: unknown): string {
  if (error instanceof MapSourceError) return error.detail;
  return error instanceof Error ? error.message : String(error);
}
