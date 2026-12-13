import type { MapAreaModel, MapPointsModel, MapProps } from "./types";

/**
 * The models and props the map option builder's tests read: two regions
 * (min 10, max 30) and two coloured points (min 10, max 40), each standing
 * for a shape the widget would project from a fence.
 */
export const AREA_MODEL: MapAreaModel = {
  kind: "area",
  regions: [
    { id: "West", value: 10 },
    { id: "North", value: 30 },
  ],
  min: 10,
  max: 30,
};

export const POINTS_MODEL: MapPointsModel = {
  kind: "points",
  points: [
    { lon: -46.6, lat: -23.5, value: 40 },
    { lon: -74, lat: 40.7, value: 10 },
  ],
  min: 10,
  max: 40,
};

export const AREA_PROPS: MapProps = {
  data: "revenue",
  geojson: "data/world.geojson",
  id: "country",
  value: "revenue",
};

export const POINTS_PROPS: MapProps = {
  data: "orders",
  geojson: "data/world.geojson",
  lat: "lat",
  lon: "lon",
  value: "orders",
};
