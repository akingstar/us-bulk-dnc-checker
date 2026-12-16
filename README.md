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
