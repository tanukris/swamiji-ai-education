# SWAMIJI Phase 2 — Isolated Test Plan

## Safety boundary
- Do not edit the production Apps Script project.
- Do not use the production Memory/KnowledgeBase spreadsheet or production document folder.
- Do not change Netlify production environment variables or deploy the production site.
- Use a separate Apps Script project copy, a separate test spreadsheet, and a separate empty Drive folder.
- Use synthetic, non-sensitive PDF files only.

## Test environment setup
1. In Apps Script, open the project overview and create a separate copy of the current project. Name it `SWAMIJI Phase 2 TEST`.
2. In Google Drive, create a new spreadsheet named `SWAMIJI TEST DB`. Add a sheet named `KnowledgeBase` with the same header row as the production KnowledgeBase sheet, but no real records.
3. Create a separate Drive folder named `SWAMIJI TEST DOCUMENTS`.
4. In the TEST Apps Script project's Project Settings → Script Properties, add:
   - `SWAMIJI_BACKEND_SECRET`: a newly generated test-only random secret (never reuse the production secret).
   - `SWAMIJI_MEMORY_DB_ID`: ID of the test spreadsheet.
   - `SWAMIJI_DOCUMENT_FOLDER_ID`: ID of the test Drive folder.
   - `GEMINI_API_KEY`: only if the copied chat app is also being tested; PDF OCR testing itself should not require Gemini.
5. In Services, confirm the Advanced Google Service **Drive API** is enabled for the TEST project. Confirm the associated Google Cloud project has Drive API enabled.
6. Do not connect the production Netlify gateway to this test endpoint. The existing gateway is configured for production.

## Test sequence
Use a harmless, text-based PDF under 1 MB first. Keep a copy of the PDF for comparison.

| Test | Action | Expected result |
|---|---|---|
| 1 | Initialize upload with valid PDF metadata | New upload ID; status RECEIVING |
| 2 | Send every 1 MB (or smaller final) chunk exactly once | Each chunk accepted; duplicate chunk rejected |
| 3 | Finalize | PDF appears in TEST DOCUMENTS; status OCR_QUEUED |
| 4 | Wait for time-driven worker | Status moves to OCR_PROCESSING then PENDING_REVIEW |
| 5 | Inspect OCR preview | Text is readable and matches the test PDF |
| 6 | Approve without explicit confirmation | Rejected |
| 7 | Approve with explicit confirmation and OCR_READY | One KnowledgeBase row added; status APPROVED |
| 8 | Repeat approval request | No duplicate KnowledgeBase row |
| 9 | Test OCR retry with a deliberately unsuitable/scanned test PDF | Retry queues; approval remains blocked unless OCR_READY |
| 10 | Reject a pending item | Status REJECTED; no KnowledgeBase row |
| 11 | Try a file over 10 MB and a non-PDF renamed as .pdf | Both rejected |
| 12 | Inspect temporary folder and chunk sheet | Temporary chunk files/rows cleaned after successful finalize |

## Stop conditions
Stop testing and do not approve/deploy if:
- a test file is written to the production folder or database;
- OCR status remains stuck after the worker window;
- OCR preview is corrupted or unexpectedly empty;
- any approval adds duplicate or unreviewed content;
- the worker trigger is not removed/rescheduled as expected;
- logs show authorization, quota, or execution-time failures.

## Evidence to record
For each test, record upload ID, filename, file size, status before/after, OCR status, and whether a KnowledgeBase row was added. Do not paste API keys, backend secrets, OAuth secrets, or personal data into GitHub issues or chat.

## Production gate
This test plan does not authorize production changes. Production rollout requires a separate review of test evidence, confirmation of the exact Code.gs and Netlify commits, and the user's explicit approval.
