param(
    [Parameter(Mandatory = $true)][string]$ZXPSignCmd,
    [Parameter(Mandatory = $true)][string]$InnoCompiler
)

$ErrorActionPreference = 'Stop'

function Invoke-Checked {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$(Split-Path -Leaf $Executable) terminou com código $LASTEXITCODE."
    }
}

$signer = (Resolve-Path -LiteralPath $ZXPSignCmd).Path
$compiler = (Resolve-Path -LiteralPath $InnoCompiler).Path
$root = Split-Path -Parent $PSScriptRoot
$tempDir = Join-Path ([IO.Path]::GetTempPath()) ('editai-' + [Guid]::NewGuid().ToString('N'))
New-Item -Path $tempDir -ItemType Directory | Out-Null

Push-Location $root
try {
    Invoke-Checked -Executable 'npm.cmd' -Arguments @('test')
    Invoke-Checked -Executable 'npm.cmd' -Arguments @('run', 'build:cep')
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $bundle = Join-Path $tempDir 'EditAI-Claude.mcpb'
    [IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $root 'mcp'), $bundle)
    Copy-Item -LiteralPath $bundle -Destination (Join-Path $root 'dist\cep\connect\EditAI-Claude.mcpb') -Force

    $certificate = Join-Path $tempDir 'editai-test.p12'
    $package = Join-Path $tempDir 'EditAI-test.zxp'
    $password = [Guid]::NewGuid().ToString('N')
    Invoke-Checked -Executable $signer -Arguments @(
        '-selfSignedCert', 'BR', 'SP', 'EditAI', 'EditAI CEP Test', $password, $certificate
    )
    Invoke-Checked -Executable $signer -Arguments @(
        '-sign', (Join-Path $root 'dist\cep'), $package, $certificate, $password
    )
    Invoke-Checked -Executable $signer -Arguments @('-verify', $package)

    $payload = Join-Path $tempDir 'cep-signed'
    [IO.Compression.ZipFile]::ExtractToDirectory($package, $payload)
    Invoke-Checked -Executable $compiler -Arguments @(
        "/DPayload=$payload", (Join-Path $root 'installer\EditAI.iss')
    )
    $installer = Join-Path $root 'dist\EditAI-Setup.exe'
    if (-not (Test-Path -LiteralPath $installer -PathType Leaf)) {
        throw 'O compilador não gerou dist\EditAI-Setup.exe.'
    }
    Get-FileHash -LiteralPath $installer -Algorithm SHA256
} finally {
    Pop-Location
    Remove-Item -LiteralPath $tempDir -Recurse -Force
}
