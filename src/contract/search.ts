/** One page as `virtual:biac-search` hands it to the browser's index. */
export interface PageSearchDocument {
  /** The page's route — what a result links to. */
  readonly id: string;
  /** The label the page's sidebar link shows. */
  readonly title: string;
  /** The page's prose, without code fences or widgets. */
  readonly text: string;
  /** Front-matter `keywords`, comma-joined; "" when absent. */
  readonly keywords: string;
}

/**
 * Every searchable page in each declared language, as `virtual:biac-search`
 * serves it. Without declared languages there is one set, under "".
 */
export interface SearchDocumentSets {
  /** Declared languages in file order; the first is the default. */
  languages: string[];
  byLanguage: Record<string, PageSearchDocument[]>;
}
