# Node Selection: +, @, Tags, Selectors, and State

Running `dbt build` on an entire project of hundreds or thousands of models works during initial setup, yet burns unnecessary Databricks DBUs and slows down every pull request and scheduled job. **Node selection** (`--select` / `-s`, `--exclude`, `selectors.yml`, and `state:`) lets you slice the exact portion of the DAG you need, from a single model to only the nodes modified in a pull request.

*(Reminder: Always use `--select` or `-s`; the legacy `--models` / `-m` flag raises an error in **dbt v2**.)*

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Graph Operators: `+` and `@`](<01. Graph Operators + and @.md>) | Graph Operators: `+` and `@` | ~1 min |
| 02 | [Combining Selectors: Union, Intersection, and Exclude](<02. Combining Selectors Union, Intersection, and Exclude.md>) | Combining Selectors: Union, Intersection, and Exclude | ~1 min |
| 03 | [Organizing Pipelines With `tags`](<03. Organizing Pipelines With tags.md>) | Organizing Pipelines With `tags` | ~1 min |
| 04 | [Reusable `selectors.yml`](<04. Reusable selectors.yml.md>) | Reusable `selectors.yml` | ~1 min |
| 05 | [Local State Selection (`state:modified`, `--defer`, and `dbt clone`)](<05. Local State Selection state modified, --defer, and dbt clone.md>) | Local State Selection (`state:modified`, `--defer`, and `dbt clone`) | ~1 min |
| 06 | [dbt State (Automated Model-Level Skipping, GA Sept 2026)](<06. dbt State Automated Model-Level Skipping, GA Sept 2026.md>) | dbt State (Automated Model-Level Skipping, GA Sept 2026) | ~1 min |
| 07 | [Common Selection Mistakes & Key Takeaways](<07. Common Selection Mistakes & Key Takeaways.md>) | Common Selection Mistakes; Key Takeaways | ~2 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [33. Node Selection Plus Tags State.md](<33. Node Selection Plus Tags State.md>).
