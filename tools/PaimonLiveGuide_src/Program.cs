using System;
using System.Globalization;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace PaimonLiveGuide
{
    internal static class Program
    {
        private const string MutexName = @"Local\PaimonLiveGuide_SingleInstance_v1";
        private const string ShowEventName = @"Local\PaimonLiveGuide_AlreadyRunning_v1";

        [STAThread]
        private static int Main(string[] args)
        {
            bool autoStart = true;
            bool selfTest = false;
            int port = ServiceManager.DefaultPort;
            string mapSlug = "teyvat";
            string logDirOverride = null;

            for (int i = 0; i < args.Length; i++)
            {
                string arg = args[i];
                if (string.Equals(arg, "--no-autostart", StringComparison.OrdinalIgnoreCase))
                {
                    autoStart = false;
                }
                else if (string.Equals(arg, "--self-test", StringComparison.OrdinalIgnoreCase))
                {
                    selfTest = true;
                }
                else if (string.Equals(arg, "--port", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    int parsed;
                    if (int.TryParse(args[++i], NumberStyles.Integer, CultureInfo.InvariantCulture, out parsed) &&
                        parsed > 0 && parsed <= 65535)
                    {
                        port = parsed;
                    }
                }
                else if (string.Equals(arg, "--map", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    mapSlug = args[++i];
                }
                else if (string.Equals(arg, "--log-dir", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    logDirOverride = args[++i];
                }
            }

            string repoRoot = ResolveRepoRoot();
            if (string.IsNullOrEmpty(repoRoot))
            {
                MessageBox.Show(
                    "Could not locate the Teyvat Archive repository root (expected scripts\\live_map_server.py).\n\n" +
                    "Place PaimonLiveGuide.exe inside tools\\PaimonLiveGuide\\.",
                    "Paimon Live Guide",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return 1;
            }

            string logsDir = logDirOverride ?? Path.Combine(repoRoot, "logs", "live_map_sync");
            AppLog.Configure(logsDir);

            if (selfTest)
            {
                return RunSelfTest(repoRoot, port, mapSlug, logDirOverride);
            }

            bool createdNew;
            using (var mutex = new Mutex(true, MutexName, out createdNew))
            {
                if (!createdNew)
                {
                    try
                    {
                        using (var ev = EventWaitHandle.OpenExisting(ShowEventName))
                        {
                            ev.Set();
                        }
                    }
                    catch { }
                    return 0;
                }

                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
                Application.ThreadException += delegate(object sender, ThreadExceptionEventArgs e)
                {
                    AppLog.Error("Unhandled UI thread exception", e.Exception);
                };
                AppDomain.CurrentDomain.UnhandledException += delegate(object sender, UnhandledExceptionEventArgs e)
                {
                    AppLog.Error("Unhandled domain exception", e.ExceptionObject as Exception);
                };

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                using (var showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, ShowEventName))
                using (var exitEvent = new ManualResetEvent(false))
                using (var ctx = new TrayAppContext(repoRoot, port, mapSlug, logDirOverride, autoStart))
                {
                    var watcher = new Thread(delegate()
                    {
                        WaitHandle[] handles = { showEvent, exitEvent };
                        while (true)
                        {
                            int idx = WaitHandle.WaitAny(handles);
                            if (idx == 1) break;
                            ctx.ShowAlreadyRunningNotice();
                        }
                    })
                    {
                        IsBackground = true,
                        Name = "single-instance-watcher"
                    };
                    watcher.Start();

                    Application.Run(ctx);
                    exitEvent.Set();
                    watcher.Join(500);
                }
            }
            return 0;
        }

        private static int RunSelfTest(string repoRoot, int port, string mapSlug, string logDirOverride)
        {
            // Headless end-to-end verification against an isolated port (never pass 8765 here).
            var report = new StringBuilder();
            bool allOk = true;
            Action<string, bool, string> check = delegate(string name, bool ok, string detail)
            {
                if (!ok) allOk = false;
                report.AppendLine(string.Format(CultureInfo.InvariantCulture, "[{0}] {1}: {2}",
                    ok ? "PASS" : "FAIL", name, detail));
            };

            try
            {
                // 0. Verify embedded PNG tray icon loads cleanly and renders without noise.
                using (var baseBmp = TrayAppContext.LoadEmbeddedBitmap())
                {
                    bool bmpOk = baseBmp != null && baseBmp.Width >= 256 && baseBmp.Height >= 256;
                    check("embedded_png_icon", bmpOk,
                        baseBmp != null ? string.Format(CultureInfo.InvariantCulture, "{0}x{1}", baseBmp.Width, baseBmp.Height) : "(null)");
                    if (bmpOk)
                    {
                        string previewDir = logDirOverride ?? Path.Combine(repoRoot, ".tmp");
                        Directory.CreateDirectory(previewDir);
                        using (var preview32 = TrayAppContext.RenderBadgedBitmap(baseBmp, System.Drawing.Color.FromArgb(56, 189, 248), 32))
                        {
                            preview32.Save(Path.Combine(previewDir, "tray_icon_32.png"), System.Drawing.Imaging.ImageFormat.Png);
                        }
                        using (var preview64 = TrayAppContext.RenderBadgedBitmap(baseBmp, System.Drawing.Color.FromArgb(56, 189, 248), 64))
                        {
                            preview64.Save(Path.Combine(previewDir, "tray_icon_64.png"), System.Drawing.Imaging.ImageFormat.Png);
                        }
                        // Render a full visual mock of the redesigned tray menu for inspection.
                        RenderMenuMock(baseBmp, Path.Combine(previewDir, "menu_preview.png"));
                    }
                }

                // 1. Verify guide/doc title readers and menu text escaping.
                string mdSample = Path.Combine(repoRoot, "guides", "live-map-sync.md");
                string mdTitle = File.Exists(mdSample) ? TrayAppContext.ReadMarkdownTitle(mdSample) : null;
                check("md_title", !string.IsNullOrEmpty(mdTitle), mdTitle ?? "(null)");

                string mdBtSample = Path.Combine(repoRoot, "guides", "anastasya-talent-upgrade-guide.md");
                if (File.Exists(mdBtSample))
                {
                    string btTitle = TrayAppContext.ReadMarkdownTitle(mdBtSample) ?? "";
                    check("md_strip_backticks", btTitle.IndexOf('`') < 0 && btTitle.Length > 0, btTitle);
                }

                check("menu_no_double_amp", TrayAppContext.EscapeMenuText("Audit, Fixes & Roadmap") == "Audit, Fixes & Roadmap", "single ampersand preserved");

                string htmlSample = Path.Combine(repoRoot, "docs", "epochal-advent-anastasya.html");
                string htmlTitle = File.Exists(htmlSample) ? TrayAppContext.ReadHtmlTitle(htmlSample) : null;
                check("html_title", !string.IsNullOrEmpty(htmlTitle) && htmlTitle.IndexOf("Teyvat Archive", StringComparison.OrdinalIgnoreCase) < 0,
                    htmlTitle ?? "(null)");

                // 2. Verify live server health parser against active port 8765 (read-only).
                using (var prod = new ServiceManager(repoRoot, ServiceManager.DefaultPort, mapSlug, logDirOverride))
                {
                    var st = prod.PollStatus();
                    check("poll_8765", st.IsRunning || st.State == ServiceState.Stopped,
                        string.Format(CultureInfo.InvariantCulture, "state={0} fps={1:0.0} map={2}", st.State, st.Fps, st.MapSlug));
                    int[] pids = ServiceManager.FindListeningPids(ServiceManager.DefaultPort);
                    if (st.IsRunning)
                    {
                        string cmd = pids.Length > 0 ? ServiceManager.GetProcessCommandLine(pids[0]) : "";
                        check("wmi_cmd_8765", cmd.IndexOf("live_map_server.py", StringComparison.OrdinalIgnoreCase) >= 0,
                            string.Format(CultureInfo.InvariantCulture, "pids=[{0}] cmd_ok={1}", string.Join(",", pids), cmd.Length > 0));
                    }
                }

                // 3. Verify locale-invariant double parsing.
                var d = new System.Collections.Generic.Dictionary<string, object> { { "fps", "5.5" } };
                check("invariant_double", Math.Abs(ServiceManager.GetDouble(d, "fps") - 5.5) < 0.001, "5.5 parsed");

                // 3b. Verify ScannerLauncher accounts loading & CLI flags for all 5 scan actions.
                var scanner = new ScannerLauncher(repoRoot);
                string defAcct;
                var accounts = scanner.LoadAccounts(out defAcct);
                check("scanner_accounts", accounts.Count >= 1 && !string.IsNullOrEmpty(defAcct),
                    string.Format(CultureInfo.InvariantCulture, "count={0} default={1}", accounts.Count, defAcct));
                string teamArgs = string.Join(" ", ScannerLauncher.BuildScanArguments(ScanAction.UpdateTeam, "main"));
                string artArgs = string.Join(" ", ScannerLauncher.BuildScanArguments(ScanAction.UpdateArtifacts, "main"));
                string wpnArgs = string.Join(" ", ScannerLauncher.BuildScanArguments(ScanAction.UpdateWeapons, "main"));
                string matArgs = string.Join(" ", ScannerLauncher.BuildScanArguments(ScanAction.UpdateMaterials, "main"));
                string devArgs = string.Join(" ", ScannerLauncher.BuildScanArguments(ScanAction.UpdateDevItems, "main"));
                string recArgs = string.Join(" ", ScannerLauncher.BuildScanArguments(ScanAction.UpdateRecipes, "main"));
                check("scanner_args",
                    teamArgs.Contains("--party") &&
                    artArgs.Contains("--artifacts") && artArgs.Contains("--no-weapons") && artArgs.Contains("--merge") &&
                    wpnArgs.Contains("--weapons") && wpnArgs.Contains("--no-artifacts") && wpnArgs.Contains("--merge") &&
                    matArgs.Contains("--materials") && matArgs.Contains("--no-dev-items") && matArgs.Contains("--merge") &&
                    devArgs.Contains("--dev-items") && devArgs.Contains("--no-materials") && devArgs.Contains("--merge") &&
                    recArgs.Contains("--recipes") && recArgs.Contains("--no-weapons") && recArgs.Contains("--no-dev-items") &&
                    teamArgs.Contains("--sync-db") && teamArgs.Contains("--sync-icons"),
                    "all 6 scan commands verified");

                // 4. Full start -> wait ready -> poll -> stop lifecycle on isolated port (if port != 8765).
                if (port != ServiceManager.DefaultPort)
                {
                    using (var svc = new ServiceManager(repoRoot, port, mapSlug, logDirOverride))
                    {
                        var s0 = svc.PollStatus();
                        check("isolated_initial_stopped", s0.State == ServiceState.Stopped, s0.State.ToString());

                        var startRes = svc.StartService();
                        check("isolated_start", startRes.Ok, startRes.Message);

                        bool ready = svc.WaitUntilReady(20000);
                        var s1 = svc.PollStatus();
                        check("isolated_ready", ready && s1.State == ServiceState.RunningManaged,
                            string.Format(CultureInfo.InvariantCulture, "ready={0} state={1} ver={2}", ready, s1.State, s1.Version));

                        var stopRes = svc.StopService();
                        var s2 = svc.PollStatus();
                        check("isolated_stop", stopRes.Ok && s2.State == ServiceState.Stopped,
                            string.Format(CultureInfo.InvariantCulture, "ok={0} state={1} msg={2}", stopRes.Ok, s2.State, stopRes.Message));
                    }
                }
            }
            catch (Exception ex)
            {
                allOk = false;
                report.AppendLine("[FAIL] exception: " + ex);
            }

            string resultText = report.ToString();
            string outPath = Path.Combine(logDirOverride ?? Path.Combine(repoRoot, ".tmp"), "paimon_selftest_report.txt");
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(outPath));
                File.WriteAllText(outPath, resultText, new UTF8Encoding(false));
            }
            catch { }

            return allOk ? 0 : 1;
        }

        private static void RenderMenuMock(System.Drawing.Bitmap paimonBmp, string outPath)
        {
            float scale;
            using (var tmp = new System.Windows.Forms.Control())
            {
                scale = TrayAppContext.GetDpiScale(tmp);
            }
            Func<float, int> S = delegate(float px) { return TrayAppContext.ScalePx(px, scale); };
            int w = S(TrayAppContext.BaseMenuWidth);
            int headerH = S(TrayAppContext.BaseHeaderHeight);
            int itemH = S(TrayAppContext.BaseItemHeight);
            int sepH = S(TrayAppContext.BaseSepHeight);
            int icSz = S(TrayAppContext.BaseIconSize);
            int totalH = headerH + sepH + itemH * 2 + sepH + itemH * 2 + sepH + itemH * 2 + sepH + itemH + S(8);

            using (var bmp = new System.Drawing.Bitmap(w, totalH, System.Drawing.Imaging.PixelFormat.Format32bppArgb))
            using (var g = System.Drawing.Graphics.FromImage(bmp))
            using (var bg = new System.Drawing.SolidBrush(DarkColorTable.Bg))
            using (var border = new System.Drawing.Pen(DarkColorTable.BorderSolid, 1f))
            using (var sepPen = new System.Drawing.Pen(DarkColorTable.SepColor, 1f))
            using (var hoverBrush = new System.Drawing.SolidBrush(DarkColorTable.BgHover))
            using (var font = new System.Drawing.Font("Segoe UI", 9.75f, System.Drawing.FontStyle.Regular))
            using (var boldFont = new System.Drawing.Font("Segoe UI", 9.75f, System.Drawing.FontStyle.Bold))
            using (var icons = new MenuIcons(icSz))
            using (var header = new PaimonHeaderControl(paimonBmp, w, headerH, scale))
            {
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.HighQuality;
                g.FillRectangle(bg, 0, 0, w, totalH);

                header.UpdateStatus("Paimon Live Guide", "Running :8765 (external)", System.Drawing.Color.FromArgb(56, 189, 248));
                using (var hBmp = header.RenderToBitmap())
                {
                    g.DrawImage(hBmp, 0, 0);
                }

                int y = headerH;
                Action drawSep = delegate
                {
                    g.DrawLine(sepPen, S(16), y + sepH / 2, w - S(16), y + sepH / 2);
                    y += sepH;
                };
                Action<string, MenuIconKind, bool, bool, bool> drawItem = delegate(string text, MenuIconKind kind, bool isBold, bool hasArrow, bool hover)
                {
                    if (hover)
                    {
                        using (var path = new System.Drawing.Drawing2D.GraphicsPath())
                        {
                            int mx = S(6);
                            int my = S(2);
                            var r = new System.Drawing.Rectangle(mx, y + my, w - mx * 2, itemH - my * 2);
                            int d = S(6) * 2;
                            path.AddArc(r.Left, r.Top, d, d, 180, 90);
                            path.AddArc(r.Right - d, r.Top, d, d, 270, 90);
                            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
                            path.AddArc(r.Left, r.Bottom - d, d, d, 90, 90);
                            path.CloseFigure();
                            g.FillPath(hoverBrush, path);
                        }
                    }
                    var ic = icons.Get(kind, DarkColorTable.IconColor);
                    g.DrawImage(ic, new System.Drawing.Rectangle(S(18), y + (itemH - icSz) / 2, icSz, icSz));
                    int textX = S(52);
                    TextRenderer.DrawText(
                        g,
                        text,
                        isBold ? boldFont : font,
                        new System.Drawing.Rectangle(textX, y, w - textX - S(28), itemH),
                        hover ? System.Drawing.Color.White : DarkColorTable.TextPrimary,
                        TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
                    if (hasArrow)
                    {
                        float aw = 3.2f * scale;
                        float ah = 5.0f * scale;
                        using (var ap = new System.Drawing.Pen(DarkColorTable.TextMuted, Math.Max(1.5f, 1.4f * scale))
                        {
                            StartCap = System.Drawing.Drawing2D.LineCap.Round,
                            EndCap = System.Drawing.Drawing2D.LineCap.Round,
                            LineJoin = System.Drawing.Drawing2D.LineJoin.Round
                        })
                        {
                            float cx = w - S(18);
                            float cy = y + itemH / 2f;
                            g.DrawLine(ap, cx - aw, cy - ah, cx + aw * 0.6f, cy);
                            g.DrawLine(ap, cx + aw * 0.6f, cy, cx - aw, cy + ah);
                        }
                    }
                    y += itemH;
                };

                drawSep();
                drawItem("Open Local Web App", MenuIconKind.WebApp, true, false, false);
                drawItem("Open Generated Guide", MenuIconKind.GuideBook, false, true, false);
                drawSep();
                drawItem("Stop Service", MenuIconKind.StopSquare, false, false, false);
                drawItem("Restart Service", MenuIconKind.Restart, false, false, false);
                drawSep();
                drawItem("Open HoYoLAB Map", MenuIconKind.MapPin, false, false, false);
                drawItem("Open Logs Folder", MenuIconKind.LogsFolder, false, false, true);
                drawSep();
                drawItem("Exit Paimon Live Guide", MenuIconKind.ExitDoor, false, false, false);

                g.DrawRectangle(border, 0, 0, w - 1, totalH - 1);
                bmp.Save(outPath, System.Drawing.Imaging.ImageFormat.Png);
            }
        }

        private static string ResolveRepoRoot()
        {
            string dir = AppDomain.CurrentDomain.BaseDirectory;
            for (int i = 0; i < 6 && !string.IsNullOrEmpty(dir); i++)
            {
                if (File.Exists(Path.Combine(dir, "scripts", "live_map_server.py")))
                {
                    return dir.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                }
                var parent = Directory.GetParent(dir.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
                dir = parent != null ? parent.FullName : null;
            }
            return null;
        }
    }
}
