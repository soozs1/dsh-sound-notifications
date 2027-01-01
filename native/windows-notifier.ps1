# dsh-sound-notifications native Windows tray/taskbar helper.
# Started by the DSH Host plugin on win32. Reads UTF-8 lines from stdin:
#   COUNT|<unread>|<tooltip>
#   TOAST|<title>|<body>
#
# The helper owns NO notification-area icon of its own:
#  - it modifies the existing Electron tray icon of DeepSeek Harness in place
#    (the vanilla whale from resources/tray.ico with a red unread badge drawn
#    on top), and restores the original icon/tooltip at zero or on exit;
#  - it sets a small red unread overlay on the DeepSeek Harness taskbar button
#    via ITaskbarList3.SetOverlayIcon;
#  - each TOAST line spawns native/windows-toast.ps1, which shows a real WinRT
#    toast under the registered DeepSeek Harness AppUserModelID.
# ASCII only: Windows PowerShell 5.1 needs escapes for non-ASCII literals.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

try {
    [Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
} catch { }

$source = @'
using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace DshNotifications
{
    [ComImport, Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ITaskbarList3
    {
        void HrInit();
        void AddTab(IntPtr hwnd);
        void DeleteTab(IntPtr hwnd);
        void ActivateTab(IntPtr hwnd);
        void SetActiveAlt(IntPtr hwnd);
        void MarkFullscreenWindow(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool fFullscreen);
        void SetProgressValue(IntPtr hwnd, ulong ullCompleted, ulong ullTotal);
        void SetProgressState(IntPtr hwnd, int tbpFlags);
        void RegisterTab(IntPtr hwndTab, IntPtr hwndMDI);
        void UnregisterTab(IntPtr hwndTab);
        void SetTabOrder(IntPtr hwndTab, IntPtr hwndInsertBefore);
        void SetTabActive(IntPtr hwndTab, IntPtr hwndMDI, uint dwReserved);
        void ThumbBarAddButtons(IntPtr hwnd, uint cButtons, IntPtr pButtons);
        void ThumbBarUpdateButtons(IntPtr hwnd, uint cButtons, IntPtr pButtons);
        void ThumbBarSetImageList(IntPtr hwnd, IntPtr himl);
        void SetOverlayIcon(IntPtr hwnd, IntPtr hIcon, [MarshalAs(UnmanagedType.LPWStr)] string pszDescription);
        void SetThumbnailTooltip(IntPtr hwnd, [MarshalAs(UnmanagedType.LPWStr)] string pszTip);
        void SetThumbnailClip(IntPtr hwnd, IntPtr prcClip);
    }

    [ComImport, Guid("56FDF344-FD6D-11d0-958A-006097C9A090")]
    internal class TaskbarList { }

    public static class TrayHost
    {
        private const uint NIM_MODIFY = 0x00000001;
        private const uint NIF_ICON = 0x00000002;
        private const uint NIF_TIP = 0x00000004;
        private const uint NIF_SHOWTIP = 0x00000080;
        private const string OriginalTooltip = "DeepSeek Harness";

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct NOTIFYICONDATA
        {
            public uint cbSize;
            public IntPtr hWnd;
            public uint uID;
            public uint uFlags;
            public uint uCallbackMessage;
            public IntPtr hIcon;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string szTip;
            public uint dwState;
            public uint dwStateMask;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string szInfo;
            public uint uTimeoutOrVersion;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string szInfoTitle;
            public uint dwInfoFlags;
            public Guid guidItem;
            public IntPtr hBalloonIcon;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct NOTIFYICONIDENTIFIER
        {
            public uint cbSize;
            public IntPtr hWnd;
            public uint uID;
            public Guid guidItem;
        }

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")] private static extern bool DestroyIcon(IntPtr handle);
        [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
        [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);
        [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder sb, int max);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool Shell_NotifyIcon(uint dwMessage, ref NOTIFYICONDATA lpData);
        [DllImport("shell32.dll")]
        private static extern int Shell_NotifyIconGetRect(ref NOTIFYICONIDENTIFIER id, out RECT rect);

        private static readonly ConcurrentQueue<string> Queue = new ConcurrentQueue<string>();
        private static System.Windows.Forms.Timer timer;
        private static volatile bool exiting;
        private static int currentCount = -1;
        private static string currentTip = "";
        private static int ticksSinceAssert = 0;

        public static string ToastScript = "";
        public static string PowerShellPath = "powershell.exe";
        public static string TrayIconPath = "";
        public static string AppIconPath = "";

        private static Icon originalTrayIcon;
        private static Image appIconBitmap;
        private static Icon composedTrayIcon;
        private static Icon overlayIcon;
        private static IntPtr nativeTrayHwnd = IntPtr.Zero;
        private static uint nativeTrayUid = 0;
        private static bool trayModified = false;
        private static ITaskbarList3 taskbar;

        public static void Run()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            if (File.Exists(TrayIconPath))
            {
                try { originalTrayIcon = new Icon(TrayIconPath, 32, 32); } catch { originalTrayIcon = null; }
            }
            if (File.Exists(AppIconPath))
            {
                try
                {
                    using (Image temporary = Image.FromFile(AppIconPath))
                        appIconBitmap = new Bitmap(temporary);
                }
                catch { appIconBitmap = null; }
            }

            Thread reader = new Thread(ReadLoop);
            reader.IsBackground = true;
            reader.Start();

            timer = new System.Windows.Forms.Timer();
            timer.Interval = 100;
            timer.Tick += delegate { Drain(); };
            timer.Start();

            Application.Run();
            Cleanup();
        }

        private static void ReadLoop()
        {
            try
            {
                string line;
                while ((line = Console.In.ReadLine()) != null) Queue.Enqueue(line);
            }
            catch { }
            Queue.Enqueue("__EOF__");
        }

        private static void Drain()
        {
            string line;
            while (Queue.TryDequeue(out line))
            {
                if (line == "__EOF__") { Exit(); return; }
                try { Handle(line); } catch { }
            }
            ticksSinceAssert++;
            if (ticksSinceAssert >= 30)
            {
                ticksSinceAssert = 0;
                // Electron may relabel/rebuild its tray (locale/menu refresh).
                // Re-assert the badge while there is something unread.
                if (!exiting && currentCount > 0 && trayModified)
                {
                    try { SendTrayModify(composedTrayIcon != null ? composedTrayIcon.Handle : IntPtr.Zero, currentTip); } catch { }
                }
            }
        }

        private static void Handle(string line)
        {
            if (string.IsNullOrEmpty(line)) return;
            if (line.StartsWith("TOAST|"))
            {
                string[] parts = line.Split(new char[] { '|' }, 3);
                if (parts.Length < 3) return;
                ShowToast(parts[1], parts[2]);
                return;
            }
            if (line.StartsWith("COUNT|"))
            {
                string[] parts = line.Split(new char[] { '|' }, 3);
                int count = 0;
                if (parts.Length > 1) int.TryParse(parts[1], out count);
                if (count < 0) count = 0;
                string tip = parts.Length > 2 ? parts[2] : OriginalTooltip;
                UpdateBadge(count, tip);
            }
        }

        private static void Exit()
        {
            if (exiting) return;
            exiting = true;
            try { if (timer != null) timer.Stop(); } catch { }
            try { RestoreNativeTray(); } catch { }
            try { Application.Exit(); } catch { }
            try { Environment.Exit(0); } catch { }
        }

        private static void Cleanup()
        {
            try { RestoreNativeTray(); } catch { }
        }

        private static void ShowToast(string title, string body)
        {
            try
            {
                if (string.IsNullOrEmpty(ToastScript))
                {
                    return;
                }
                string args = "-NoLogo -NoProfile -NonInteractive -STA -ExecutionPolicy Bypass -File \""
                    + ToastScript.Replace("\"", "\\\"")
                    + "\" -TitleB64 " + Convert.ToBase64String(Encoding.UTF8.GetBytes(title))
                    + " -BodyB64 " + Convert.ToBase64String(Encoding.UTF8.GetBytes(body));
                ProcessStartInfo psi = new ProcessStartInfo(PowerShellPath, args);
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(psi);
            }
            catch { }
        }

        private static void UpdateBadge(int count, string tip)
        {
            string cleanTip = TrimTip(tip);
            if (count == currentCount && cleanTip == currentTip)
            {
                if (count > 0) ApplyNativeTray(count, cleanTip);
                return;
            }
            int previousCount = currentCount;
            currentCount = count;
            currentTip = cleanTip;

            if (count > 0)
            {
                Icon next = ComposeTrayIcon(count);
                Icon oldTray = composedTrayIcon;
                composedTrayIcon = next;
                ApplyNativeTray(count, cleanTip);
                if (oldTray != null && !ReferenceEquals(oldTray, next)) { try { oldTray.Dispose(); } catch { } }
            }
            else
            {
                RestoreNativeTray();
                Icon oldTray = composedTrayIcon;
                composedTrayIcon = null;
                if (oldTray != null) { try { oldTray.Dispose(); } catch { } }
            }

            if (previousCount != count || count > 0)
            {
                UpdateTaskbarOverlay(count, cleanTip);
            }
        }

        private static string TrimTip(string tip)
        {
            if (string.IsNullOrEmpty(tip)) return OriginalTooltip;
            tip = tip.Replace("\r", " ").Replace("\n", " ");
            if (tip.Length > 120) tip = tip.Substring(0, 120);
            return tip;
        }

        private static void DrawBadge(Graphics g, RectangleF rect, int count)
        {
            using (SolidBrush shadow = new SolidBrush(Color.FromArgb(70, 0, 0, 0)))
                g.FillEllipse(shadow, rect.X, rect.Y + rect.Height * 0.06f, rect.Width, rect.Height);
            using (SolidBrush bg = new SolidBrush(Color.FromArgb(232, 64, 74)))
                g.FillEllipse(bg, rect);
            float inset = Math.Max(1f, rect.Width * 0.055f);
            using (Pen ring = new Pen(Color.FromArgb(238, 255, 255, 255), Math.Max(1.15f, rect.Width * 0.075f)))
                g.DrawEllipse(ring, rect.X + inset, rect.Y + inset, rect.Width - inset * 2f, rect.Height - inset * 2f);
            string text = count > 99 ? "99+" : count.ToString();
            float fontSize = count > 99 ? rect.Height * 0.40f : (count > 9 ? rect.Height * 0.55f : rect.Height * 0.68f);
            using (FontFamily family = new FontFamily("Segoe UI"))
            using (Font font = new Font(family, fontSize, FontStyle.Bold, GraphicsUnit.Pixel))
            using (SolidBrush fg = new SolidBrush(Color.White))
            using (StringFormat sf = new StringFormat())
            {
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                g.DrawString(text, font, fg, rect, sf);
            }
        }

        private static Icon IconFromBitmap(Bitmap bmp)
        {
            IntPtr h = bmp.GetHicon();
            try
            {
                using (Icon temporary = Icon.FromHandle(h)) return (Icon)temporary.Clone();
            }
            finally { DestroyIcon(h); }
        }

        private static Icon ComposeTrayIcon(int count)
        {
            if (appIconBitmap == null && originalTrayIcon == null) return CreateOverlayIcon(count);
            using (Bitmap bmp = new Bitmap(32, 32, PixelFormat.Format32bppArgb))
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.CompositingQuality = CompositingQuality.HighQuality;
                    g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                    g.Clear(Color.Transparent);
                    if (appIconBitmap != null)
                    {
                        // resources/icon.png is the same vanilla whale as tray.ico;
                        // GDI+'s Icon.ToBitmap() renders the PNG-compressed ICO frames
                        // as noise, so the clean PNG is the composition source.
                        g.DrawImage(appIconBitmap, new Rectangle(0, 0, 32, 32));
                    }
                    else
                    {
                        using (Bitmap iconBitmap = originalTrayIcon.ToBitmap())
                            g.DrawImage(iconBitmap, new Rectangle(0, 0, 32, 32));
                    }
                    DrawBadge(g, new RectangleF(15f, 15f, 17f, 17f), count);
                }
                return IconFromBitmap(bmp);
            }
        }

        private static Icon CreateOverlayIcon(int count)
        {
            using (Bitmap bmp = new Bitmap(32, 32, PixelFormat.Format32bppArgb))
            {
                using (Graphics g = Graphics.FromImage(bmp))
                {
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                    g.Clear(Color.Transparent);
                    DrawBadge(g, new RectangleF(1.5f, 1.5f, 29f, 29f), count);
                }
                return IconFromBitmap(bmp);
            }
        }

        private static string ClassNameOf(IntPtr hWnd)
        {
            StringBuilder sb = new StringBuilder(128);
            GetClassName(hWnd, sb, sb.Capacity);
            return sb.ToString();
        }

        private static bool EnsureTrayTarget()
        {
            if (nativeTrayHwnd != IntPtr.Zero)
            {
                NOTIFYICONIDENTIFIER check = new NOTIFYICONIDENTIFIER();
                check.cbSize = (uint)Marshal.SizeOf(typeof(NOTIFYICONIDENTIFIER));
                check.hWnd = nativeTrayHwnd;
                check.uID = nativeTrayUid;
                RECT r;
                if (Shell_NotifyIconGetRect(ref check, out r) == 0) return true;
                nativeTrayHwnd = IntPtr.Zero;
                nativeTrayUid = 0;
            }
            try
            {
                System.Collections.Generic.List<uint> pids = new System.Collections.Generic.List<uint>();
                foreach (Process p in Process.GetProcesses())
                {
                    try
                    {
                        if (p.ProcessName.StartsWith("DeepSeek", StringComparison.OrdinalIgnoreCase)) pids.Add((uint)p.Id);
                    }
                    catch { }
                }
                IntPtr found = IntPtr.Zero;
                EnumWindows(delegate(IntPtr h, IntPtr l)
                {
                    if (found != IntPtr.Zero) return true;
                    if (ClassNameOf(h) != "Electron_NotifyIconHostWindow") return true;
                    uint pid; GetWindowThreadProcessId(h, out pid);
                    if (pids.Contains(pid)) { found = h; return false; }
                    return true;
                }, IntPtr.Zero);
                if (found == IntPtr.Zero) return false;
                for (uint uid = 0; uid < 32; uid++)
                {
                    NOTIFYICONIDENTIFIER id = new NOTIFYICONIDENTIFIER();
                    id.cbSize = (uint)Marshal.SizeOf(typeof(NOTIFYICONIDENTIFIER));
                    id.hWnd = found;
                    id.uID = uid;
                    RECT r;
                    if (Shell_NotifyIconGetRect(ref id, out r) == 0)
                    {
                        nativeTrayHwnd = found;
                        nativeTrayUid = uid;
                        return true;
                    }
                }
            }
            catch { }
            return false;
        }

        private static bool SendTrayModify(IntPtr iconHandle, string tip)
        {
            if (!EnsureTrayTarget()) return false;
            NOTIFYICONDATA nid = new NOTIFYICONDATA();
            nid.cbSize = (uint)Marshal.SizeOf(typeof(NOTIFYICONDATA));
            nid.hWnd = nativeTrayHwnd;
            nid.uID = nativeTrayUid;
            nid.uFlags = NIF_ICON | NIF_TIP | NIF_SHOWTIP;
            nid.hIcon = iconHandle;
            nid.szTip = TrimTip(tip);
            bool ok = Shell_NotifyIcon(NIM_MODIFY, ref nid);
            if (!ok) { nativeTrayHwnd = IntPtr.Zero; nativeTrayUid = 0; }
            return ok;
        }

        private static void ApplyNativeTray(int count, string tip)
        {
            if (count > 0)
            {
                IntPtr hIcon = composedTrayIcon != null ? composedTrayIcon.Handle : IntPtr.Zero;
                if (hIcon == IntPtr.Zero) return;
                if (SendTrayModify(hIcon, tip)) trayModified = true;
            }
            else
            {
                RestoreNativeTray();
            }
        }

        private static void RestoreNativeTray()
        {
            if (originalTrayIcon == null) return;
            if (SendTrayModify(originalTrayIcon.Handle, OriginalTooltip)) trayModified = false;
        }

        private static void UpdateTaskbarOverlay(int count, string tip)
        {
            try
            {
                IntPtr hwnd = FindDshWindow();
                if (hwnd == IntPtr.Zero) return;
                if (taskbar == null)
                {
                    taskbar = (ITaskbarList3)new TaskbarList();
                    taskbar.HrInit();
                }
                if (count > 0)
                {
                    Icon next = CreateOverlayIcon(count);
                    Icon old = overlayIcon;
                    overlayIcon = next;
                    taskbar.SetOverlayIcon(hwnd, next.Handle, tip);
                    taskbar.SetThumbnailTooltip(hwnd, tip);
                    if (old != null) { try { old.Dispose(); } catch { } }
                }
                else
                {
                    taskbar.SetOverlayIcon(hwnd, IntPtr.Zero, "");
                    taskbar.SetThumbnailTooltip(hwnd, OriginalTooltip);
                    Icon old = overlayIcon;
                    overlayIcon = null;
                    if (old != null) { try { old.Dispose(); } catch { } }
                }
            }
            catch { }
        }

        private static void ActivateDsh()
        {
            IntPtr handle = FindDshWindow();
            if (handle == IntPtr.Zero) return;
            try
            {
                ShowWindowAsync(handle, 9);
                SetForegroundWindow(handle);
            }
            catch { }
        }

        private static IntPtr FindDshWindow()
        {
            try
            {
                Process[] processes = Process.GetProcesses();
                foreach (Process p in processes)
                {
                    try
                    {
                        IntPtr handle = p.MainWindowHandle;
                        if (handle == IntPtr.Zero) continue;
                        bool byName = p.ProcessName.StartsWith("DeepSeek", StringComparison.OrdinalIgnoreCase);
                        bool byTitle = (p.MainWindowTitle ?? "").IndexOf("DeepSeek Harness", StringComparison.OrdinalIgnoreCase) >= 0;
                        if (!byName && !byTitle) continue;
                        return handle;
                    }
                    catch { }
                }
            }
            catch { }
            return IntPtr.Zero;
        }
    }
}
'@

Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.Windows.Forms', 'System.Drawing'

$trayIcon = $env:DSH_NOTIFICATIONS_TRAY_ICON
if (-not $trayIcon -or -not (Test-Path -LiteralPath $trayIcon)) {
    $candidates = New-Object System.Collections.ArrayList
    try { [void]$candidates.Add((Join-Path ([System.IO.Path]::GetDirectoryName([System.Diagnostics.Process]::GetCurrentProcess().MainModule.FileName)) 'resources\tray.ico')) } catch { }
    try { [void]$candidates.Add((Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\resources\tray.ico')) } catch { }
    try { [void]$candidates.Add((Join-Path $env:ProgramFiles 'DeepSeek Harness\resources\tray.ico')) } catch { }
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) { $trayIcon = $candidate; break }
    }
}
[DshNotifications.TrayHost]::TrayIconPath = if ($trayIcon) { $trayIcon } else { '' }
[DshNotifications.TrayHost]::AppIconPath = if ($trayIcon) { Join-Path (Split-Path -Parent $trayIcon) 'icon.png' } else { '' }
[DshNotifications.TrayHost]::ToastScript = (Join-Path $PSScriptRoot 'windows-toast.ps1')
try { [DshNotifications.TrayHost]::PowerShellPath = [System.Diagnostics.Process]::GetCurrentProcess().MainModule.FileName } catch { }
[DshNotifications.TrayHost]::Run()
