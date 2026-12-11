# ==============================================================================
# MarkDown Studio - Single-File Portable HTML Builder
# Usage: .\build-single.ps1  (or double-click build-single.bat)
# Zero dependencies: works on built-in Windows PowerShell 5.1 & PowerShell 7+
# ==============================================================================

param(
    [string]$InputFile = "index.html",
    [string]$OutputFile = "MarkDown-Studio.html"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$rootDir = $PSScriptRoot
$inputPath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($rootDir, $InputFile))
$outputPath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($rootDir, $OutputFile))

if (-not (Test-Path -LiteralPath $inputPath)) {
    throw "입력 파일을 찾을 수 없습니다: $inputPath"
}

$html = [System.IO.File]::ReadAllText($inputPath, $utf8NoBom)
$bundledCss = New-Object System.Collections.Generic.List[string]
$bundledJs = New-Object System.Collections.Generic.List[string]

# 1. Inline local <link rel="stylesheet" href="..."> tags
$linkRegex = [regex]::new('(?i)<link\b[^>]*>')
$html = $linkRegex.Replace($html, {
    param($m)
    $tag = $m.Value
    if ($tag -notmatch '(?i)\brel\s*=\s*["'']stylesheet["'']') {
        return $tag
    }
    if ($tag -notmatch '(?i)\bhref\s*=\s*["'']([^"'']+)["'']') {
        return $tag
    }
    $relPath = $Matches[1]
    if ($relPath -match '^(?i)(https?:|//|data:)') {
        return $tag
    }

    $fullPath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($rootDir, $relPath))
    if (-not (Test-Path -LiteralPath $fullPath)) {
        throw "CSS 파일을 찾을 수 없습니다: $relPath ($fullPath)"
    }

    $cssContent = [System.IO.File]::ReadAllText($fullPath, $utf8NoBom)
    $cssContent = [regex]::Replace($cssContent, '(?i)</style', '<\/style')
    $bundledCss.Add($relPath)

    return "<style>`r`n/* === Bundled: $relPath === */`r`n$cssContent`r`n  </style>"
})

# 2. Inline local <script src="..."></script> tags
$scriptRegex = [regex]::new('(?is)<script\b[^>]*\bsrc\s*=\s*["'']([^"'']+)["''][^>]*>\s*</script>')
$html = $scriptRegex.Replace($html, {
    param($m)
    $relPath = $m.Groups[1].Value
    if ($relPath -match '^(?i)(https?:|//|data:)') {
        return $m.Value
    }

    $fullPath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($rootDir, $relPath))
    if (-not (Test-Path -LiteralPath $fullPath)) {
        throw "JS 파일을 찾을 수 없습니다: $relPath ($fullPath)"
    }

    $jsContent = [System.IO.File]::ReadAllText($fullPath, $utf8NoBom)
    $jsContent = [regex]::Replace($jsContent, '(?i)</script', '<\/script')
    $bundledJs.Add($relPath)

    return "<script>`r`n/* === Bundled: $relPath === */`r`n$jsContent`r`n  </script>"
})

# 3. Prepend build banner comment after the document-start <!DOCTYPE html> only
$timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
$banner = "<!-- MarkDown Studio Single-File Portable Edition | Built: $timestamp | CSS: $($bundledCss.Count), JS: $($bundledJs.Count) -->"
$doctypeRegex = [regex]::new('\A(\s*<!DOCTYPE\s+html>)', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$html = $doctypeRegex.Replace($html, "`$1`r`n$banner", 1)

[System.IO.File]::WriteAllText($outputPath, $html, $utf8NoBom)

$outInfo = Get-Item -LiteralPath $outputPath
$sizeKb = [Math]::Round($outInfo.Length / 1KB, 1)

Write-Host ""
Write-Host "[OK] 단일 배포 파일 생성 완료!" -ForegroundColor Green
Write-Host "  출력 파일 : $outputPath ($sizeKb KB)"
Write-Host "  포함 CSS  : $($bundledCss -join ', ')"
Write-Host "  포함 JS   : $($bundledJs -join ', ')"
Write-Host ""
