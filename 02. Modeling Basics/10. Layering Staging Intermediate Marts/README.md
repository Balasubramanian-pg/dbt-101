# Layering: Staging, Intermediate, and Marts

Organizing models into **staging**, **intermediate**, and **marts** turns a collection of ad-hoc SQL queries into a maintainable data warehouse. Instead of jumping directly from messy raw tables to executive dashboards inside a single 400-line file, each layer performs one clear job and feeds cleanly into the next.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [How dbt Layers Map to Databricks Medallion Architecture](<01. How dbt Layers Map to Databricks Medallion Architecture.md>) | How dbt Layers Map to Databricks Medallion Architecture | ~1 min |
| 02 | [Layer 1: Staging (`stg_<source>__<entity>`)](<02. Layer 1 Staging stg_ source __ entity.md>) | Layer 1: Staging (`stg_<source>__<entity>`) | ~1 min |
| 03 | [Layer 2: Intermediate (`int_<entity>_<verb>`)](<03. Layer 2 Intermediate int_ entity _ verb.md>) | Layer 2: Intermediate (`int_<entity>_<verb>`) | ~1 min |
| 04 | [Layer 3: Marts (`fct_*` and `dim_*`)](<04. Layer 3 Marts fct_ and dim_.md>) | Layer 3: Marts (`fct_*` and `dim_*`) | ~1 min |
| 05 | [Strict Dependency Flow and Layer Rules](<05. Strict Dependency Flow and Layer Rules.md>) | Strict Dependency Flow and Layer Rules | ~1 min |
| 06 | [Setting Layer Defaults in `dbt_project.yml`](<06. Setting Layer Defaults in dbt_project.yml.md>) | Setting Layer Defaults in `dbt_project.yml` | ~1 min |
| 07 | [When NOT to Over-Engineer Layers to Key Takeaways](<07. When NOT to Over-Engineer Layers to Key Takeaways.md>) | When NOT to Over-Engineer Layers; Common Layering Mistakes; Key Takeaways | ~2 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [10. Layering Staging Intermediate Marts.md](<10. Layering Staging Intermediate Marts.md>).
