# Artifacts, manifest.json, run_results.json, Logs, and Debugging

Every time dbt runs, it leaves behind a rich trail of **JSON metadata artifacts**, **rendered SQL files**, and **execution logs** inside `target/` and `logs/`. Learning to read these outputs turns debugging from guesswork into fast root-cause analysis and unlocks automated CI/CD, alerting, SLA tracking, and Databricks cost observability.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Complete Map of dbt Artifacts (`target/`)](<01. Complete Map of dbt Artifacts target.md>) | Complete Map of dbt Artifacts (`target/`) | ~1 min |
| 02 | [Inside `manifest.json` (The Project Brain)](<02. Inside manifest.json The Project Brain.md>) | Inside `manifest.json` (The Project Brain) | ~1 min |
| 03 | [Inside `run_results.json` (Execution Telemetry)](<03. Inside run_results.json Execution Telemetry.md>) | Inside `run_results.json` (Execution Telemetry) | ~1 min |
| 04 | [Ready-to-Use Artifact Audit One-Liners](<04. Ready-to-Use Artifact Audit One-Liners.md>) | Ready-to-Use Artifact Audit One-Liners | ~1 min |
| 05 | [Reading Logs and Controlling Verbosity](<05. Reading Logs and Controlling Verbosity.md>) | Reading Logs and Controlling Verbosity | ~1 min |
| 06 | [Connecting dbt Logs to Databricks System Tables](<06. Connecting dbt Logs to Databricks System Tables.md>) | Connecting dbt Logs to Databricks System Tables | ~1 min |
| 07 | [Systematic 5-Step Debugging Playbook to Key Takeaways](<07. Systematic 5-Step Debugging Playbook to Key Takeaways.md>) | Systematic 5-Step Debugging Playbook; Common Debugging Mistakes; Key Takeaways | ~3 min |

**Total estimated reading time:** ~9 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [37. Artifacts Manifest Json Run Results Json Logs Debugging.md](<37. Artifacts Manifest Json Run Results Json Logs Debugging.md>).
