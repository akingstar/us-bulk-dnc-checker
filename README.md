# US Bulk DNC Checker

Free, local-first CSV suppression screening tool.

## Run on Android Termux

```bash
cd ~/us-bulk-dnc-checker
python -m http.server 8080
```

Open http://127.0.0.1:8080

## Important limitations

- This application does not provide access to the FTC National DNC Registry.
- Import only lawfully obtained and authorized registry/suppression data.
- No-match means no match in the loaded files, not legal permission to call.
- Missing datasets are reported as review required.
- No TCPA.tools API or CAPTCHA bypass is implemented.
- Phone data is processed in the browser and is not sent to a server.

## Tests

```bash
node --check core.js
node --check app.js
node tests/test.js
```

## Part 03 report safeguards

- CSV exports neutralize cells beginning with spreadsheet formula characters.
- Each screening run provides a JSON audit summary with timestamp, client, input filename, selected phone column, dataset names, row counts, and aggregate outcomes.
- The audit summary does not contain lead phone numbers.
- Audit records describe only the local datasets used; they do not certify complete federal or state registry coverage or legal permission to call.

## Part 04 dataset provenance and freshness

- Each imported dataset can record its source/provider, source type, jurisdiction, effective date, and a user-defined review-by date.
- Missing provenance or a past review-by date causes unmatched lead rows to be classified as `REVIEW_REQUIRED_DATASET_FRESHNESS`.
- A matching number remains a suppression match even when the dataset review date is overdue.
- Review-by is an internal reminder only. It is not an official registry expiry date, proof of current coverage, or legal clearance.
- Re-import a dataset to update its metadata. Existing older datasets without metadata are treated as incomplete.
- Audit JSON records dataset metadata and its freshness status. Avoid entering confidential credentials or secrets in notes.


## Part 05 database integrity

- Database backups are validated before restore; invalid backups are rejected as a whole.
- New exports include a format and version marker. Older raw database backups remain supported.
- Restored datasets are assigned to the client folder that contains them; imported client labels cannot redirect screening data.
- Unsafe keys, malformed datasets, invalid rows, and excessive database sizes are rejected.
- Restore is all-or-nothing. A rejected backup does not replace the existing local database.
- Browser storage remains local to this device/browser. Keep exported backups secure.


## Part 06 dataset quality

- Imported suppression files are analyzed for valid rows, unique normalized phone numbers, duplicates, invalid values, and blank values.
- Quality counts are recalculated when a database backup is restored.
- Screening audit JSON includes a dataset quality summary.
- Quality statistics describe only the uploaded file. They do not prove official registry coverage, authorization, consent, or legal permission to call.

## Part 07 CSV import safeguards

- CSV imports are limited to 25 MB per file and 1,000,000 data rows.
- Unterminated quoted fields, blank headers, unsafe object-property headers, and duplicate headers are rejected.
- Parsed CSV records use null-prototype objects to avoid special object-property behavior.
- These limits protect local browser resources; they do not validate the legal authority or completeness of an imported dataset.

## Part 08 strict CSV structure

- Every non-empty data row must contain exactly the same number of fields as the header.
- Quotes must begin at the start of a field; characters after a closing quote are rejected.
- Properly quoted commas and multiline fields remain supported.
- A malformed row rejects the entire CSV import rather than silently dropping or shifting values.

## Part 09 client-name safeguards

- Client names are trimmed and limited to 100 characters.
- Empty names, reserved object-property names, and control characters are rejected.
- Invalid client names cancel suppression dataset import.
- Client labels are data identifiers only; they do not establish legal ownership, consent, or registry authorization.

## Part 10 atomic dataset imports

- Suppression dataset imports are assembled and validated as a candidate database before replacing the active in-memory database.
- Re-importing a dataset with the same filename replaces that client's existing copy.
- Dataset ownership is assigned from the selected client, not from imported record labels.
- If browser storage cannot save the new database, the previous in-memory database is restored and the import reports failure.
- This protects local state from partial imports; export regular backups because browser storage can still be cleared by the device or browser.

## Part 11 dataset management

- The selected client's saved datasets can be inspected in a dataset selector and individually deleted.
- Deletion requires browser confirmation and affects only the selected client and exact dataset name.
- Removing the final dataset removes that client's empty collection.
- If browser storage cannot save the deletion, the previous in-memory database is restored.
- Deletion does not erase exported backups or copies previously downloaded from the browser.

