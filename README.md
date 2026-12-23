# dbt-101

**Foundations**
1. What dbt is: the T in ELT, and how it compiles SQL for Databricks to run
2. dbt Core, the dbt platform and the engines: v1 is Python-based, v2 is the newer Rust-based generation
3. Setup: `dbt-databricks`, `profiles.yml`, SQL warehouse, authentication
4. Project structure and `dbt_project.yml`
5. Core commands: `debug`, `run`, `test`, `build`, `compile`

**Modeling basics**

6. Models as `SELECT` statements
7. `ref()` and the DAG
8. Sources and `source()`
9. Seeds
10. Layering: staging, intermediate, marts
11. Materializations: view, table, ephemeral
12. Configs and their precedence
13. Custom schemas, aliases, and Unity Catalog mapping

**Quality and docs**

14. Generic data tests
15. Singular and custom generic tests
16. Unit tests
17. Test severity, thresholds, stored failures
18. Source freshness
19. Model contracts and constraints
20. Documentation, lineage and exposures

**Jinja and reuse**

21. Jinja: variables, loops, conditionals
22. Macros
23. Packages such as `dbt_utils`
24. `var()`, `env_var()` and `target`
25. Hooks, operations and grants

**Advanced building**

26. Incremental models and `is_incremental()`
27. Strategies: append, merge, `replace_where`, `insert_overwrite`, microbatch
28. Schema changes and full refreshes
29. Snapshots (SCD Type 2)
30. Materialized views and streaming tables
31. Python models on PySpark
32. Delta tuning: liquid clustering, partitioning, file format

**Production**

33. Node selection: `+`, tags, state
34. Dev, test and prod environments
35. Orchestration with Lakeflow Jobs or dbt platform jobs
36. CI/CD: Git, slim CI, `defer`, `clone`
37. Artifacts (`manifest.json`, `run_results.json`), logs, debugging
38. Performance and cost: threads, warehouse sizing, query history

**Scale and governance**

39. Model versions, groups, access and dbt Mesh
40. Semantic Layer and metrics

Learn them in order. After topic 20 you can build a real project, so do that before starting Jinja.
