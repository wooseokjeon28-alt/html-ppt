[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

function Test-ReparsePoint {
    param([Parameter(Mandatory = $true)][string]$Path)

    $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
    if ($null -eq $item) {
        return $false
    }
    return (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)
}

$editorRoot = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$editorCli = Join-Path $editorRoot 'editor_cli.py'
$source = Join-Path $editorRoot 'skills/slideform/SKILL.md'
$skillName = 'slideform'
$destRoot = Join-Path $env:USERPROFILE '.agents/skills'
$destDir = Join-Path $destRoot $skillName
$dest = Join-Path $destDir 'SKILL.md'

if (-not (Test-Path -LiteralPath $editorCli -PathType Leaf)) {
    throw "Could not find editor_cli.py at checkout root: $editorRoot"
}
if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
    throw "Could not find skill source: $source"
}
if ((Test-ReparsePoint -Path $destDir) -or (Test-ReparsePoint -Path $dest)) {
    throw "Refusing to install through a symlink: $destDir"
}
if ((Test-Path -LiteralPath $destDir) -and -not (Test-Path -LiteralPath $destDir -PathType Container)) {
    throw "Refusing to replace non-directory: $destDir"
}
if (Test-Path -LiteralPath $destDir -PathType Container) {
    $otherFiles = @(Get-ChildItem -LiteralPath $destDir -Force | Where-Object { $_.Name -ne 'SKILL.md' })
    if ($otherFiles.Count -gt 0) {
        throw "Refusing to modify a skill directory with other files: $destDir"
    }
}

$skillText = [IO.File]::ReadAllText($source)
$placeholder = '$env:HCE_HOME = Join-Path $HOME ''.local\share\slideform'''
$escapedRoot = $editorRoot.Replace("'", "''")
$replacement = '$env:HCE_HOME = ' + "'" + $escapedRoot + "'"
if (-not $skillText.Contains($placeholder)) {
    throw 'Could not find the Windows HCE_HOME placeholder in the skill source.'
}
$skillText = $skillText.Replace($placeholder, $replacement)
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)

if (-not (Test-Path -LiteralPath $destDir -PathType Container)) {
    [void][IO.Directory]::CreateDirectory($destDir)
}
$tempFile = Join-Path $destDir ('.slideform-skill-' + [Guid]::NewGuid().ToString('N') + '.tmp')

try {
    [IO.File]::WriteAllText($tempFile, $skillText, $utf8NoBom)

    if (Test-Path -LiteralPath $dest) {
        $installedText = [IO.File]::ReadAllText($dest)
        if ($installedText -ceq $skillText) {
            Write-Output "Skill already installed: $dest"
        }
        else {
            throw "Refusing to overwrite a different skill: $dest"
        }
    }
    else {
        # File.Move fails if another file appeared, preserving the no-clobber rule.
        [IO.File]::Move($tempFile, $dest)
        Write-Output "Installed $skillName skill: $dest"
    }
}
finally {
    if (Test-Path -LiteralPath $tempFile) {
        Remove-Item -LiteralPath $tempFile -Force
    }
}
