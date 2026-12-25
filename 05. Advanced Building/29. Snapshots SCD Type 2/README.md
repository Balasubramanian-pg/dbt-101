# Snapshots (SCD Type 2)

Source tables often overwrite values in place: when a customer upgrades from `free` to `enterprise` or changes shipping address, yesterday's value disappears forever. **dbt snapshots** implement **SCD Type 2** (*Slowly Changing Dimension Type 2*) automatically, capturing a complete, time-stamped history of every change inside a Databricks Delta table so analysts can answer *both* "what is true today?" and "what was true on the day that order happened?".

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [How SCD Type 2 Works](<01. How SCD Type 2 Works.md>) | How SCD Type 2 Works | ~1 min |
| 02 | [Modern YAML Snapshots (Recommended, v1.9+ and v2)](<02. Modern YAML Snapshots Recommended, v1.9+ and v2.md>) | Modern YAML Snapshots (Recommended, v1.9+ and v2) | ~1 min |
| 03 | [Choosing Between `timestamp` and `check` Strategies](<03. Choosing Between timestamp and check Strategies.md>) | Choosing Between `timestamp` and `check` Strategies | ~1 min |
| 04 | [Running Snapshots and Databricks Safety Rules](<04. Running Snapshots and Databricks Safety Rules.md>) | Running Snapshots and Databricks Safety Rules | ~1 min |
| 05 | [Querying SCD Type 2 Snapshots Downstream](<05. Querying SCD Type 2 Snapshots Downstream.md>) | Querying SCD Type 2 Snapshots Downstream | ~1 min |
| 06 | [Common Snapshot Mistakes](<06. Common Snapshot Mistakes.md>) | Common Snapshot Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [29. Snapshots SCD Type 2.md](<29. Snapshots SCD Type 2.md>).
