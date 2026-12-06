param(
    [Parameter(Mandatory = $true)][string]$Version,
    [Parameter(Mandatory = $true)][string]$Publisher
)

$ErrorActionPreference = 'Stop'
foreach ($file in @("release/Slate-$Version-Setup-x64.exe", 'release/win-unpacked/Slate.exe')) {
    $signature = Get-AuthenticodeSignature -LiteralPath $file
    if ($signature.Status -ne 'Valid') {
        throw "Authenticode verification failed for $file ($($signature.Status))."
    }
    if ($signature.SignerCertificate.GetNameInfo('SimpleName', $false) -cne $Publisher) {
        throw "The signer of $file differs from the configured publisher."
    }
    if (!$signature.TimeStamperCertificate) {
        throw "$file has no trusted timestamp."
    }
    Write-Host "Verified the signature and timestamp of $file."
}
