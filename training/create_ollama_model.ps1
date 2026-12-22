# Creates the Ollama model from a merged GGUF and the vision projector of the base model.
param(
    [string]$MergedDir = (Join-Path $PSScriptRoot "models\accessfix-merged"),
    [string]$Projector = (Join-Path $PSScriptRoot "models\qwen3.5-9b\mmproj-F16.gguf"),
    [string]$Name = "accessfix-qwen3.5-9b"
)

$ErrorActionPreference = "Stop"
$merged = Get-ChildItem -LiteralPath $MergedDir -Filter "*.gguf" -File |
    Where-Object { $_.Name -notmatch "mmproj" } |
    Sort-Object Length -Descending |
    Select-Object -First 1
if (-not $merged) { throw "No merged GGUF found in $MergedDir. Run training/export_lora_gguf.py --mode merged first." }
if (-not (Test-Path -LiteralPath $Projector)) { throw "Projector not found at $Projector. Copy it from the installed qwen3.5:9b model." }

$localProjector = Join-Path $MergedDir "mmproj-F16.gguf"
if (-not (Test-Path -LiteralPath $localProjector)) {
    New-Item -ItemType HardLink -Path $localProjector -Target $Projector | Out-Null
}

$modelfile = Join-Path $MergedDir "Modelfile"
@"
FROM ./$($merged.Name)
FROM ./mmproj-F16.gguf
RENDERER qwen3.5
PARSER qwen3.5
"@ | Set-Content -LiteralPath $modelfile -Encoding ASCII

& ollama create $Name -f $modelfile
if ($LASTEXITCODE -ne 0) { throw "ollama create failed with exit code $LASTEXITCODE" }
Write-Host "Ollama model ready: $Name"
