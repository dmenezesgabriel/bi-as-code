import {
  createContext,
  useContext,
  type ReactElement,
  type ReactNode,
} from "react";

/**
 * The page's own brand stylesheet in effect where a chart renders. Its text
 * is the cache key for chart theme tokens: a page brand change re-reads the
 * stylesheet, every chart on the same brand reuses one read.
 */
const BrandCssContext = createContext("");

export function BrandCssProvider({
  css,
  children,
}: {
  css: string;
  children: ReactNode;
}): ReactElement {
  return (
    <BrandCssContext.Provider value={css}>{children}</BrandCssContext.Provider>
  );
}

/** The page brand stylesheet string, empty outside a branded page. */
export function useBrandCss(): string {
  return useContext(BrandCssContext);
}
