function Test-ExactObservationWindow([object]$expected, [object]$actual,
    [bool]$allowStateChange = $false) {
    if ($null -eq $actual -or $actual.Handle -ne $expected.Handle -or
        $actual.ClassName -cne $expected.ClassName) { return $false }
    if ($allowStateChange) {
        return -not [string]::IsNullOrWhiteSpace([string]$actual.Title) -and
            $actual.Width -ge 100 -and $actual.Height -ge 100 -and
            $actual.Width -le 10000 -and $actual.Height -le 10000
    }
    return $actual.Title -ceq $expected.Title -and
        $actual.X -eq $expected.X -and $actual.Y -eq $expected.Y -and
        $actual.Width -eq $expected.Width -and $actual.Height -eq $expected.Height
}
