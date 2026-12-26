param([Parameter(Mandatory = $true)][string]$Destination)

$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'src/main/resources/db/migration'
New-Item -ItemType Directory -Path $Destination -ErrorAction Stop | Out-Null
$names = @{
    'V17__center_contacts_and_invoice_delivery.sql' = 'V20__center_contacts_and_invoice_delivery.sql'
    'V18__irds_outbox.sql' = 'V21__irds_outbox.sql'
    'V19__hardware_lock_recovery.sql' = 'V17__hardware_lock_recovery.sql'
    'V20__center_user_lane_assignments.sql' = 'V18__center_user_lane_assignments.sql'
    'V21__center_billing_contacts.sql' = 'V19__center_billing_contacts.sql'
}
Get-ChildItem -LiteralPath $source -File -Filter '*.sql' | ForEach-Object {
    $target = if ($names.ContainsKey($_.Name)) { $names[$_.Name] } else { $_.Name }
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $Destination $target)
}
