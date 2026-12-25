# Test Severity, Thresholds, and Stored Failures

By default, a single bad row fails a dbt test with an **error**, halting downstream models inside `dbt build` and discarding the failing rows after printing a count. Real production pipelines need finer control: graduating noisy checks from warnings to errors, tolerating minor rounding or known edge cases with row-count thresholds, and saving failing records into Databricks so on-call engineers can inspect the root cause immediately.

## How to Study This Chapter

This chapter breaks the original guide into **6 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Severity: `error` vs `warn`](<01. Severity error vs warn.md>) | Severity: `error` vs `warn` | ~1 min |
| 02 | [Thresholds: `error_if`, `warn_if`, `fail_calc`, and `limit`](<02. Thresholds error_if, warn_if, fail_calc, and limit.md>) | Thresholds: `error_if`, `warn_if`, `fail_calc`, and `limit` | ~2 min |
| 03 | [Storing Failing Rows (`store_failures` and `store_failures_as`)](<03. Storing Failing Rows store_failures and store_failures_as.md>) | Storing Failing Rows (`store_failures` and `store_failures_as`) | ~1 min |
| 04 | [Auditing Silent Warnings and Reviewing Failures](<04. Auditing Silent Warnings and Reviewing Failures.md>) | Auditing Silent Warnings and Reviewing Failures | ~1 min |
| 05 | [Common Pitfalls](<05. Common Pitfalls.md>) | Common Pitfalls | ~1 min |
| 06 | [Key Takeaways](<06. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [17. Test Severity Thresholds Stored Failures.md](<17. Test Severity Thresholds Stored Failures.md>).
