# Configuration check. Add -Prod for production (Cloudflare secrets).
param([switch]$Prod)
Set-Location (Join-Path $PSScriptRoot "..\..")
if ($Prod) { node devstack/env-check.mjs --prod } else { node devstack/env-check.mjs }
exit $LASTEXITCODE
