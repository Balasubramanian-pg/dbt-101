# Model Versions, Groups, Access, and dbt Mesh

When a single dbt project grows to hundreds of models owned by multiple teams, shared tables begin behaving like **APIs**: producers need freedom to refactor logic, while consumers depend on stable schemas that do not break without warning. dbt enforces those team boundaries using four governance features that work together: **groups**, **access modifiers**, **model contracts**, and **model versions**, culminating in multi-project **dbt Mesh**.

*(Note: Governance features apply strictly to **models**—not sources, seeds, or snapshots—because raw and historical objects change shape differently over time. Do not adopt strict governance too early while schemas are still changing daily.)*

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The Four Governance Pillars](<01. The Four Governance Pillars.md>) | The Four Governance Pillars | ~1 min |
| 02 | [Groups: Defining Ownership Boundaries](<02. Groups Defining Ownership Boundaries.md>) | Groups: Defining Ownership Boundaries | ~1 min |
| 03 | [Access Modifiers: Controlling Who Can `ref()` What](<03. Access Modifiers Controlling Who Can ref What.md>) | Access Modifiers: Controlling Who Can `ref()` What | ~1 min |
| 04 | [Model Versions: Zero-Surprise Breaking Changes](<04. Model Versions Zero-Surprise Breaking Changes.md>) | Model Versions: Zero-Surprise Breaking Changes | ~2 min |
| 05 | [dbt Mesh: Scaling Beyond One Monolith Project](<05. dbt Mesh Scaling Beyond One Monolith Project.md>) | dbt Mesh: Scaling Beyond One Monolith Project | ~1 min |
| 06 | [Common Governance Mistakes](<06. Common Governance Mistakes.md>) | Common Governance Mistakes | ~1 min |
| 07 | [Key Takeaways](<07. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~8 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [39. Model Versions Groups Access And dbt Mesh.md](<39. Model Versions Groups Access And dbt Mesh.md>).
