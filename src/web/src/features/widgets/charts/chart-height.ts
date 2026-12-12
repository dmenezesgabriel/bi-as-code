/**
 * The host height a chart reserves when the author sets none — the engine
 * host, its non-success faces and the option builders that estimate the
 * plot all read one number.
 */
export const DEFAULT_CHART_HEIGHT = 300;

/**
 * The height a calendar reserves when the author sets none. A year is seven
 * day rows plus the month, day and year labels and the colour strip — about
 * 170 px — where the cartesian 300 px would leave a single year floating in
 * a card. `height` splits across the years a query returns, so an author
 * drawing two years sets roughly twice this.
 */
export const CALENDAR_DEFAULT_HEIGHT = 170;
