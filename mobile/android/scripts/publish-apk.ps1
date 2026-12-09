param(
    [Parameter(Mandatory = $true)]
    [string]$ApkPath,

    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[0-9]+\.[0-9]+(\.[0-9]+)?$')]
    [string]$Version,

    [string]$ApkSignerPath
)

$resolvedApk = (Resolve-Path -LiteralPath $ApkPath).Path
if ([System.IO.Path]::GetExtension($resolvedApk) -ne ".apk") {
    throw "Expected an .apk file: $resolvedApk"
}

if ([string]::IsNullOrWhiteSpace($ApkSignerPath)) {
    $sdkPath = $env:ANDROID_SDK_ROOT
    if ([string]::IsNullOrWhiteSpace($sdkPath)) { $sdkPath = $env:ANDROID_HOME }
    if ([string]::IsNullOrWhiteSpace($sdkPath)) {
        $sdkPath = Join-Path $env:LOCALAPPDATA "Android\Sdk"
    }

    $signer = Get-ChildItem (Join-Path $sdkPath "build-tools") -Filter "apksigner.bat" -Recurse `
        -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
    if ($null -eq $signer) {
        throw "Android apksigner was not found. Install Android SDK Build Tools or pass -ApkSignerPath."
    }
    $ApkSignerPath = $signer.FullName
}

if (-not (Test-Path -LiteralPath $ApkSignerPath -PathType Leaf)) {
    throw "apksigner was not found: $ApkSignerPath"
}

$verification = & $ApkSignerPath verify --verbose --print-certs $resolvedApk 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "APK signature verification failed. Build a signed release APK before publishing."
}
if (($verification | Out-String) -match "CN=Android Debug") {
    throw "Debug-signed APKs must not be published to users."
}

$downloadDirectory = Join-Path $PSScriptRoot "..\..\..\frontend\public\downloads"
New-Item -ItemType Directory -Path $downloadDirectory -Force | Out-Null
$publishedApk = Join-Path $downloadDirectory "LiveSub.apk"
$manifestPath = Join-Path $downloadDirectory "android-release.json"
Copy-Item -LiteralPath $resolvedApk -Destination $publishedApk -Force

$checksum = (Get-FileHash -LiteralPath $publishedApk -Algorithm SHA256).Hash.ToLowerInvariant()
$manifest = [ordered]@{
    version = $Version
    minimumAndroid = "8.0+"
    apkUrl = "/downloads/LiveSub.apk?v=$Version"
    sha256 = $checksum
} | ConvertTo-Json -Compress
Set-Content -LiteralPath $manifestPath -Value $manifest -Encoding UTF8

Write-Output "Published signed Android APK to $publishedApk"
Write-Output "Website download: /downloads/LiveSub.apk"
Write-Output "SHA-256: $checksum"
