# Models as SELECT Statements

In dbt, a **model** is a single `.sql` file inside `models/` containing one `SELECT` statement (optionally preceded by a `WITH` clause and Jinja config/logic). You describe *what* the output dataset looks like; dbt wraps that `SELECT` in the right Databricks DDL or DML (`CREATE OR REPLACE VIEW`, `CREATE OR REPLACE TABLE`, `MERGE INTO`, and so on) automatically.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The Core Rule: One File, One Model, One `SELECT`](<01. The Core Rule One File, One Model, One SELECT.md>) | The Core Rule: One File, One Model, One `SELECT` | ~1 min |
| 02 | [Anatomy of a Well-Structured dbt SQL Model](<02. Anatomy of a Well-Structured dbt SQL Model.md>) | Anatomy of a Well-Structured dbt SQL Model | ~2 min |
| 03 | [Rules Every Model SQL File Must Follow](<03. Rules Every Model SQL File Must Follow.md>) | Rules Every Model SQL File Must Follow | ~2 min |
| 04 | [Databricks SQL Idioms Inside dbt Models](<04. Databricks SQL Idioms Inside dbt Models.md>) | Databricks SQL Idioms Inside dbt Models | ~1 min |
| 05 | [SQL Models vs Ephemeral vs Python Models](<05. SQL Models vs Ephemeral vs Python Models.md>) | SQL Models vs Ephemeral vs Python Models | ~1 min |
| 06 | [Previewing, Linting, and Formatting Models](<06. Previewing, Linting, and Formatting Models.md>) | Previewing, Linting, and Formatting Models | ~1 min |
| 07 | [Common Beginner Mistakes & Key Takeaways](<07. Common Beginner Mistakes & Key Takeaways.md>) | Common Beginner Mistakes; Key Takeaways | ~2 min |

**Total estimated reading time:** ~10 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [06. Models As SELECT Statements.md](<06. Models As SELECT Statements.md>).
