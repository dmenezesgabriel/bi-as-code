import type { ComponentAttributes } from "./component-attribute-schema.js";

export interface PageCatalogEntry {
  route: string;
  file: string;
  title: string;
}

export interface ComponentCatalogEntry {
  name: string;
  file: string;
  description?: string;
  attributes: ComponentAttributes;
}

export interface QueryBlockCatalogEntry {
  name: string;
  page: string;
  file: string;
}

export interface QueryFileCatalogEntry {
  name: string;
  file: string;
}

export interface TableCatalogEntry {
  name: string;
  source: string;
  scope: "config" | "page";
  page?: string;
}

export interface QueryCatalog {
  blocks: QueryBlockCatalogEntry[];
  files: QueryFileCatalogEntry[];
  tables: TableCatalogEntry[];
}

export interface SourceCatalog {
  sources: { name: string; url: string }[];
  tables: TableCatalogEntry[];
  files: string[];
}

export type SourceKind = "source" | "table" | "file";

export interface ProjectCatalog {
  listPages(): Promise<PageCatalogEntry[]>;
  readPage(route: string): Promise<string>;
  listQueries(): Promise<QueryCatalog>;
  readQuery(name: string, page?: string): Promise<string>;
  listSources(): Promise<SourceCatalog>;
  readSource(name: string, kind?: SourceKind, page?: string): Promise<string>;
  listComponents(): Promise<ComponentCatalogEntry[]>;
  readComponent(name: string): Promise<string>;
}
