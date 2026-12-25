# Delta Tuning: Liquid Clustering, Partitioning, and File Formats

On Databricks, SQL logic is only half the performance story. How dbt lays out your **Delta Lake** or **Apache Iceberg** files in cloud storage determines whether a Photon query skips 98% of files in milliseconds or scans terabytes unnecessarily. `dbt-databricks` exposes physical layout controls directly inside model configs: **`liquid_clustered_by`**, **`auto_liquid_cluster`**, **`partition_by`**, **`zorder`**, **`file_format`**, **`skip_optimize`**, and **`tblproperties`**.

## How to Study This Chapter

This chapter breaks the original guide into **7 focused files** so you can study one concept at a time in order:

| # | Topic File | Covers | Est. Time |
| :--- | :--- | :--- | :--- |
| 01 | [Layout Options Side by Side](<01. Layout Options Side by Side.md>) | Layout Options Side by Side | ~1 min |
| 02 | [Liquid Clustering (`liquid_clustered_by`)](<02. Liquid Clustering liquid_clustered_by.md>) | Liquid Clustering (`liquid_clustered_by`) | ~1 min |
| 03 | [Automatic Liquid Clustering (`auto_liquid_cluster`)](<03. Automatic Liquid Clustering auto_liquid_cluster.md>) | Automatic Liquid Clustering (`auto_liquid_cluster`) | ~1 min |
| 04 | [Controlling Post-Run `OPTIMIZE` (`skip_optimize`)](<04. Controlling Post-Run OPTIMIZE skip_optimize.md>) | Controlling Post-Run `OPTIMIZE` (`skip_optimize`) | ~1 min |
| 05 | [Legacy `partition_by` and `zorder` (When You Still See Them) & `file_format`, Delta Lake, Apache Iceberg, and UniForm](<05. Legacy partition_by and zorder When You Still See Them & file_format, Delta.md>) | Legacy `partition_by` and `zorder` (When You Still See Them); `file_format`, Delta Lake, Apache Iceberg, and UniForm | ~1 min |
| 06 | [High-Leverage `tblproperties` and `compression`](<06. High-Leverage tblproperties and compression.md>) | High-Leverage `tblproperties` and `compression` | ~1 min |
| 07 | [Practical Delta Tuning Checklist & Key Takeaways](<07. Practical Delta Tuning Checklist & Key Takeaways.md>) | Practical Delta Tuning Checklist; Key Takeaways | ~1 min |

**Total estimated reading time:** ~7 min

## Full Original Guide

The complete, unsplit original document is kept alongside these files for reference: [32. Delta Tuning Liquid Clustering Partitioning File Format.md](<32. Delta Tuning Liquid Clustering Partitioning File Format.md>).
