param(
  [int]$Port = 8787,
  [ValidateSet("auto", "em", "tencent", "mock")]
  [string]$Provider = "auto",
  [switch]$NoOpen
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$argsList = @(
  "-m", "morning_trader.local_web",
  "--plans-dir", "plans",
  "--provider", $Provider,
  "--no-proxy",
  "--host", "127.0.0.1",
  "--port", "$Port"
)

if (-not $NoOpen) {
  $argsList += "--open"
}

python @argsList
