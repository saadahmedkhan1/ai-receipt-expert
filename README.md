# AI Receipt Expert

**Receipt processing, structured transaction extraction and reporting automation.**

[![Offline workflow checks](https://github.com/saadahmedkhan1/ai-receipt-expert/actions/workflows/offline-tests.yml/badge.svg?branch=portfolio%2Freceipt-validation-v2)](https://github.com/saadahmedkhan1/ai-receipt-expert/actions/workflows/offline-tests.yml)

[Workflow export](n8n-workflow-blueprint.json) · [Test suite](tests/workflow.test.cjs) · [Verified CI run](https://github.com/saadahmedkhan1/ai-receipt-expert/actions/runs/52387423864)

## Problem and approach

Manually transferring receipt data into a spreadsheet is slow and error-prone. The workflow accepts an image from Google Drive, extracts text using Google Vision OCR, uses an LLM to map the text to a transaction, validates the result, and records the transaction in Google Sheets. Looker Studio can use the sheet for reporting.

## Architecture — validation v2

```mermaid
flowchart LR
    A[Drive file trigger] --> B[Download image]
    B --> C[Validate and encode image]
    C --> D[Google Vision OCR]
    D --> E[Validate OCR]
    E --> F[OpenAI structured extraction]
    F --> G[Validate receipt]
    G --> H[Upsert by receipt ID]
    H --> I[Move processed image]
    E -. missing or invalid .-> J[Stop for review]
    G -. invalid .-> J
```

| Stage | Design decision |
|---|---|
| File identity | The Drive file ID is used as the spreadsheet matching key; product names are not unique. |
| Image intake | Supported MIME types and size bounds are checked before encoding. |
| OCR | Empty, oversized or error responses stop execution. |
| AI extraction | Missing fields must remain null; dates and totals are not invented. |
| Validation | ISO date, numeric amount, currency format, vendor and category are checked; formula-like strings are neutralized. |
| Archive | File moving follows successful spreadsheet writing, not failed validation. |

## Reproduce the offline tests

No n8n instance, API credentials or real receipt data are required. The tests execute the JavaScript embedded in the exported workflow using synthetic fixtures and mocked node context.

```bash
node --test tests/workflow.test.cjs
```

The GitHub Actions workflow runs the same command on pushes and pull requests. The suite checks graph configuration, file identity, input handling, invalid dates and totals, unsafe spreadsheet prefixes, missing OCR, and multiple images. Additional simulations chain the real Code-node functions with mock OCR/model responses and an in-memory ledger: retry upsert, distinct receipts, failed validation and failed sheet writes. A limited high-confidence literal secret-pattern guard scans the n8n export; it is not a full security audit.

### Synthetic example

| Field | Example input | Expected output |
|---|---|---|
| Receipt ID | file_1 | file_1 |
| Vendor | Synthetic Market | Synthetic Market |
| Date | 2026-12-28 | 2026-12-28 |
| Amount | 12.34 (string) | 12.34 (number) |
| Currency | EUR | EUR |
| Date missing | null | Validation stops; no archive |

## Technical walkthrough — reproducible without credentials

**Quick demo:** run `node --test --test-name-pattern="synthetic demo" tests/workflow.test.cjs` to select the synthetic demonstration case, or open the [verified demonstration run](https://github.com/saadahmedkhan1/ai-receipt-expert/actions/runs/52387423864) and expand the test step to see the JSON diagnostic. No external API calls are made.

1. Open the export and locate the Code nodes: image encoding, Validate OCR, and Validate Receipt. In the test file, the `run()` helper extracts their real JavaScript from the JSON export and supplies the same input shape with mock node context.
2. Run `node --test tests/workflow.test.cjs` from the repository root, or open Actions → Offline workflow checks → a successful run. The same command runs in CI; the workflow can also be started manually from the Actions page.
3. Follow the mock pipeline: synthetic image → mocked OCR text → mocked structured extraction → receipt validation → in-memory sheet upsert → simulated archive. A repeated file ID retains one ledger row; a distinct file ID adds a separate row.
4. Review the rejection cases (invalid dates, invalid totals, malformed OCR, simulated sheet failure). They check that the mock ledger is not written or archived after a failed validation or write. The graph checks separately verify the actual export's intended order.
5. The Make configuration check validates the placeholder resources, raw worksheet writes and absence of saved connection bindings. It is not a Make execution or import test.

**Engineering decisions:** LLMs can suggest fields, but deterministic validation makes malformed data fail closed. File IDs improve retry behavior; they do not detect identical content in different uploads. Spreadsheet formula protection and configured credentials reduce avoidable security risks. The historical implementation remains available on [main](https://github.com/saadahmedkhan1/ai-receipt-expert/tree/main).

## Optional integration setup

1. Import the inactive n8n export into a test instance.
2. Configure Google Drive, Google Vision (HTTP Query Auth with parameter name key), OpenAI, and Google Sheets credentials through n8n's credential manager. Never embed keys in public JSON.
3. Set source and archive folders, sheet and the Receipt ID column. Use authorized synthetic receipts in test resources.
4. Check successful and failed executions before considering activation.

## Evidence and limitations

The offline CI run is verified; live n8n, OCR/LLM behavior, spreadsheet writes and Drive moves have not been independently integration-tested for this revision. The risk of hallucinated but structurally valid extracted values remains; reconcile against original receipts for financial use. Matching by Drive ID is not a content-deduplication guarantee for separate uploads. The separate Make.com blueprint has received a static review upgrade, not a live execution test.

## Alternative Make.com implementation (review only)

[Make review blueprint](make-blueprint.json) retains the original seven-module flow. Saved connection bindings and resource selections were removed or replaced with placeholders; the prompt now prohibits inventing receipt data, and Sheets uses RAW writes to avoid interpreting spreadsheet formulas. Reconfigure connections, folders, destination sheet and JSON data structure after import. RAW dates may require spreadsheet formatting. This alternative still appends rows; it does not provide the n8n version’s ID-based upsert or deterministic validation gates. Do not activate it until import, validation, duplicate handling, and failure behavior are checked.

![Existing Looker Studio dashboard demonstration from the earlier workflow](dashboard-screenshot.png)

[Earlier workflow demo video](https://www.youtube.com/watch?v=MTVZdLvHRkE). The screenshot and video are historical demonstration evidence, not proof of this revision's live performance.

Built by [Saad Umar Ahmed Khan](https://github.com/saadahmedkhan1). [License](LICENSE).
