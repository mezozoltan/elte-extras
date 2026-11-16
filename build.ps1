$ErrorActionPreference = 'Stop'
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'manifest.json') -Raw | ConvertFrom-Json
$packageDirectory = Join-Path $PSScriptRoot 'packages'
New-Item -ItemType Directory -Path $packageDirectory -Force | Out-Null
$files = @('manifest.json', 'popup.html', 'popup.css', 'popup.js', 'site-favicon.js', 'icons', 'content.js', 'model.js', 'progenv.js', 'progenv-model.js', 'output-diff.js', 'progenv-output-hints.js', 'spec-resize.js', 'klettner-login.js', 'editor-offline.js', 'editor-offline-settings.js') | ForEach-Object { Join-Path $PSScriptRoot $_ }
$destination = Join-Path $packageDirectory ('elte-extras-' + $manifest.version + '.zip')
Compress-Archive -LiteralPath $files -DestinationPath $destination -Force
Write-Output $destination
