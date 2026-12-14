---
title: Remote sources
icon: cloud
sidebar_position: 207
keywords:
  [
    remote source,
    sources,
    duckdb,
    attach,
    read-only,
    warehouse,
    database,
    motherduck,
    env,
    environment,
    credential,
    signed url,
    cors,
    http,
  ]
---

# Remote sources

A project reads a DuckDB database file that is not one of its `data/` tables by declaring it under `sources` in [`biac.config.ts`](/pages/biac-config#sources). Each entry names a catalog, and the browser attaches that database read-only when the engine opens, so a page's query reads `warehouse.orders` the same way it reads a table from a `sql:` file.

## Declaring a source

```ts
export default {
  sources: {
    warehouse: { url: process.env.BIAC_WAREHOUSE_URL },
  },
};
```

The entry's name is the catalog a query reads. `url` is one of two things:

| Form                  | Meaning                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| an absolute URL       | a database on another host, which must answer your site's origin with CORS headers                      |
| a `data/…duckdb` file | the site's own database, served at `<base>/data/…` in `biac dev`, `biac build` and `biac preview` alike |

The example project in this repository declares the second form, and its `pages/warehouse.md` reads the result:

```ts
sources: {
  warehouse: { url: process.env.BIAC_WAREHOUSE_URL || "data/warehouse.duckdb" },
},
```

A URL carrying a user name and password is refused, because in a tracked file that is a credential:

```text
Invalid biac.config.ts — sources.warehouse.url: expected a URL without user info, got "https://user:pass@example.com/w.duckdb"
```

## Reading it in SQL

A ` ```sql ` fence names tables with the catalog prefix, and the widgets read the fence by name:

```sql
select order_id, region, amount
from warehouse.orders
order by amount desc
```

No part of the page says where the database lives — the same query runs against the file in `data/` or against a host `BIAC_WAREHOUSE_URL` names.

## The database file the site serves

A `data/` database is one checkpointed `.duckdb` file. If a `.wal` sits beside it, changes are still in the write-ahead log: run `CHECKPOINT <name>` against the database, or close it cleanly, before copying, because the browser attaches the file read-only and cannot fold the log into the main file. A leftover `.wal` means the main file is not complete on its own.

## Credentials

Read the URL from an environment variable and keep the value in the project's `.env`, which biac loads from the project directory and which git ignores — `.env.example` is the tracked template. A variable already set in the environment wins, so a deployment keeps its own value.

A built report has nowhere else to keep a value the browser must use: the resolved URL reaches the browser, and anyone who opens the report can read it and query the source directly. That is inherent to a static site, so the supported answer is a read-only credential or a short-lived signed URL:

```ts
sources: {
  warehouse: { url: process.env.BIAC_WAREHOUSE_URL },
},
```

```text
BIAC_WAREHOUSE_URL=https://bucket.example.com/warehouse.duckdb?X-Amz-Signature=…
```

The query string is the credential, and an error message never repeats it.

## The host must allow your origin

The browser reads the file with ranged `GET` requests, so the host has to answer with `Access-Control-Allow-Origin` for the site and expose `Content-Range` and `Accept-Ranges`. A same-origin `data/` source needs no headers: `biac dev` and `biac preview` serve both.

A database behind a bearer token cannot be read at all: duckdb-wasm cannot send a request header. A signed URL or a CORS-open host is the mechanism that works.

## When the source cannot be attached

Every widget that queries the engine shows one inline error naming the source, its host and, when the host answers, the HTTP status. The rest of the page still renders. An unreachable host has no status to report, so the message carries DuckDB's own reason instead.

A failed attach is kept for the engine's life, so a page of six widgets pays one attempt and shows the same error on each; a reload retries it.

## What a source is not

- Not MotherDuck: `md:` is a second DuckDB build with its own token, and it has its own place in the roadmap.
- Not PostgreSQL or another warehouse: a second kind of source entry is a separate addition, which is why an entry is an object rather than a bare URL.
- Not a snapshot: the browser reads the database as it is when the page opens. Copy the tables into a `data/` file with `CREATE TABLE AS` when a build has to freeze them.
- Not writable: every attach is read-only.
