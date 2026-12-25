# Snapshots (SCD Type 2)

Source tables often overwrite values in place: when a customer upgrades from `free` to `enterprise` or changes shipping address, yesterday's value disappears forever. **dbt snapshots** implement **SCD Type 2** (*Slowly Changing Dimension Type 2*) automatically, capturing a complete, time-stamped history of every change inside a Databricks Delta table so analysts can answer *both* "what is true today?" and "what was true on the day that order happened?".

## How SCD Type 2 Works

Each time a row changes, dbt closes out the previous version (setting its `dbt_valid_to` timestamp) and inserts a new active version with `dbt_valid_to = NULL` (or a configured sentinel date such as `9999-12-31`).

```text
Run 1 (Jan 01): customer_id=101, plan='free'
  | customer_id | plan       | dbt_valid_from | dbt_valid_to |
  | 101         | free       | 2026-01-01     | NULL         |

Run 2 (Mar 15): customer_id=101 upgrades to plan='enterprise'
  | customer_id | plan       | dbt_valid_from | dbt_valid_to |
  | 101         | free       | 2026-01-01     | 2026-03-15   |  <-- closed
  | 101         | enterprise | 2026-03-15     | NULL         |  <-- active
```

### Metadata Columns Added Automatically by dbt

| Default Column | Meaning |
| :--- | :--- |
| **`dbt_scd_id`** | Unique surrogate hash identifying each historical row version |
| **`dbt_updated_at`** | Timestamp when the source record was updated (or snapshot ran) |
| **`dbt_valid_from`** | Timestamp when this version became active |
| **`dbt_valid_to`** | Timestamp when this version expired (`NULL` if still current) |
| **`dbt_is_deleted`** | Added when `hard_deletes: new_record` is enabled (`true` on tombstone rows) |

## Modern YAML Snapshots (Recommended, v1.9+ and v2)

Modern dbt defines snapshots in YAML inside `snapshots/` (keeping the older `{% snapshot %}` `.sql` syntax supported for legacy projects). YAML snapshots let you point straight at a `source()` or `ref()` without writing boilerplate `SELECT *` blocks.

```yaml
# snapshots/subscriptions_snapshot.yml
version: 2

snapshots:
  - name: subscriptions_snapshot
    description: "SCD Type 2 history of customer subscription plans."
    relation: ref('stg_app_db__subscriptions')
    config:
      schema: snapshots
      unique_key: subscription_id
      strategy: timestamp
      updated_at: updated_at
      hard_deletes: invalidate          # ignore | invalidate | new_record
      dbt_valid_to_current: "CAST('9999-12-31' AS TIMESTAMP)"
      file_format: delta
```

*(Legacy `.sql` equivalent uses `{% snapshot subscriptions_snapshot %}` + `target_schema` inside `snapshots/subscriptions_snapshot.sql`. In modern YAML snapshots, use `schema:` rather than `target_schema:`.)*

### Useful Customization Options

- **`dbt_valid_to_current`**: Replaces `NULL` on active rows with a sentinel value (for example, `9999-12-31`), simplifying `BETWEEN` joins and BI filters.
- **`snapshot_meta_column_names`**: Renames default `dbt_*` columns to match enterprise naming standards (for example, `valid_from`, `valid_to`, `is_deleted`).
- **`hard_deletes`** *(replaces legacy `invalidate_hard_deletes`)*:
  - `ignore` *(default)*: Leaves deleted source rows marked active forever.
  - `invalidate`: Sets `dbt_valid_to` when a `unique_key` disappears from the source.
  - `new_record`: Closes the old row *and* inserts a new tombstone row with `dbt_is_deleted = true`.

## Choosing Between `timestamp` and `check` Strategies

| Strategy | How It Detects Changes | Strengths | Risks / Gotchas |
| :--- | :--- | :--- | :--- |
| **`timestamp`** *(recommended)* | Compares `updated_at` against stored value | Fast, reliable, immune to schema changes | Requires a trustworthy `updated_at` column maintained on every edit |
| **`check`** | Hashes/compares values in `check_cols` | Works when source has **no** `updated_at` column | `check_cols: 'all'` flags every row as changed if you add a new column later |

```yaml
# Example: check strategy when source lacks a reliable updated_at column
snapshots:
  - name: products_snapshot
    relation: source('raw_erp', 'products')
    config:
      schema: snapshots
      unique_key: product_id
      strategy: check
      check_cols: ["product_name", "category", "unit_price_usd"]
      hard_deletes: new_record
```

> [!Tip]
> **Specify explicit `check_cols` instead of `'all'`**: Listing only the columns whose history matters prevents unnecessary historical versions from being generated whenever someone adds an unrelated column or tracking timestamp upstream.

