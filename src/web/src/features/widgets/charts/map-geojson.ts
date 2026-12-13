/**
 * The shape half of a map: reading a GeoJSON `FeatureCollection` from a
 * project file, naming the features a choropleth's rows may match, and
 * resolving the file's URL under the deployment's base. Everything here is
 * pure — the fetch lives in `use-map-source.ts`, and echarts registration is
 * the widget's, so a failure always surfaces as a typed error rather than a
 * crashed page.
 */

/** One feature as a map reads it: a property bag and any geometry. */
export interface MapFeature {
  readonly type?: string;
  readonly properties?: Record<string, unknown> | null;
  readonly geometry?: unknown;
}

/** The `FeatureCollection` subset a map draws. */
export interface MapFeatureCollection {
  readonly type: "FeatureCollection";
  readonly features: readonly MapFeature[];
}

/**
 * One parsed shape document: the collection, the URL it came from, the name
 * echarts registers it under (the source itself — two files never collide),
 * and the feature names the `feature` property holds.
 */
export interface RegisteredMap {
  readonly source: string;
  readonly name: string;
  readonly document: MapFeatureCollection;
  readonly featureNames: ReadonlySet<string>;
}

/**
 * Loads and parses the shape document `source` names, naming its features by
 * `feature`. The widget's only network seam — stories and unit tests pass a
 * fake so no test needs a server.
 */
export type MapLoader = (
  source: string,
  feature: string,
) => Promise<RegisteredMap>;

/**
 * A shape document a map cannot draw, named by its source: unreadable JSON,
 * not a `FeatureCollection`, no features, or no feature carrying the
 * property the page joins on.
 */
export class MapSourceError extends Error {
  readonly source: string;
  /** What is wrong with the document, without the source the face names. */
  readonly detail: string;

  constructor(source: string, detail: string) {
    super(`${source}: ${detail}`);
    this.name = "MapSourceError";
    this.source = source;
    this.detail = detail;
  }
}

/**
 * The document's URL: `source` is project-relative (`data/world.geojson`),
 * resolved under the deployment's base so `biac dev`, `biac preview` and a
 * built site under a sub-path all read one spelling. The result is an
 * origin-rooted path rather than an absolute URL — `fetch` resolves it
 * against the document, and no caller needs an origin to spell it.
 *
 * @example
 * mapDocumentUrl("data/world.geojson", "/sales/"); // "/sales/data/world.geojson"
 */
export function mapDocumentUrl(
  source: string,
  base: string = import.meta.env.BASE_URL,
): string {
  const rooted = base.endsWith("/") ? base : `${base}/`;
  return `${rooted}${source.replace(/^\/+/, "")}`;
}

/**
 * Reads a GeoJSON text into a `RegisteredMap`: every feature whose
 * `properties[feature]` is a non-empty string or number names a region, and a
 * feature without it draws nothing (a continent outline beside a country
 * choropleth). Nothing names a region when the property is on no feature —
 * that is the page's mistake, reported with the properties the file does
 * carry.
 *
 * @example
 * parseMapGeoJson('{"type":"FeatureCollection","features":[…]}', "data/w.geojson", "name")
 * // { name: "data/w.geojson", featureNames: Set { "West", "North" }, … }
 */
export function parseMapGeoJson(
  text: string,
  source: string,
  feature: string,
): RegisteredMap {
  const document = readCollection(text, source);
  return {
    source,
    name: source,
    document,
    featureNames: featureNamesOf(document, feature, source),
  };
}

/** The parsed `FeatureCollection`, or the reason this text is not one. */
function readCollection(text: string, source: string): MapFeatureCollection {
  const parsed = parseJson(text, source);
  if (!isRecord(parsed)) {
    throw new MapSourceError(source, "is not a GeoJSON object");
  }
  if (parsed.type !== "FeatureCollection") {
    throw new MapSourceError(
      source,
      `is not a FeatureCollection (type: ${JSON.stringify(parsed.type)})`,
    );
  }
  const features = parsed.features;
  if (!Array.isArray(features) || features.length === 0) {
    throw new MapSourceError(source, "has no features");
  }
  return { type: "FeatureCollection", features: features as MapFeature[] };
}

function parseJson(text: string, source: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new MapSourceError(source, `is not valid JSON (${detail})`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The feature names the `feature` property holds. A cell that is neither a
 * string nor a number — a null, an object, an empty string — names no
 * region, so the feature simply never matches.
 */
function featureNamesOf(
  document: MapFeatureCollection,
  feature: string,
  source: string,
): ReadonlySet<string> {
  const names = new Set<string>();
  for (const item of document.features) {
    const name = featureCell(item, feature);
    if (name !== null) names.add(name);
  }
  if (names.size === 0) {
    throw new MapSourceError(
      source,
      `has no feature with a "${feature}" property — its properties: ${availableProperties(document)}`,
    );
  }
  return names;
}

function featureCell(item: MapFeature, feature: string): string | null {
  const properties = item.properties;
  if (properties === undefined || properties === null) return null;
  const cell = properties[feature];
  if (typeof cell === "number") return String(cell);
  if (typeof cell !== "string" || cell === "") return null;
  return cell;
}

/** The first feature's property names, so a miss can list what the file carries. */
function availableProperties(document: MapFeatureCollection): string {
  const properties = document.features[0]?.properties ?? {};
  const keys = Object.keys(properties);
  return keys.length === 0 ? "(none)" : keys.join(", ");
}
