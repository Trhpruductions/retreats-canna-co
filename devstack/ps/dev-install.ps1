# Retreats Canna Co. dev stack: install
# Usage: .\devstack\ps\dev-install.ps1 [options]
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
node devstack/cli.mjs install @args
exit $LASTEXITCODE