## Running Snapshots and Databricks Safety Rules

```bash
# Execute all snapshots (runs Delta MERGE INTO on Databricks)
dbt snapshot

# Run one snapshot specifically
dbt snapshot --select subscriptions_snapshot

# Preferred in production: runs snapshots, models, and tests in DAG order
dbt build --select +subscriptions_snapshot+
```

### Critical Databricks and dbt v2 Behaviors

- **Source must have unique keys**: `dbt-databricks` executes Delta Lake `MERGE INTO` under the hood. Duplicate `unique_key` rows in the snapshot input will crash the run; always snapshot a deduplicated staging view rather than a raw CDC log table.
- **Snapshots are protected from `--full-refresh` in dbt v2.0+**: Running `dbt build --full-refresh` skips snapshots automatically so years of irreplaceable SCD Type 2 history are never wiped by accident.
- **Frequency sets history granularity**: dbt captures only the state visible when `dbt snapshot` runs. If a customer changes plan twice *between* daily runs, only the latest value is recorded.
- **Never delete snapshot history casually**: Backfilling an accidentally skipped snapshot day is usually impossible once source rows have been overwritten.

> [!Important]
> **Snapshot raw/clean staging inputs, never derived Gold marts**: Point snapshots at clean, deduplicated staging models (or clean sources) so you preserve immutable history independent of future business-logic changes in marts.

## Querying SCD Type 2 Snapshots Downstream

Downstream Gold models reference snapshots with `{{ ref('subscriptions_snapshot') }}`, just like any model.

### 1. Getting Only Current Records

```sql
SELECT
    subscription_id,
    customer_id,
    plan_name
FROM {{ ref('subscriptions_snapshot') }}
WHERE dbt_valid_to = CAST('9999-12-31' AS TIMESTAMP)   -- or IS NULL if default
```

### 2. Point-in-Time Historical ("As-Of") Join

Attach the exact plan a customer held *on the day an invoice was issued*:

```sql
SELECT
    i.invoice_id,
    i.invoice_date,
    i.amount_usd,
    s.plan_name AS plan_at_invoice_time
FROM {{ ref('stg_billing__invoices') }} AS i
LEFT JOIN {{ ref('subscriptions_snapshot') }} AS s
    ON i.subscription_id = s.subscription_id
   AND i.invoice_date >= s.dbt_valid_from
   AND i.invoice_date < COALESCE(s.dbt_valid_to, CAST('9999-12-31' AS TIMESTAMP))
```

## Common Snapshot Mistakes

| Mistake | Symptom | Fix |
| :--- | :--- | :--- |
| Snapshotting a table with duplicate `unique_key`s | Delta `MERGE INTO` fails on duplicate match | Point `relation:` at a deduplicated view (`QUALIFY ROW_NUMBER()`) |
| Setting `check_cols: 'all'` | New column silently doubles table size on next run | List explicit business columns in `check_cols` |
| Leaving `hard_deletes: ignore` when rows delete upstream | Deleted customers appear active forever | Switch to `hard_deletes: invalidate` or `new_record` |
| Running snapshots too rarely (e.g., weekly) | Intermediate mid-week changes lost permanently | Schedule `dbt snapshot` daily or hourly based on SLA |
| Mixing legacy `target_schema` in YAML snapshots | Parse error or ignored config | Use `schema:` inside YAML snapshot `config:` |

## Key Takeaways

- **Snapshots automate SCD Type 2 history**: They maintain `dbt_scd_id`, `dbt_updated_at`, `dbt_valid_from`, and `dbt_valid_to` (plus optional `dbt_is_deleted`) in a Databricks Delta table.
- **Prefer modern YAML snapshots and `timestamp` strategy**: Define snapshots in `snapshots/*.yml` using `strategy: timestamp` and `updated_at`; fall back to explicit `check_cols` only when no reliable timestamp exists.
- **Handle deletions deliberately**: Set `hard_deletes` to `invalidate` or `new_record` rather than leaving deleted entities active forever.
- **Protect uniqueness and history**: Snapshot deduplicated staging/source inputs (required by Delta `MERGE INTO`), and rely on **dbt v2.0+** protecting snapshots from `--full-refresh`.
- **Use `dbt_valid_to_current` for cleaner BI joins**: Setting active rows to `9999-12-31` simplifies downstream point-in-time `AS OF` joins without special `NULL` handling.

> [!Tip]
> **Test every snapshot's active grain**: Add a `unique` + `not_null` test on `unique_key` filtered with `config: { where: "dbt_valid_to IS NULL" }` (or your `dbt_valid_to_current` value) so you catch any scenario where an entity accidentally ends up with two overlapping "current" rows.
