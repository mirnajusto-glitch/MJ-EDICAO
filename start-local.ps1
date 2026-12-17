$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host "Node.js nao foi encontrado."
  exit 1
}

$dependencies = Join-Path $PSScriptRoot "node_modules\express"
if (-not (Test-Path $dependencies)) {
  Write-Host "As dependencias do app nao estao instaladas. Execute npm install na pasta do app."
  exit 1
}

$python = Join-Path $env:LOCALAPPDATA "Programs\Python\Python312\python.exe"
if (-not (Test-Path $python)) {
  $pythonCommand = Get-Command python.exe -ErrorAction SilentlyContinue
  if ($pythonCommand) {
    $python = $pythonCommand.Source
  }
}
if (-not (Test-Path $python)) {
  Write-Host "Python nao foi encontrado."
  exit 1
}

& $python -c "import whisper" 2>$null
if ($LASTEXITCODE -ne 0) {
  Write-Host "Whisper nao esta instalado neste Python. Nenhuma legenda sera enviada a um servico pago."
  exit 1
}

$password = $null
while (-not $password -or $password.Length -lt 16) {
  $securePassword = Read-Host "Crie a senha local do editor (16 caracteres ou mais)" -AsSecureString
  $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  try {
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  }
  if ($password.Length -lt 16) {
    Write-Host "A senha precisa ter pelo menos 16 caracteres."
  }
}

$secretBytes = New-Object byte[] 48
$random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
  $random.GetBytes($secretBytes)
} finally {
  $random.Dispose()
}

$env:APP_PASSWORD = $password
$env:SESSION_SECRET = [Convert]::ToBase64String($secretBytes)
$env:PYTHON_PATH = $python
$env:WHISPER_ENABLED = "true"
$env:HOST = "127.0.0.1"
$env:PORT = "3000"
$password = $null
$securePassword = $null

Write-Host "Editor local com legendas gratuitas: http://127.0.0.1:3000"
Write-Host "Use a senha criada acima. Pressione Ctrl+C para encerrar."

try {
  & $node.Source server.js
} finally {
  Remove-Item Env:\APP_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:\SESSION_SECRET -ErrorAction SilentlyContinue
  Remove-Item Env:\PYTHON_PATH -ErrorAction SilentlyContinue
  Remove-Item Env:\WHISPER_ENABLED -ErrorAction SilentlyContinue
  Remove-Item Env:\HOST -ErrorAction SilentlyContinue
  Remove-Item Env:\PORT -ErrorAction SilentlyContinue
}
