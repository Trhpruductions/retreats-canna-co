# Retreats Canna Co. dev stack: up
# Usage: .\devstack\ps\dev-stack.ps1 [options]
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
node devstack/cli.mjs up @args
exit $LASTEXITCODE
