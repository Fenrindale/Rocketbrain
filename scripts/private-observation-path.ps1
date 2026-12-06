#Requires -Version 7.2
function Assert-PrivateObservationDirectory {
    [CmdletBinding()]
    param([Parameter(Mandatory)][string]$Directory, [switch]$MustExist)

    if (-not [IO.Path]::IsPathFullyQualified($Directory)) {
        throw 'Observation directory must be absolute.'
    }
    $workspace = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
    $privateRoot = [IO.Path]::GetFullPath((Join-Path $workspace 'research\captures\paired'))
    $full = [IO.Path]::GetFullPath($Directory)
    $relative = [IO.Path]::GetRelativePath($privateRoot, $full)
    if ($relative -eq '.' -or $relative -eq '..' -or
        $relative.StartsWith('..' + [IO.Path]::DirectorySeparatorChar) -or
        [IO.Path]::IsPathRooted($relative)) {
        throw 'Observation files must stay under this worktree private research/captures/paired directory.'
    }
    if (-not (Test-Path -LiteralPath $privateRoot -PathType Container)) {
        throw 'Create this worktree private research/captures/paired directory first.'
    }
    $cursor = $privateRoot
    $paths = @($privateRoot)
    foreach ($part in $relative.Split([IO.Path]::DirectorySeparatorChar,
            [StringSplitOptions]::RemoveEmptyEntries)) {
        $cursor = Join-Path $cursor $part
        $paths += $cursor
    }
    foreach ($candidate in $paths) {
        if (-not (Test-Path -LiteralPath $candidate)) { continue }
        $item = Get-Item -LiteralPath $candidate -Force
        if (-not $item.PSIsContainer -or
            (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)) {
            throw 'Observation output path contains a file or reparse point.'
        }
    }
    $parent = [IO.Path]::GetDirectoryName($full)
    if (-not (Test-Path -LiteralPath $parent -PathType Container)) {
        throw 'Private observation parent does not exist.'
    }
    if ($MustExist -and -not (Test-Path -LiteralPath $full -PathType Container)) {
        throw 'Private observation directory does not exist.'
    }
    return $full
}
