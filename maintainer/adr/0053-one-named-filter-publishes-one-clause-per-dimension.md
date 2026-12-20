# ADR-0053 — One named filter publishes one clause per dimension

Status: accepted
Date: 2026-12-20

## Context

The cross-filter model (ADR-0004) resolves clauses by source identity and skips a clause on the clients it names: `Selection.update` replaces a clause by its source, `Selection.skip` drops a clause whose `clients` set holds the querying client, and `Filters.#readChartSelections` lists every clause in a filter's selection that the filter did not publish as a chart-selection chip in the page bar.

A filter held one value narrowing one column: `FilterOptions.column` plus at most one clause factory, so `Filter.#publish` emitted exactly one `SelectionClause`, whose source is the filter itself.

A dimension grid narrows several columns from one value — `{dimension: values}` — and each column's own aggregate query must see the picks made in the other columns while ignoring its own; otherwise a column collapses to the values already picked in it and the reader cannot unpick them. One clause carrying every field (the shape `tableFilterClause` builds for `<TableFilter>`) cannot express that: a clause's skip set is per clause, so every column's query would either skip the whole conjunction and see rows no pick narrows, or skip none of it and collapse to its own picks.

## Decision drivers

- One value, one URL param, one chip: a grid's picks are one filter, not one per column.
- Per-column exclusion uses the existing skip mechanism (`SelectionClause.clients`), not a second resolver.
- The page bar keeps naming a chart's clause and never lists a filter's own clauses.
- A publish is one state transition: no consumer queries a half-applied clause set.

## Options considered

| Option                                                 | Pro                                                                                      | Con                                                                                            |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| One clause over every field                            | One clause, one source, no new machinery                                                 | No per-column skip; a column either sees no filter or collapses to its own picks               |
| One filter per dimension                               | Reuses the single-clause path unchanged                                                  | N URL params, N chips and N values to keep in step, and no record the codec round-trips as one |
| One clause per dimension, sources minted by the filter | Per-column skip falls out of the existing `clients` set; one filter, one param, one chip | The filter owns more than one source, so ownership and clearing need an explicit rule          |

## Decision

`FilterOptions.clauses` publishes a joined clause set from one value, and the filter owns one source per key.

- `clauses(value, { sourceFor, clientsFor })` replaces `clause` and `column` for predication: the filter publishes exactly what it returns, and a filter providing it predicates even with `column: false`.
- `sourceFor(key)` mints one `OwnedClauseSource` per key — cached, tagged with its owner — so a key's clause replaces itself instead of accumulating. `Filter.ownsSource(source)` recognises the filter itself and every source it minted.
- `clientsFor(key)` is a live set holding the clients registered under that key plus every client registered without one, so a column's query escapes its own clause and a filter-wide own query escapes all of them. `Filter.registerClient(client, key?)` is the keyed form.
- `Filter.#publish` computes the set, keys it by its predicates' bound forms (sorted, so a value listing the same picks in another order never re-queries), clears with `clauseNone` every source the previous publish held and this one drops, and publishes the clears and the clauses together through `Selection.updateAll`.
- `isApplied` follows the joined set: a predicating filter is applied while any clause carries a predicate.
- `Filters.#readChartSelections` skips `filter.ownsSource(clause.source)`, so a filter's own clauses stay out of the chart-selection chips.

`Selection.updateAll(clauses)` resolves a whole set into one delivery. Its `active` is the sole clause when the set carries one and `undefined` when it carries several, because a multi-clause delivery changes the predicate of every client that was not skipped by all of them — the coordinator's `skip(client, active)` short-circuit must not drop those clients' re-query. A single-clause publish keeps the old `active`, so a client whose answer is its fence's rows under the predicate is still saved the round trip. A client that also reads the page's own filter values is not saved it, whatever the set's size: the clause names it because it does not filter it, not because nothing the client reads changed ([ADR-0004](0004-cross-filter-is-ported-from-the-mosaic-architecture.md), `readsPageState`).

## Consequences

- A factory's source must be stable per key: `sourceFor` caches it, and a factory minting a fresh object per call would never replace its own clause. That is the contract `ClauseSetContext` states.
- A value write costs one delivery and one coordinator round whatever the number of dimensions, and no reader sees a set published in halves.
- A multi-clause delivery re-queries every client of the group, including a column that only its own clause would have skipped. That is the price of one atomic delivery. A single-column pick, the common interaction, still spares every client that answers with its fence's rows under the predicate; a client that also reads the page's own filter values re-runs, because the picks it lists changed.
- A future reader may be tempted to fold a grid's clauses back into one predicate string, as a table filter's conditions are. The per-column skip is why they stay apart: folded, every column's query is either unfiltered or self-filtered.
