# Seeds

**Seeds** are small, static CSV files stored inside your dbt project's `seeds/` directory. Running `dbt seed` (or `dbt build`) loads each CSV into Databricks as a Unity Catalog Delta table that you can document, test, and reference downstream with `{{ ref('seed_name') }}`.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [When to Use Seeds (and When Not To)](<01. When to Use Seeds and When Not To.md>) | When to Use Seeds (and When Not To) | ~1 min |
| 02 | [Creating and Loading a Seed](<02. Creating and Loading a Seed.md>) | Creating and Loading a Seed | ~1 min |
| 03 | [Configuring Seeds (`dbt_project.yml` and YAML Properties)](<03. Configuring Seeds dbt_project.yml and YAML Properties.md>) | Configuring Seeds (`dbt_project.yml` and YAML Properties) | ~2 min |
| 04 | [Referencing Seeds Downstream](<04. Referencing Seeds Downstream.md>) | Referencing Seeds Downstream | ~1 min |
| 05 | [Updating Seeds: Truncate vs `--full-refresh` & Databricks Alternatives for Larger Static Files](<05. Updating Seeds Truncate vs --full-refresh & Databricks Alternatives for Larger.md>) | Updating Seeds: Truncate vs `--full-refresh`; Databricks Alternatives for Larger Static Files | ~1 min |
| 06 | [Seed Behavior Changes in dbt v2 & Common Seed Mistakes](<06. Seed Behavior Changes in dbt v2 & Common Seed Mistakes.md>) | Seed Behavior Changes in dbt v2; Common Seed Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [09. Seeds.md](<09. Seeds.md>).
