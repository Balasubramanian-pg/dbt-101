# Dev, Test (CI), and Prod Environments on Databricks

Running transformations directly against production tables guarantees broken executive dashboards sooner or later. A mature dbt deployment on Databricks isolates **development (`dev`)**, **automated testing / CI (`test` or `ci`)**, and **production (`prod`)** using Unity Catalog boundaries, distinct Service Principals, right-sized SQL Warehouses, and trunk-based Git promotion.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The Three Core Environments](<01. The Three Core Environments.md>) | The Three Core Environments | ~1 min |
| 02 | [Choosing a Databricks Workspace Topology](<02. Choosing a Databricks Workspace Topology.md>) | Choosing a Databricks Workspace Topology | ~1 min |
| 03 | [Least-Privilege Unity Catalog Permission Matrix & Keeping Your dbt Code Identical Across Environments](<03. Least-Privilege Unity Catalog Permission Matrix & Keeping Your dbt Code.md>) | Least-Privilege Unity Catalog Permission Matrix; Keeping Your dbt Code Identical Across Environments | ~1 min |
| 04 | [Git Branching and Promotion Flow (Trunk-Based Development)](<04. Git Branching and Promotion Flow Trunk-Based Development.md>) | Git Branching and Promotion Flow (Trunk-Based Development) | ~1 min |
| 05 | [Zero-Copy Dev and CI Speedups (`--defer` and `dbt clone`)](<05. Zero-Copy Dev and CI Speedups --defer and dbt clone.md>) | Zero-Copy Dev and CI Speedups (`--defer` and `dbt clone`) | ~1 min |
| 06 | [Cleaning Up Ephemeral CI Schemas & Common Environment Mistakes](<06. Cleaning Up Ephemeral CI Schemas & Common Environment Mistakes.md>) | Cleaning Up Ephemeral CI Schemas; Common Environment Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [34. Dev Test And Prod Environments.md](<34. Dev Test And Prod Environments.md>).
