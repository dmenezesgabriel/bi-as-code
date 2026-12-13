import { createContext } from "react";
import type { ChainHandle } from "./types";

/**
 * The chain a branch sits in. Undefined outside a `<Conditional>`: a branch
 * mounted there renders the misuse as an inline alert instead of counting
 * rows nobody would ever see.
 */
export const ChainContext = createContext<ChainHandle | undefined>(undefined);
