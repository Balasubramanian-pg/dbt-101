# Unit Tests

**Unit tests** verify your model's *SQL transformation logic* using tiny, handcrafted mock inputs and expected outputs, before the model ever runs against real production data. While **data tests** check whether real Databricks data looks healthy *after* a build, **unit tests** check whether your `CASE` statements, window functions, joins, and edge-case calculations behave accurately *before* materializing a table.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Unit Tests vs Data Tests](<01. Unit Tests vs Data Tests.md>) | Unit Tests vs Data Tests | ~1 min |
| 02 | [Anatomy of a Unit Test (YAML)](<02. Anatomy of a Unit Test YAML.md>) | Anatomy of a Unit Test (YAML) | ~1 min |
| 03 | [The Three Mock Data Formats (`dict`, `csv`, `sql`)](<03. The Three Mock Data Formats dict, csv, sql.md>) | The Three Mock Data Formats (`dict`, `csv`, `sql`) | ~1 min |
| 04 | [Unit Testing Incremental Models and Macros (`overrides:`)](<04. Unit Testing Incremental Models and Macros overrides.md>) | Unit Testing Incremental Models and Macros (`overrides:`) | ~1 min |
| 05 | [Selecting and Running Unit Tests](<05. Selecting and Running Unit Tests.md>) | Selecting and Running Unit Tests | ~1 min |
| 06 | [Common Unit Test Mistakes](<06. Common Unit Test Mistakes.md>) | Common Unit Test Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [16. Unit Tests.md](<16. Unit Tests.md>).
