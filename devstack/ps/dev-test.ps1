# Runs every test: unit + integration, sign-in end-to-end, email end-to-end.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
npx vitest run; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node devstack/test-auth.mjs; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
node devstack/test-email.mjs
exit $LASTEXITCODE
