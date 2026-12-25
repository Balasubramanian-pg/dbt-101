# Configs and Their Precedence

**Configs** tell dbt *how* to build, govern, tag, and optimize a resource (such as `materialized`, `schema`, `tags`, `meta`, `persist_docs`, or Databricks `liquid_clustered_by`). Because dbt lets you declare configs at multiple levels, understanding **precedence** (which setting wins) and **clobber vs merge** behavior (whether a value replaces or combines with a lower level) prevents subtle bugs in production pipelines.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The Three Places You Configure Models](<01. The Three Places You Configure Models.md>) | The Three Places You Configure Models | ~1 min |
| 02 | [Live Walkthrough: Three Layers Competing on One Model](<02. Live Walkthrough Three Layers Competing on One Model.md>) | Live Walkthrough: Three Layers Competing on One Model | ~1 min |
| 03 | [Override (Clobber) vs Merge (Additive) Configs](<03. Override Clobber vs Merge Additive Configs.md>) | Override (Clobber) vs Merge (Additive) Configs | ~1 min |
| 04 | [Essential General vs Databricks Config Reference](<04. Essential General vs Databricks Config Reference.md>) | Essential General vs Databricks Config Reference | ~1 min |
| 05 | [Dynamic Configs with Jinja](<05. Dynamic Configs with Jinja.md>) | Dynamic Configs with Jinja | ~1 min |
| 06 | [How to Inspect the Final Resolved Config](<06. How to Inspect the Final Resolved Config.md>) | How to Inspect the Final Resolved Config | ~1 min |
| 07 | [Common Config Pitfalls & Key Takeaways](<07. Common Config Pitfalls & Key Takeaways.md>) | Common Config Pitfalls; Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [12. Configs And Their Precedence.md](<12. Configs And Their Precedence.md>).
