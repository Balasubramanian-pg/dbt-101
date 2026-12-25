# Setting Up dbt with Databricks: profiles.yml, SQL Warehouses, and Authentication

Connecting dbt to Databricks requires three pieces: a running compute endpoint (ideally a Databricks SQL Warehouse), a `profiles.yml` configuration file linking your project to a Unity Catalog target, and a secure authentication method (OAuth for humans and CI/CD, with PATs reserved for legacy use). Once configured, `dbt debug` verifies the full path from your laptop or runner straight into Unity Catalog.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Prerequisites and Unity Catalog Permissions](<01. Prerequisites and Unity Catalog Permissions.md>) | Prerequisites and Unity Catalog Permissions | ~1 min |
| 02 | [Choosing and Configuring a Databricks SQL Warehouse](<02. Choosing and Configuring a Databricks SQL Warehouse.md>) | Choosing and Configuring a Databricks SQL Warehouse | ~1 min |
| 03 | [How `profiles.yml` Works](<03. How profiles.yml Works.md>) | How `profiles.yml` Works | ~2 min |
| 04 | [Authentication Methods on Databricks](<04. Authentication Methods on Databricks.md>) | Authentication Methods on Databricks | ~2 min |
| 05 | [Production-Ready Multi-Environment `profiles.yml`](<05. Production-Ready Multi-Environment profiles.yml.md>) | Production-Ready Multi-Environment `profiles.yml` | ~1 min |
| 06 | [Tuning `threads`, `session_properties`, and `query_tags` & Step-by-Step Verification and Testing](<06. Tuning threads, session_properties, and query_tags & Step-by-Step Verification.md>) | Tuning `threads`, `session_properties`, and `query_tags`; Step-by-Step Verification and Testing | ~1 min |
| 07 | [Troubleshooting Common Setup Errors & Key Takeaways](<07. Troubleshooting Common Setup Errors & Key Takeaways.md>) | Troubleshooting Common Setup Errors; Key Takeaways | ~2 min |

**Total estimated reading time:** ~10 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [03. Setup dbt Databricks Profiles Yml SQL Warehouse Authentication.md](<03. Setup dbt Databricks Profiles Yml SQL Warehouse Authentication.md>).
