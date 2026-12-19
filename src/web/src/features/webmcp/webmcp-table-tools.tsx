import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { registerWebMcpTools } from "./register-webmcp-tools";
import {
  createTableControlRegistry,
  type TableControlHandle,
  type TableControlRegistry,
} from "./table-control-registry";
import { tableWebMcpTools } from "./table-webmcp-tools";
import { getWebMcpContext } from "./webmcp-context";

const TableControlContext = createContext<TableControlRegistry | undefined>(
  undefined,
);

/**
 * Owns the registry of the tables mounted under it and registers
 * `list_tables`, `sort_table` and `paginate_table` for as long as it is
 * mounted. Without `document.modelContext` the registry still serves the
 * widgets, and nothing is registered or logged.
 *
 * @example
 * <TableControlProvider><PageContent /></TableControlProvider>
 */
export function TableControlProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const [registry] = useState(createTableControlRegistry);
  useEffect(
    () => registerWebMcpTools(getWebMcpContext(), tableWebMcpTools(registry)),
    [registry],
  );
  return (
    <TableControlContext.Provider value={registry}>
      {children}
    </TableControlContext.Provider>
  );
}

/**
 * Registers one table's control handle while it is mounted and `handle` is
 * defined. Inert without a provider, so a table renders unregistered in
 * stories and unit tests.
 *
 * @example
 * useRegisterTableControl(handle);
 */
export function useRegisterTableControl(
  handle: TableControlHandle | undefined,
): void {
  const registry = useContext(TableControlContext);
  useEffect(() => {
    if (registry === undefined || handle === undefined) return undefined;
    return registry.register(handle);
  }, [registry, handle]);
}
