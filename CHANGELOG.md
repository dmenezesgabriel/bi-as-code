# Changelog

## [0.24.3](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.24.2...v0.24.3) (2027-01-02)


### Bug Fixes

* **charts:** ignore series types named after Object prototype members ([fdd07a1](https://github.com/dmenezesgabriel/bi-as-code/commit/fdd07a1cace908efbce62f612022536c5a933c1c))
* **dev:** advertise the dev server only once its dependencies are optimized ([bc05378](https://github.com/dmenezesgabriel/bi-as-code/commit/bc053785258d6102cd6b9a286c9ecfc845dc833e))
* **dev:** notice a translations.yaml created after the dev server starts ([f297b01](https://github.com/dmenezesgabriel/bi-as-code/commit/f297b01dcf5a94d74b2d4e2e499a811eaaeb0931))
* **dev:** refresh the page after a data write the watcher's throttle drops ([f297b01](https://github.com/dmenezesgabriel/bi-as-code/commit/f297b01dcf5a94d74b2d4e2e499a811eaaeb0931))
* **engine:** resolve catalog queries only by canonical name ([#129](https://github.com/dmenezesgabriel/bi-as-code/issues/129)) ([5467a29](https://github.com/dmenezesgabriel/bi-as-code/commit/5467a29963d9b575d5a074f274ee258ded97bec6))
* **mcp:** give open_page and reload_page the page's work deadline ([f297b01](https://github.com/dmenezesgabriel/bi-as-code/commit/f297b01dcf5a94d74b2d4e2e499a811eaaeb0931))
* **mcp:** one work deadline for every page-control call ([bc05378](https://github.com/dmenezesgabriel/bi-as-code/commit/bc053785258d6102cd6b9a286c9ecfc845dc833e))
* **storybook:** pre-bundle every package the stories reach ([d169ad6](https://github.com/dmenezesgabriel/bi-as-code/commit/d169ad6bc57779ffc88ecd20473764bbf8d4419e))

## [0.24.2](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.24.1...v0.24.2) (2026-12-27)


### Performance Improvements

* **charts:** register chart families and SVG only on demand ([a93ec5e](https://github.com/dmenezesgabriel/bi-as-code/commit/a93ec5e5fb1cb7242926454fb78a2a6a7a7322fb))
* **dev:** cache the DuckDB worker script in dev ([77054df](https://github.com/dmenezesgabriel/bi-as-code/commit/77054df1af8c51676ac9cdcdafef9cee637124ba))
* **dev:** reuse page scans across saves ([77054df](https://github.com/dmenezesgabriel/bi-as-code/commit/77054df1af8c51676ac9cdcdafef9cee637124ba))
* **serve:** compress static responses with brotli or gzip ([a93ec5e](https://github.com/dmenezesgabriel/bi-as-code/commit/a93ec5e5fb1cb7242926454fb78a2a6a7a7322fb))
* **web:** load Arrow lazily for run-query results ([77054df](https://github.com/dmenezesgabriel/bi-as-code/commit/77054df1af8c51676ac9cdcdafef9cee637124ba))

## [0.24.1](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.24.0...v0.24.1) (2026-12-27)


### Performance Improvements

* **build:** compile each page once and share widget metadata ([97f7ca3](https://github.com/dmenezesgabriel/bi-as-code/commit/97f7ca321f8065c1ae73abd75ac3a7cd1c0accf1))
* **build:** slim widget modules and reuse emitted engine assets ([97f7ca3](https://github.com/dmenezesgabriel/bi-as-code/commit/97f7ca321f8065c1ae73abd75ac3a7cd1c0accf1))
* **charts:** cache chart tokens per theme and skip same-size refits ([97f7ca3](https://github.com/dmenezesgabriel/bi-as-code/commit/97f7ca321f8065c1ae73abd75ac3a7cd1c0accf1))
* **crossfilter:** bin histograms in sql on first load, dedupe blocks ([97f7ca3](https://github.com/dmenezesgabriel/bi-as-code/commit/97f7ca321f8065c1ae73abd75ac3a7cd1c0accf1))
* **dev:** reuse compiled pages and search prose across saves ([97f7ca3](https://github.com/dmenezesgabriel/bi-as-code/commit/97f7ca321f8065c1ae73abd75ac3a7cd1c0accf1))
* **dev:** serve wasm and prebundled deps with an immutable cache header ([97f7ca3](https://github.com/dmenezesgabriel/bi-as-code/commit/97f7ca321f8065c1ae73abd75ac3a7cd1c0accf1))
* **web:** load duckdb and chart widgets only on pages that use them ([97f7ca3](https://github.com/dmenezesgabriel/bi-as-code/commit/97f7ca321f8065c1ae73abd75ac3a7cd1c0accf1))
* **web:** register only the sql tables each page uses ([97f7ca3](https://github.com/dmenezesgabriel/bi-as-code/commit/97f7ca321f8065c1ae73abd75ac3a7cd1c0accf1))

## [0.24.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.23.0...v0.24.0) (2026-12-24)


### Features

* **engine:** fail the compile on a data={name} that names no query ([045cb57](https://github.com/dmenezesgabriel/bi-as-code/commit/045cb57ee54a3bd5df7d4214b8b4b5db28251d99))
* **engine:** resolve data={name} like the string form of a data ref ([045cb57](https://github.com/dmenezesgabriel/bi-as-code/commit/045cb57ee54a3bd5df7d4214b8b4b5db28251d99))
* **pages:** add an example page naming one query three ways ([045cb57](https://github.com/dmenezesgabriel/bi-as-code/commit/045cb57ee54a3bd5df7d4214b8b4b5db28251d99))

## [0.23.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.22.0...v0.23.0) (2026-12-23)


### ⚠ BREAKING CHANGES

* **engine:** fail the compile on an unknown PascalCase page tag
* **engine:** reserve "@" and ":" in a page's own sql fence names

### Features

* **engine:** check a component call site against its declaration ([1400ac1](https://github.com/dmenezesgabriel/bi-as-code/commit/1400ac1229749c5a957c74b00715e6401747ffb0))
* **engine:** discover project components in components/ ([1400ac1](https://github.com/dmenezesgabriel/bi-as-code/commit/1400ac1229749c5a957c74b00715e6401747ffb0))
* **engine:** expand a project component at its call site ([1400ac1](https://github.com/dmenezesgabriel/bi-as-code/commit/1400ac1229749c5a957c74b00715e6401747ffb0))
* **engine:** fail the compile on an unknown PascalCase page tag ([1400ac1](https://github.com/dmenezesgabriel/bi-as-code/commit/1400ac1229749c5a957c74b00715e6401747ffb0))
* **engine:** hot-update and build a page that calls a component ([1400ac1](https://github.com/dmenezesgabriel/bi-as-code/commit/1400ac1229749c5a957c74b00715e6401747ffb0))
* **engine:** list and read a project's components from the dev MCP ([1400ac1](https://github.com/dmenezesgabriel/bi-as-code/commit/1400ac1229749c5a957c74b00715e6401747ffb0))
* **engine:** reserve "@" and ":" in a page's own sql fence names ([1400ac1](https://github.com/dmenezesgabriel/bi-as-code/commit/1400ac1229749c5a957c74b00715e6401747ffb0))


### Bug Fixes

* **engine:** keep substituted values exact inside SQL literals ([1400ac1](https://github.com/dmenezesgabriel/bi-as-code/commit/1400ac1229749c5a957c74b00715e6401747ffb0))

## [0.22.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.21.0...v0.22.0) (2026-12-22)


### Features

* **web:** add a dev-only query console with MCP and WebMCP tools ([#95](https://github.com/dmenezesgabriel/bi-as-code/issues/95)) ([29134e9](https://github.com/dmenezesgabriel/bi-as-code/commit/29134e9065bd6696c47dabea8f45e0f29937faef))

## [0.21.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.20.0...v0.21.0) (2026-12-21)


### Features

* **web:** add a dimension grid that slices a query by its dimensions ([#91](https://github.com/dmenezesgabriel/bi-as-code/issues/91)) ([d778527](https://github.com/dmenezesgabriel/bi-as-code/commit/d778527164094e71a6067dfd715e1b8a7f0f3598))
* **web:** add DimensionGrid to group a query by its dimensions ([d778527](https://github.com/dmenezesgabriel/bi-as-code/commit/d778527164094e71a6067dfd715e1b8a7f0f3598))
* **web:** keep a grid's picks in one URL parameter ([d778527](https://github.com/dmenezesgabriel/bi-as-code/commit/d778527164094e71a6067dfd715e1b8a7f0f3598))
* **web:** narrow every widget that names a grid from its picks ([d778527](https://github.com/dmenezesgabriel/bi-as-code/commit/d778527164094e71a6067dfd715e1b8a7f0f3598))

## [0.20.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.19.0...v0.20.0) (2026-12-20)


### Features

* **pages:** add PageBreak and PrintGroup to shape the printed page ([48ea9e1](https://github.com/dmenezesgabriel/bi-as-code/commit/48ea9e1f94e2e93d581c9e6b06151e786e207c7a))
* **web:** fit every chart to the paper width when printing ([48ea9e1](https://github.com/dmenezesgabriel/bi-as-code/commit/48ea9e1f94e2e93d581c9e6b06151e786e207c7a))
* **web:** hide the sidebar, header and controls on the printed page ([48ea9e1](https://github.com/dmenezesgabriel/bi-as-code/commit/48ea9e1f94e2e93d581c9e6b06151e786e207c7a))
* **web:** print a page or save it as a PDF as a clean report ([#88](https://github.com/dmenezesgabriel/bi-as-code/issues/88)) ([48ea9e1](https://github.com/dmenezesgabriel/bi-as-code/commit/48ea9e1f94e2e93d581c9e6b06151e786e207c7a))
* **web:** print every tab and disclosure open, under its own title ([48ea9e1](https://github.com/dmenezesgabriel/bi-as-code/commit/48ea9e1f94e2e93d581c9e6b06151e786e207c7a))
* **web:** print every table row, with the header row on each sheet ([48ea9e1](https://github.com/dmenezesgabriel/bi-as-code/commit/48ea9e1f94e2e93d581c9e6b06151e786e207c7a))
* **web:** print in the light theme whatever the reader's theme ([48ea9e1](https://github.com/dmenezesgabriel/bi-as-code/commit/48ea9e1f94e2e93d581c9e6b06151e786e207c7a))
* **web:** print the active filters as one line of text ([48ea9e1](https://github.com/dmenezesgabriel/bi-as-code/commit/48ea9e1f94e2e93d581c9e6b06151e786e207c7a))

## [0.19.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.18.0...v0.19.0) (2026-12-19)


### ⚠ BREAKING CHANGES

* **pkg:** move the DuckDB extensions into the opt-in @biac/duckdb-extensions package ([#86](https://github.com/dmenezesgabriel/bi-as-code/issues/86))

### Features

* **engine:** serve DuckDB extensions same-origin only when installed ([23d681c](https://github.com/dmenezesgabriel/bi-as-code/commit/23d681ccfc35ad4883433c8e60ed4a9cffd52755))
* **pkg:** move the DuckDB extensions into the opt-in @biac/duckdb-extensions package ([#86](https://github.com/dmenezesgabriel/bi-as-code/issues/86)) ([23d681c](https://github.com/dmenezesgabriel/bi-as-code/commit/23d681ccfc35ad4883433c8e60ed4a9cffd52755))


### Performance Improvements

* **pkg:** shrink the @biac/cli tarball from 2.63 MB to 727 KB ([23d681c](https://github.com/dmenezesgabriel/bi-as-code/commit/23d681ccfc35ad4883433c8e60ed4a9cffd52755))

## [0.18.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.17.0...v0.18.0) (2026-12-19)


### Features

* **web:** register every page control as a WebMCP tool ([#84](https://github.com/dmenezesgabriel/bi-as-code/issues/84)) ([ba836bc](https://github.com/dmenezesgabriel/bi-as-code/commit/ba836bc7ce77cf9b655b197dca5acd1a2a9d9f6e))

## [0.17.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.16.0...v0.17.0) (2026-12-19)


### Features

* **dev:** drive the open page and theme from MCP tools ([#82](https://github.com/dmenezesgabriel/bi-as-code/issues/82)) ([aad1c82](https://github.com/dmenezesgabriel/bi-as-code/commit/aad1c82a4cc57ce43872b036c58a6d8e76fa591a))

## [0.16.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.15.0...v0.16.0) (2026-12-19)


### Features

* **dev:** serve an MCP endpoint for agents to inspect and query a project ([#80](https://github.com/dmenezesgabriel/bi-as-code/issues/80)) ([8c7bdec](https://github.com/dmenezesgabriel/bi-as-code/commit/8c7bdec98f6bfd1c231b15f0e4bcd45dd0663e6e))

## [0.15.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.14.0...v0.15.0) (2026-12-18)


### Features

* **serve:** ship DuckDB extensions same-origin and append operator response headers ([#78](https://github.com/dmenezesgabriel/bi-as-code/issues/78)) ([1090154](https://github.com/dmenezesgabriel/bi-as-code/commit/1090154a81ff9359c5f2d88e708f3dc06d735589))

## [0.14.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.13.0...v0.14.0) (2026-12-18)


### Features

* **serve:** answer /health without credentials and reload a failed route chunk once ([#76](https://github.com/dmenezesgabriel/bi-as-code/issues/76)) ([4e13ea8](https://github.com/dmenezesgabriel/bi-as-code/commit/4e13ea8d16d213100bbb7bfb7829b3f9bf75bbf1))

## [0.13.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.12.0...v0.13.0) (2026-12-14)


### Features

* **engine:** declare a remote DuckDB source and read it read-only in the browser ([#74](https://github.com/dmenezesgabriel/bi-as-code/issues/74)) ([d34de5b](https://github.com/dmenezesgabriel/bi-as-code/commit/d34de5b40acd18e682af0f66b90635df48a7f4ea))

## [0.12.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.11.0...v0.12.0) (2026-12-14)


### Features

* **web:** include page fragments with Partial ([#72](https://github.com/dmenezesgabriel/bi-as-code/issues/72)) ([158078a](https://github.com/dmenezesgabriel/bi-as-code/commit/158078adda1d293e2f29f1ce7204448652764481))

## [0.11.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.10.0...v0.11.0) (2026-12-14)


### Features

* **web:** add If and Repeat blocks ([#70](https://github.com/dmenezesgabriel/bi-as-code/issues/70)) ([657ab1d](https://github.com/dmenezesgabriel/bi-as-code/commit/657ab1d577ddd7ca055797e604dc92e63e08d7e9))

## [0.10.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.9.0...v0.10.0) (2026-12-13)


### Features

* **web:** add a map chart from GeoJSON or coordinates ([#68](https://github.com/dmenezesgabriel/bi-as-code/issues/68)) ([737c405](https://github.com/dmenezesgabriel/bi-as-code/commit/737c4054fc4de8c3899ff6ad24e342953df43648))

## [0.9.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.8.0...v0.9.0) (2026-12-13)


### Features

* **web:** add reference lines, areas and points to charts ([#66](https://github.com/dmenezesgabriel/bi-as-code/issues/66)) ([182e37a](https://github.com/dmenezesgabriel/bi-as-code/commit/182e37a52891419c7195454f1fa1f84c9e1f337d))

## [0.8.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.7.0...v0.8.0) (2026-12-13)


### Features

* **web:** add a calendar heatmap ([#64](https://github.com/dmenezesgabriel/bi-as-code/issues/64)) ([83973a9](https://github.com/dmenezesgabriel/bi-as-code/commit/83973a96fc3d6ecbb1c7e9ee761d89e8e9d6e7f4))

## [0.7.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.6.0...v0.7.0) (2026-12-12)


### Features

* **web:** add candlestick, waterfall and combo charts ([#62](https://github.com/dmenezesgabriel/bi-as-code/issues/62)) ([a2dbf45](https://github.com/dmenezesgabriel/bi-as-code/commit/a2dbf45d74a592e82e48d531e2d845d1ca63604c))

## [0.6.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.5.0...v0.6.0) (2026-12-11)


### Features

* **web:** add radar and polar charts ([#60](https://github.com/dmenezesgabriel/bi-as-code/issues/60)) ([747d8af](https://github.com/dmenezesgabriel/bi-as-code/commit/747d8afbd1a58e8d8ef4e551452f5510e97ae87b))

## [0.5.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.4.0...v0.5.0) (2026-12-11)


### Features

* **web:** animate popups and answer presses and hovers on one motion rhythm ([#58](https://github.com/dmenezesgabriel/bi-as-code/issues/58)) ([f6a4e43](https://github.com/dmenezesgabriel/bi-as-code/commit/f6a4e43aea12761d79527c2cefda835b759a3945))

## [0.4.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.3.0...v0.4.0) (2026-12-10)


### Features

* **web:** filter, arrange and pivot tables, and add pie, funnel, treemap and sankey charts ([#56](https://github.com/dmenezesgabriel/bi-as-code/issues/56)) ([3cf37a1](https://github.com/dmenezesgabriel/bi-as-code/commit/3cf37a11e7b79f36909e5f28e474dbc1fc70fc46))

## [0.3.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.2.0...v0.3.0) (2026-12-09)


### Features

* add the Geist design system and shared UI primitives ([#54](https://github.com/dmenezesgabriel/bi-as-code/issues/54)) ([8d1df99](https://github.com/dmenezesgabriel/bi-as-code/commit/8d1df99506b091c170b8dc06374ae98a23d66ee8))


### Bug Fixes

* harden table, filter and path handling against property counterexamples ([#53](https://github.com/dmenezesgabriel/bi-as-code/issues/53)) ([abe860d](https://github.com/dmenezesgabriel/bi-as-code/commit/abe860df8f85a3400490e62567c5cf0c5e6e2c9f))


### Performance Improvements

* shrink the bundles and drop the effect runtime from the SPA ([#52](https://github.com/dmenezesgabriel/bi-as-code/issues/52)) ([4099aed](https://github.com/dmenezesgabriel/bi-as-code/commit/4099aed20fd0355d3462d7919977b07cc0afe009))

## [0.2.0](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.1.1...v0.2.0) (2026-11-13)


### Features

* **engine:** fail the build on an image no file serves ([#29](https://github.com/dmenezesgabriel/bi-as-code/issues/29)) ([fbf33a0](https://github.com/dmenezesgabriel/bi-as-code/commit/fbf33a0c9892b35d9df5f3f8111945c0b3a139f5))
* **web:** download a table's rows as CSV from a button under it ([#31](https://github.com/dmenezesgabriel/bi-as-code/issues/31)) ([a3a1618](https://github.com/dmenezesgabriel/bi-as-code/commit/a3a16187a081616dd3b8011c26f7955bf790aea6))

## [0.1.1](https://github.com/dmenezesgabriel/bi-as-code/compare/v0.1.0...v0.1.1) (2026-11-10)


### Bug Fixes

* escape generated manifest literals and keep the test proxy on its host ([#11](https://github.com/dmenezesgabriel/bi-as-code/issues/11)) ([2aba9e7](https://github.com/dmenezesgabriel/bi-as-code/commit/2aba9e7315af098953180d9fe88401d84cd6ac94))
