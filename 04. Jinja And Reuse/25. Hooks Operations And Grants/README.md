# Hooks, Operations, and Grants

Models transform data through `SELECT` statements, yet real Databricks pipelines also need operational SQL around those builds: granting Unity Catalog permissions, updating table statistics, applying row filters, writing audit logs, or dropping expired CI schemas. dbt handles these side effects through three mechanisms: **`grants`** (declarative permissions), **hooks** (lifecycle SQL triggers), and **operations** (standalone macro executions).

## How to Study This Chapter

This chapter breaks the original guide into **6 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Choosing the Right Tool](<01. Choosing the Right Tool.md>) | Choosing the Right Tool | ~1 min |
| 02 | [Grants: Unity Catalog Permissions as Code](<02. Grants Unity Catalog Permissions as Code.md>) | Grants: Unity Catalog Permissions as Code | ~1 min |
| 03 | [Hooks: Lifecycle SQL Triggers](<03. Hooks Lifecycle SQL Triggers.md>) | Hooks: Lifecycle SQL Triggers | ~2 min |
| 04 | [Operations (`dbt run-operation`)](<04. Operations dbt run-operation.md>) | Operations (`dbt run-operation`) | ~1 min |
| 05 | [Common Mistakes](<05. Common Mistakes.md>) | Common Mistakes | ~1 min |
| 06 | [Key Takeaways](<06. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [25. Hooks Operations And Grants.md](<25. Hooks Operations And Grants.md>).
