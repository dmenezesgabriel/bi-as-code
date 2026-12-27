import { useEffect, useRef, useState } from "react";
import type { DuckDbService } from "../data/data-service";
import { useDuckDb } from "../data/runtime";
import type { RegistrationOutcome } from "./run-block";
import type { DataUpdateSubscription, SqlTableMap } from "./types";

/** The page's in-flight or settled table registration. */
export type Registration = Promise<RegistrationOutcome>;

/**
 * The page's current table registration: created on mount (once per
 * source-set signature), and replaced whenever `dataUpdates` reports a
 * change to one of `sqlTables`' sources. The dev server broadcasts every
 * data change to every open page, so each page drops paths it does not
 * read. The whole set re-registers so a page whose last registration
 * failed recovers too. With `enabled` false (a page answered entirely by
 * build-time snapshots) nothing registers until live DuckDB is requested.
 *
 * @example
 * const registered = useTableRegistration(page.sqlTables, dataUpdates, live);
 */
export function useTableRegistration(
  sqlTables: SqlTableMap,
  dataUpdates: DataUpdateSubscription | undefined,
  enabled: boolean,
): Registration | null {
  const db = useDuckDb();
  const registration = useRef<{ sig: string; done: Registration } | null>(null);
  const [registered, setRegistered] = useState<Registration | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const sig = signatureOf(sqlTables);
    const register = (refresh: boolean) => {
      const done = registerAll(db, sqlTables, refresh);
      registration.current = { sig, done };
      setRegistered(done);
    };
    if (registration.current?.sig !== sig) register(false);
    if (!dataUpdates) return;
    const sources = new Set(Object.values(sqlTables));
    return dataUpdates((update) => {
      if (sources.has(update.path)) register(true);
    });
  }, [db, sqlTables, dataUpdates, enabled]);
  return registered;
}

function signatureOf(tables: SqlTableMap): string {
  return JSON.stringify(Object.entries(tables).sort());
}

/**
 * Registers every source, one at a time, and settles to an outcome instead
 * of rejecting — the first failure names itself and leaves the promise
 * safe to read from many consumers.
 */
async function registerAll(
  db: DuckDbService,
  tables: SqlTableMap,
  refresh: boolean,
): Promise<RegistrationOutcome> {
  // Independent files register concurrently; the port serialises only two
  // registrations of the same source path.
  const settled = await Promise.allSettled(
    Object.entries(tables).map(([name, source]) =>
      db.registerTable(name, source, { refresh }),
    ),
  );
  const failure = settled.find(
    (outcome): outcome is PromiseRejectedResult =>
      outcome.status === "rejected",
  );
  return failure ? { ok: false, error: failure.reason } : { ok: true };
}
