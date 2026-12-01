# Retreats Canna Co. dev stack: status
# Usage: .\devstack\ps\dev-status.ps1 [options]
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
node devstack/cli.mjs status @args
exit $LASTEXITCODE
