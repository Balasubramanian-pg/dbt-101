# Generic Data Tests

**Generic data tests** (historically called *schema tests*) are reusable, parameterized checks that you attach to models, columns, sources, seeds, or snapshots in YAML. Every generic test compiles into a `SELECT` query executed against Databricks: **zero returned rows means pass**, and **one or more returned rows means fail** (or warn).

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The Four Built-In Generic Tests](<01. The Four Built-In Generic Tests.md>) | The Four Built-In Generic Tests | ~1 min |
| 02 | [Declaring Generic Tests in Modern YAML (dbt 1.10.8+ and v2)](<02. Declaring Generic Tests in Modern YAML dbt 1.10.8+ and v2.md>) | Declaring Generic Tests in Modern YAML (dbt 1.10.8+ and v2) | ~1 min |
| 03 | [What Each Built-In Test Compiles Into](<03. What Each Built-In Test Compiles Into.md>) | What Each Built-In Test Compiles Into | ~1 min |
| 04 | [Essential Test Configurations (`config:`) & Cutting Test Costs with Batch Tests (dbt v2)](<04. Essential Test Configurations config & Cutting Test Costs with Batch Tests dbt.md>) | Essential Test Configurations (`config:`); Cutting Test Costs with Batch Tests (dbt v2) | ~2 min |
| 05 | [Popular Package Tests (`dbt_utils` and `dbt_expectations`)](<05. Popular Package Tests dbt_utils and dbt_expectations.md>) | Popular Package Tests (`dbt_utils` and `dbt_expectations`) | ~1 min |
| 06 | [Writing Your Own Custom Generic Test](<06. Writing Your Own Custom Generic Test.md>) | Writing Your Own Custom Generic Test | ~1 min |
| 07 | [Running and Debugging Generic Tests & Key Takeaways](<07. Running and Debugging Generic Tests & Key Takeaways.md>) | Running and Debugging Generic Tests; Key Takeaways | ~1 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [14. Generic Data Tests.md](<14. Generic Data Tests.md>).
