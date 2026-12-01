# Retreats Canna Co. dev stack: down
# Usage: .\devstack\ps\dev-stop.ps1 [options]
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
node devstack/cli.mjs down @args
exit $LASTEXITCODE
