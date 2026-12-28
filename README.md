# AI Receipt Expert

> **Tested v2 candidate available:** [Explore the updated workflow, architecture and automated tests](https://github.com/saadahmedkhan1/ai-receipt-expert/tree/portfolio/receipt-validation-v2). The [GitHub Actions offline checks](https://github.com/saadahmedkhan1/ai-receipt-expert/actions/workflows/offline-tests.yml) succeeded on the review branch; live integration remains unverified. This default branch retains the earlier workflow for reference.

**Receipt OCR, AI-assisted data extraction and expense analytics**

`n8n` · `Make.com` · `Google Vision OCR` · `OpenAI` · `Google Sheets` · `Looker Studio`

[Watch the demo](https://www.youtube.com/watch?v=MTVZdLvHRkE) · [Workflow files](#workflow-files) · [Setup](#setup) · [Validation & limitations](#validation-and-limitations)

## Problem and solution

Receipts are unstructured documents; manually entering transaction details and categorising expenses is repetitive. This portfolio project demonstrates how an automation workflow can turn receipt images into structured records and a reporting dashboard. Two implementations are provided: n8n and Make.com.

## Workflow architecture

~~~mermaid
flowchart TD
  A[Receipt image in Google Drive] --> B[Google Vision OCR]
  B --> C[OpenAI structured extraction]
  C --> D[JSON transaction record]
  D --> E[Google Sheets]
  E --> F[Looker Studio dashboard]
~~~

| Stage | Responsibility |
| --- | --- |
| Intake | Detect a new receipt image in a Google Drive folder |
| OCR | Extract text through Google Vision API |
| Parsing | Identify date, vendor, total amount and expense category with OpenAI |
| Storage | Structure the extracted fields and append a transaction to Google Sheets |
| Reporting | Visualise expenditure, category breakdowns and vendors in Looker Studio |

## Dashboard example

![Existing Looker Studio expense dashboard](dashboard-screenshot.png)

The dashboard shows expenditure totals, category breakdowns and merchant analysis. This is a demonstration screenshot, not a live financial service.

## Workflow files

| Implementation | File | Deployment considerations |
| --- | --- | --- |
| n8n | [n8n-workflow-blueprint.json](n8n-workflow-blueprint.json) | Self-hosting or managed n8n; hosting and API usage may incur costs |
| Make.com | [make-blueprint.json](make-blueprint.json) | Managed orchestration; execution and API usage depend on plan and consumption |

## Setup

1. Choose one workflow implementation and import its JSON blueprint into n8n or Make.com respectively.
2. Configure your own Google Drive, Google Vision, OpenAI and Google Sheets credentials/connections. Never commit credentials or tokens.
3. Set the input folder and spreadsheet to your own test resources; confirm the fields and mappings match the workflow.
4. Execute the workflow with a synthetic or redacted receipt and review the extracted values before enabling scheduled or automatic processing.
5. Connect the resulting spreadsheet to Looker Studio to build a dashboard.

## Validation and limitations

This is a portfolio automation, not a production accounting system. OCR and LLM extraction can misread dates, totals, currencies or vendors. API availability, quotas and costs also affect execution. Real receipts may contain sensitive information; use only authorised data and approved providers.

Suggested acceptance checks before deployment:

- Compare date, vendor, amount and category against known test receipts.
- Check behaviour with unreadable images, missing fields and API failures.
- Check duplicate receipt handling and whether manual review is needed.
- Confirm spreadsheet records match the dashboard totals.

These are recommended checks, not claims of completed test coverage.

---

Built by [Saad Umar Ahmed Khan](https://github.com/saadahmedkhan1). See [LICENSE](LICENSE).
