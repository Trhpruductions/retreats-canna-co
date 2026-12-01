# Retreats Canna Co. dev stack: reset
# Usage: .\devstack\ps\dev-reset.ps1 [options]
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
node devstack/cli.mjs reset @args
exit $LASTEXITCODE
