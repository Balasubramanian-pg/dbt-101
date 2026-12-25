# var(), env_var(), and target

Hardcoding dates, credentials, catalog names, or environment checks directly into SQL makes a dbt project impossible to run safely across local development, CI, and production. dbt solves this with three built-in Jinja tools: **`var()`** for parameterized business/project values, **`env_var()`** for secrets and runtime environment settings, and **`target`** for inspecting the active Databricks connection profile.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Quick Comparison: When to Use Each](<01. Quick Comparison When to Use Each.md>) | Quick Comparison: When to Use Each | ~1 min |
| 02 | [`var()`: Project and Runtime Parameters](<02. var Project and Runtime Parameters.md>) | `var()`: Project and Runtime Parameters | ~1 min |
| 03 | [`env_var()`: Secrets and External Environment Context](<03. env_var Secrets and External Environment Context.md>) | `env_var()`: Secrets and External Environment Context | ~2 min |
| 04 | [`target`: Inspecting the Active Connection Profile](<04. target Inspecting the Active Connection Profile.md>) | `target`: Inspecting the Active Connection Profile | ~1 min |
| 05 | [Choosing Between All Three in Practice](<05. Choosing Between All Three in Practice.md>) | Choosing Between All Three in Practice | ~1 min |
| 06 | [Common Mistakes](<06. Common Mistakes.md>) | Common Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [24. Var Env Var And Target.md](<24. Var Env Var And Target.md>).
