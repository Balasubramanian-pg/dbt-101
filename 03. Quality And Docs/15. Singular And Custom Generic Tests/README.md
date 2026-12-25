# Singular and Custom Generic Tests

The four built-in generic tests (`unique`, `not_null`, `accepted_values`, `relationships`) cover basic relational hygiene, yet real business bugs hide inside domain rules: *net revenue exceeded gross revenue*, *Stripe payouts stopped matching orders*, *end date precedes start date*, or *malformed email strings slipped past staging*. dbt handles those checks with **singular tests** (one-off SQL queries) and **custom generic tests** (reusable parameterized Jinja test macros).

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Singular vs Custom Generic vs Unit Tests](<01. Singular vs Custom Generic vs Unit Tests.md>) | Singular vs Custom Generic vs Unit Tests | ~1 min |
| 02 | [Singular Data Tests (One-Off Assertions)](<02. Singular Data Tests One-Off Assertions.md>) | Singular Data Tests (One-Off Assertions) | ~1 min |
| 03 | [Custom Generic Tests (Reusable Macros)](<03. Custom Generic Tests Reusable Macros.md>) | Custom Generic Tests (Reusable Macros) | ~2 min |
| 04 | [Selecting, Running, and Debugging Custom Tests](<04. Selecting, Running, and Debugging Custom Tests.md>) | Selecting, Running, and Debugging Custom Tests | ~1 min |
| 05 | [Best Practices for Databricks Cost and Reliability](<05. Best Practices for Databricks Cost and Reliability.md>) | Best Practices for Databricks Cost and Reliability | ~1 min |
| 06 | [Common Mistakes](<06. Common Mistakes.md>) | Common Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [15. Singular And Custom Generic Tests.md](<15. Singular And Custom Generic Tests.md>).
