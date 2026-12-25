# Jinja: Variables, Loops, and Conditionals

**Jinja** is the templating engine embedded inside dbt SQL and YAML files. It turns static SQL into programmable templates using variables, loops, and conditionals. Crucially, Jinja executes at **compile time** on your machine or CI runner: Databricks never sees Jinja syntax, only the pure rendered SQL written into `target/compiled/` and `target/run/`.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The Three Jinja Delimiters](<01. The Three Jinja Delimiters.md>) | The Three Jinja Delimiters | ~1 min |
| 02 | [Variables: `{% set %}`, `var()`, and `env_var()`](<02. Variables {% set %}, var , and env_var.md>) | Variables: `{% set %}`, `var()`, and `env_var()` | ~1 min |
| 03 | [Loops (`{% for ... in ... %}`)](<03. Loops {% for ... in ... %}.md>) | Loops (`{% for ... in ... %}`) | ~1 min |
| 04 | [Conditionals (`{% if %}`, `{% elif %}`, `{% else %}`)](<04. Conditionals {% if %}, {% elif %}, {% else %}.md>) | Conditionals (`{% if %}`, `{% elif %}`, `{% else %}`) | ~1 min |
| 05 | [Handy Built-In Jinja Filters](<05. Handy Built-In Jinja Filters.md>) | Handy Built-In Jinja Filters | ~1 min |
| 06 | [Keeping Jinja Clean and dbt v2-Friendly & Common Jinja Mistakes](<06. Keeping Jinja Clean and dbt v2-Friendly & Common Jinja Mistakes.md>) | Keeping Jinja Clean and dbt v2-Friendly; Common Jinja Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [21. Jinja Variables Loops Conditionals.md](<21. Jinja Variables Loops Conditionals.md>).
