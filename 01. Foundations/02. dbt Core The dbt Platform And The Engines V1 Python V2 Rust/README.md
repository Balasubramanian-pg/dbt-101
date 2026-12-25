# dbt Core, the dbt Platform, and the Engines (v1 Python vs v2 Rust)

Understanding dbt in 2026 requires separating three distinct concepts: the *authoring layer* (the SQL, YAML, and Jinja files you write), the *execution engine* (the compiler that parses and runs those files), and the *platform* (the managed infrastructure wrapped around the engine). Most confusion around dbt naming comes from major 2025 and 2026 releases that replaced the Python runtime with a Rust engine, merged dbt Labs with Fivetran, and reshaped product names.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The Three-Layer Mental Model & Timeline and Naming Changes (2025 to 2026)](<01. The Three-Layer Mental Model & Timeline and Naming Changes 2025 to 2026.md>) | The Three-Layer Mental Model; Timeline and Naming Changes (2025 to 2026) | ~2 min |
| 02 | [dbt v1: The Original Python Engine](<02. dbt v1 The Original Python Engine.md>) | dbt v1: The Original Python Engine | ~1 min |
| 03 | [dbt v2: The Rust Engine (Formerly Fusion)](<03. dbt v2 The Rust Engine Formerly Fusion.md>) | dbt v2: The Rust Engine (Formerly Fusion) | ~3 min |
| 04 | [The dbt Platform (Formerly dbt Cloud)](<04. The dbt Platform Formerly dbt Cloud.md>) | The dbt Platform (Formerly dbt Cloud) | ~2 min |
| 05 | [Licensing Overview](<05. Licensing Overview.md>) | Licensing Overview | ~1 min |
| 06 | [Installation, Coexistence, and Migration Commands](<06. Installation, Coexistence, and Migration Commands.md>) | Installation, Coexistence, and Migration Commands | ~1 min |
| 07 | [Choosing the Right Setup & Key Takeaways](<07. Choosing the Right Setup & Key Takeaways.md>) | Choosing the Right Setup; Key Takeaways | ~2 min |

**Total estimated reading time:** ~12 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [02. dbt Core The dbt Platform And The Engines V1 Python V2 Rust.md](<02. dbt Core The dbt Platform And The Engines V1 Python V2 Rust.md>).
