---
title: A working workflow
headingAliases: connect--understand--improve-memory--verify-changes=connect-understand-improve-memory-verify-changes
tocTitleId: toc-title
---

## Connect → Understand → Improve Memory → Verify Changes

[Legacy heading](#connect--understand--improve-memory--verify-changes).
[Contents](#toc-title). [Example download](/sample.txt).

Use setProperties to add evidence. Read the [workflow failure rule](@ref/schema:WorkflowFailure#field-retryable).

## Start with a workflow {#first-workflow}

Read the [local guide](./guides/local-development.md).

```sh
echo hello
```

```mermaid
flowchart LR
  accTitle: Workflow stages
  A[Plan the work] --> B[Run the workflow] --> C[Check the result]
```
