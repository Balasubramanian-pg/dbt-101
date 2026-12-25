# Custom Schemas, Aliases, and Unity Catalog Mapping

Every dbt model ultimately lands as a three-part Unity Catalog identifier in Databricks: **`<catalog>.<schema>.<table>`**. dbt controls each of those three segments through a dedicated config key and a matching Jinja macro: **`database`** (Unity Catalog catalog), **`schema`** (Unity Catalog schema), and **`alias`** (table or view name).

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [How dbt Maps to Unity Catalog's Three-Level Namespace](<01. How dbt Maps to Unity Catalog s Three-Level Namespace.md>) | How dbt Maps to Unity Catalog's Three-Level Namespace | ~1 min |
| 02 | [Custom Schemas and the Default Concatenation Behavior](<02. Custom Schemas and the Default Concatenation Behavior.md>) | Custom Schemas and the Default Concatenation Behavior | ~2 min |
| 03 | [Custom Catalogs (`database`) in Multi-Catalog Unity Catalog Architectures](<03. Custom Catalogs database in Multi-Catalog Unity Catalog Architectures.md>) | Custom Catalogs (`database`) in Multi-Catalog Unity Catalog Architectures | ~1 min |
| 04 | [Aliases: Decoupling dbt Model Names from Table Names](<04. Aliases Decoupling dbt Model Names from Table Names.md>) | Aliases: Decoupling dbt Model Names from Table Names | ~1 min |
| 05 | [Using `catalogs.yml` for Iceberg and Unity Catalog Integrations](<05. Using catalogs.yml for Iceberg and Unity Catalog Integrations.md>) | Using `catalogs.yml` for Iceberg and Unity Catalog Integrations | ~1 min |
| 06 | [Governance Benefits of Clean Schema Design](<06. Governance Benefits of Clean Schema Design.md>) | Governance Benefits of Clean Schema Design | ~1 min |
| 07 | [Troubleshooting Common Mapping Errors & Key Takeaways](<07. Troubleshooting Common Mapping Errors & Key Takeaways.md>) | Troubleshooting Common Mapping Errors; Key Takeaways | ~2 min |

**Total estimated reading time:** ~9 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [13. Custom Schemas Aliases And Unity Catalog Mapping.md](<13. Custom Schemas Aliases And Unity Catalog Mapping.md>).
