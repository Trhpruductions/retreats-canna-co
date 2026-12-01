# Retreats Canna Co. dev stack: logs
# Usage: .\devstack\ps\dev-logs.ps1 [options]
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
node devstack/cli.mjs logs @args
exit $LASTEXITCODE
