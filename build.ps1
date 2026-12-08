$ErrorActionPreference = 'Stop'
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'manifest.json') -Raw | ConvertFrom-Json
$packageDirectory = Join-Path $PSScriptRoot 'packages'
New-Item -ItemType Directory -Path $packageDirectory -Force | Out-Null
$files = @('manifest.json', 'popup.html', 'popup.css', 'popup.js', 'site-favicon.js', 'content.js', 'model.js', 'progenv.js', 'progenv-model.js', 'output-diff.js', 'progenv-output-hints.js', 'spec-resize.js', 'klettner-login.js', 'editor-offline.js', 'editor-offline-settings.js')
$files = $files | ForEach-Object { Get-Item -LiteralPath (Join-Path $PSScriptRoot $_) }
$files += Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'icons') -File -Recurse
$destination = Join-Path $packageDirectory ('elte-extras-' + $manifest.version + '.zip')

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$temporaryArchive = Join-Path $packageDirectory ([guid]::NewGuid().ToString() + '.tmp')
try {
    $archive = [IO.Compression.ZipFile]::Open($temporaryArchive, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $files) {
            # AMO requires forward slashes in ZIP entry names, including on Windows.
            $entryName = $file.FullName.Substring($PSScriptRoot.Length + 1).Replace('\', '/')
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $entryName) | Out-Null
        }
    } finally {
        $archive.Dispose()
    }
    Move-Item -LiteralPath $temporaryArchive -Destination $destination -Force
} finally {
    if (Test-Path -LiteralPath $temporaryArchive) { Remove-Item -LiteralPath $temporaryArchive }
}
Write-Output $destination
