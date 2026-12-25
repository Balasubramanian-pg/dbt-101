# CI/CD, Git, Slim CI, --defer, and dbt clone

Rebuilding an entire 400-model Databricks warehouse on every pull request wastes Photon DBUs and forces engineers to wait 30 minutes for code reviews. Modern dbt **CI/CD** solves this with **Git-based PR workflows**, **Slim CI** (`state:modified+`), **deferral** (`--defer`), and **zero-copy Delta shallow clones** (`dbt clone`)—testing only what changed, safely isolated inside ephemeral schemas, in seconds to a few minutes.

## How to Study This Chapter

This chapter breaks the original guide into **6 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [The Three-Tier CI/CD Strategy](<01. The Three-Tier CI CD Strategy.md>) | The Three-Tier CI/CD Strategy | ~1 min |
| 02 | [How Slim CI Works Step by Step](<02. How Slim CI Works Step by Step.md>) | How Slim CI Works Step by Step | ~1 min |
| 03 | [`dbt clone`: Zero-Copy Delta Shallow Clones](<03. dbt clone Zero-Copy Delta Shallow Clones.md>) | `dbt clone`: Zero-Copy Delta Shallow Clones | ~1 min |
| 04 | [Complete GitHub Actions Slim CI Workflow (Databricks)](<04. Complete GitHub Actions Slim CI Workflow Databricks.md>) | Complete GitHub Actions Slim CI Workflow (Databricks) | ~1 min |
| 05 | [Subtle `state:modified` Gotchas](<05. Subtle state modified Gotchas.md>) | Subtle `state:modified` Gotchas | ~1 min |
| 06 | [Key Takeaways](<06. Key Takeaways.md>) | Key Takeaways | ~1 min |

**Total estimated reading time:** ~6 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [36. CI CD Git Slim CI Defer Clone.md](<36. CI CD Git Slim CI Defer Clone.md>).
