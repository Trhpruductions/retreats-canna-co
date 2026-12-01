# Retreats Canna Co. dev stack: health
# Usage: .\devstack\ps\dev-health.ps1 [options]
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
node devstack/cli.mjs health @args
exit $LASTEXITCODE
