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
