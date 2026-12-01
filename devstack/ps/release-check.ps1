# The release gate. Exit code 1 = RELEASE BLOCKED.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
node devstack/release-check.mjs @args
exit $LASTEXITCODE
