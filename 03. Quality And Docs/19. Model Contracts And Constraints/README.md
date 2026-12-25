# Model Contracts and Constraints

A **model contract** guarantees the exact *shape* of a model's output (every column name, data type, and optional constraint) before dbt writes or replaces the table in Databricks. While **data tests** inspect rows *after* a model builds, an enforced contract acts as a strict build-time schema agreement so downstream BI dashboards, ML pipelines, and other dbt projects never break from silent column renames or type drift.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Contracts vs Data Tests](<01. Contracts vs Data Tests.md>) | Contracts vs Data Tests | ~1 min |
| 02 | [Enabling a Model Contract in YAML](<02. Enabling a Model Contract in YAML.md>) | Enabling a Model Contract in YAML | ~1 min |
| 03 | [Constraints on Databricks Unity Catalog (Enforced vs Informational)](<03. Constraints on Databricks Unity Catalog Enforced vs Informational.md>) | Constraints on Databricks Unity Catalog (Enforced vs Informational) | ~1 min |
| 04 | [Matching Model SQL to the Contract](<04. Matching Model SQL to the Contract.md>) | Matching Model SQL to the Contract | ~1 min |
| 05 | [Supported Materializations and Incremental Behavior](<05. Supported Materializations and Incremental Behavior.md>) | Supported Materializations and Incremental Behavior | ~1 min |
| 06 | [Where to Enforce Contracts (and Where Not To) & Common Contract Mistakes](<06. Where to Enforce Contracts and Where Not To & Common Contract Mistakes.md>) | Where to Enforce Contracts (and Where Not To); Common Contract Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [19. Model Contracts And Constraints.md](<19. Model Contracts And Constraints.md>).
