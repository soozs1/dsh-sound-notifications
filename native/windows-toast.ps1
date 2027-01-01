# Native WinRT toast helper for dsh-sound-notifications.
# Invoked by windows-notifier.ps1 with base64-encoded UTF-8 title/body so
# Windows PowerShell 5.1 never mangles Cyrillic or Chinese text on the command
# line. Uses the DeepSeek Harness AppUserModelID registered by its installer;
# falls back to the discovered Start-menu AppID and finally Explorer.
param([string]$TitleB64, [string]$BodyB64, [string]$AppId = 'com.deepseek.dsh')
$ErrorActionPreference = 'Stop'
$log = $env:DSH_NOTIFICATIONS_TOAST_LOG
function Write-DebugLog([string]$message) {
    if ($log) { try { Add-Content -LiteralPath $log -Value $message -Encoding UTF8 } catch { } }
}
try {
    $title = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($TitleB64))
    $body = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($BodyB64))
    Write-DebugLog ("start titleLen=" + $title.Length + " bodyLen=" + $body.Length)
    [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
    [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
    $template = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
    $doc = New-Object Windows.Data.Xml.Dom.XmlDocument
    $doc.LoadXml($template.GetXml())
    $texts = $doc.GetElementsByTagName('text')
    $texts.Item(0).AppendChild($doc.CreateTextNode($title)) | Out-Null
    $texts.Item(1).AppendChild($doc.CreateTextNode($body)) | Out-Null

    $ids = New-Object System.Collections.ArrayList
    [void]$ids.Add($AppId)
    try {
        $found = Get-StartApps | Where-Object { $_.Name -match 'DeepSeek.*Harness' } | Select-Object -First 1 -ExpandProperty AppID
        if ($found -and $found -ne $AppId) { [void]$ids.Add($found) }
    } catch { }
    [void]$ids.Add('Microsoft.Windows.Explorer')

    $shown = $false
    $shownId = ''
    foreach ($id in $ids) {
        try {
            $toast = New-Object Windows.UI.Notifications.ToastNotification $doc
            [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id).Show($toast)
            $shown = $true
            $shownId = $id
            break
        } catch { Write-DebugLog ("notifier failed for " + $id + ": " + $_.Exception.Message) }
    }
    Write-DebugLog ("shown=" + $shown + " id=" + $shownId)
    if (-not $shown) { exit 1 }
} catch {
    Write-DebugLog ("ERR " + $_.Exception.Message)
    exit 1
}
