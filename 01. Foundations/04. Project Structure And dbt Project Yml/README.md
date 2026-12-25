# Project Structure and dbt_project.yml

Every dbt project is a Git-tracked folder organized around one required manifest file: `dbt_project.yml`. Together, the directory layout and `dbt_project.yml` define where dbt looks for code, which defaults apply to each model layer, how packages and hooks behave, and how Unity Catalog schemas are assigned across environments.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Standard dbt Project Layout](<01. Standard dbt Project Layout.md>) | Standard dbt Project Layout | ~2 min |
| 02 | [Anatomy of `dbt_project.yml`](<02. Anatomy of dbt_project.yml.md>) | Anatomy of `dbt_project.yml` | ~2 min |
| 03 | [Configuration Precedence Rules](<03. Configuration Precedence Rules.md>) | Configuration Precedence Rules | ~1 min |
| 04 | [The `+schema` Gotcha and `generate_schema_name`](<04. The +schema Gotcha and generate_schema_name.md>) | The `+schema` Gotcha and `generate_schema_name` | ~1 min |
| 05 | [Packages (`packages.yml` and `package-lock.yml`)](<05. Packages packages.yml and package-lock.yml.md>) | Packages (`packages.yml` and `package-lock.yml`) | ~1 min |
| 06 | [What Changed for `dbt_project.yml` in dbt v2](<06. What Changed for dbt_project.yml in dbt v2.md>) | What Changed for `dbt_project.yml` in dbt v2 | ~1 min |
| 07 | [Common Project Structure Mistakes & Key Takeaways](<07. Common Project Structure Mistakes & Key Takeaways.md>) | Common Project Structure Mistakes; Key Takeaways | ~1 min |

**Total estimated reading time:** ~9 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [04. Project Structure And dbt Project Yml.md](<04. Project Structure And dbt Project Yml.md>).