## Part 12 client-only backups

- Export a versioned JSON backup for only the currently selected client.
- The export is validated before download and excludes every other client's datasets.
- Client-only backups use the same versioned format supported by the normal restore flow.
- Keep backup files secure: they contain the selected client's suppression phone data.
- Importing a client-only backup uses the existing all-or-nothing restore behavior; it does not merge automatically.

## Part 13 client-only restore

- A versioned backup containing exactly one client can be restored into the currently selected client.
- The selected client's existing datasets are replaced only after browser confirmation.
- Other clients remain unchanged; imported dataset ownership is reassigned to the selected target client.
- Invalid, unsupported, empty, or multi-client backups are rejected.
- If browser storage cannot save the restore, the previous in-memory database is preserved.
- Restore runs locally in the browser. Backup files contain suppression phone data and must be kept secure.

## Part 14 whole-client deletion

- A selected non-Default client and all of its saved suppression datasets can be deleted together.
- Deletion requires explicit browser confirmation and reports the number of removed datasets.
- The built-in Default client is protected from whole-client deletion.
- Other clients are preserved, and the operation builds a validated candidate database without mutating the original.
- If browser storage cannot save the deletion, the previous in-memory database is restored.
- Export a client-only backup before deletion if the data may be needed later. Previously downloaded backup files are not erased.

## Part 15 local screening audit history

- Successful screening runs save a local summary in this browser, with a maximum of 100 records.
- The summary includes the client, input filename, selected phone column, dataset names and row counts, aggregate outcomes, and elapsed time.
- Audit history deliberately excludes lead phone numbers, imported lead rows, dataset source notes, and suppression phone data.
- Export the local audit history as JSON or clear it from the Results panel.
- Browser storage can be cleared by the device or browser. Export records you need to retain.
- Audit history documents local screening activity only; it is not proof of complete registry coverage, consent, or legal permission to call.

## Part 16 audit history integrity

- Stored audit history is validated and sanitized whenever the app loads it.
- Invalid records are discarded; approved fields are reconstructed rather than trusting stored objects.
- Saving and exporting audit history repeat the validation step.
- The newest 100 valid records are retained.
- Unexpected fields such as lead phone numbers, imported rows, source notes, and arbitrary properties are excluded from sanitized history.

## Part 17 screening input consistency

- Each screening run captures its lead records, headers, filename, phone column, client, and selected dataset references before asynchronous processing begins.
- Result CSVs and the screening audit use that captured run context rather than rereading the current lead-file selection after processing.
- The snapshot does not copy or upload phone data; screening remains local in the browser.

## Part 18 screening compliance preflight

- The selected client's local suppression datasets are checked before screening.
- The app warns about missing datasets, incomplete source/review metadata, overdue review reminders, and datasets with no valid unique phone numbers.
- The preflight also warns that locally loaded datasets do not prove complete federal or state registry coverage.
- Verify documented consent and applicable calling restrictions independently before dialing.
- Preflight is a warning tool, not a legal determination, registry connection, or authorization to call. `NO_MATCH_IN_LOADED_LISTS` is never legal clearance.

## Part 20 explicit result permission status

- Every screening result row carries `CALL_PERMISSION_STATUS=NOT_ESTABLISHED_BY_DNC_CHECKER`.
- CSV exports include `CHECK_STATUS`, `NORMALIZED_PHONE`, `MATCHED_LISTS`, and `CALL_PERMISSION_STATUS` columns.
- A match or no-match result is only a local dataset comparison. Neither result establishes consent, legal eligibility, or permission to call.

## Part 21 result interpretation labels

- The Results panel labels the outcome `No match in loaded lists`, not simply `No match`.
- The Results panel explains that exported permission status is `NOT_ESTABLISHED_BY_DNC_CHECKER`.
- Completion messages repeat that a no-match outcome is not call clearance.

## Part 22 static deployment checks

- Regression tests verify the HTML entry point, viewport metadata, local CSS/JS assets, and script loading order.
- The app shell is expected to load local assets without a remote CDN dependency.
- Run the Node regression suite before publishing changes.
