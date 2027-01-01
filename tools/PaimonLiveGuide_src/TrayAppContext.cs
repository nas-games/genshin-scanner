using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace PaimonLiveGuide
{
    internal sealed class TrayAppContext : ApplicationContext
    {
        private const string AppName = "Paimon Live Guide";
        internal const int BaseMenuWidth = 300;
        internal const int BaseHeaderHeight = 76;
        internal const int BaseItemHeight = 42;
        internal const int BaseSepHeight = 14;
        internal const int BaseSubMenuWidth = 435;
        internal const int BaseSubItemHeight = 38;
        internal const int BaseIconSize = 20;

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool DestroyIcon(IntPtr hIcon);

        private readonly ServiceManager _service;
        private readonly ScannerLauncher _scanner;
        private readonly NotifyIcon _notifyIcon;
        private readonly ContextMenuStrip _menu;
        private readonly PaimonHeaderControl _headerControl;
        private readonly ToolStripControlHost _headerHost;
        private readonly ToolStripMenuItem _openWebItem;
        private readonly ToolStripMenuItem _guideMenuItem;
        private readonly ToolStripMenuItem _updateDataMenuItem;
        private readonly ToolStripMenuItem _toggleServiceItem;
        private readonly ToolStripMenuItem _restartServiceItem;
        private readonly ToolStripMenuItem _openLogsItem;
        private readonly ToolStripMenuItem _openHoyolabItem;
        private readonly ToolStripMenuItem _installExtItem;
        private readonly ToolStripMenuItem _exitItem;
        private InstallExtensionForm _installExtForm;
        private string _selectedAccountSlug = "main";
        private readonly System.Windows.Forms.Timer _pollTimer;
        private readonly Control _uiMarshal;
        private readonly float _dpiScale;
        private readonly int _menuWidth;
        private readonly int _headerHeight;
        private readonly int _itemHeight;
        private readonly int _sepHeight;
        private readonly int _subMenuWidth;
        private readonly int _subItemHeight;
        private readonly int _iconSize;
        private readonly Font _menuFont;
        private readonly Font _menuBoldFont;
        private readonly Font _subFont;
        private readonly Font _subBoldFont;
        private readonly MenuIcons _icons;
        private readonly Bitmap _baseBitmap;
        private readonly Dictionary<ServiceState, Icon> _stateIcons = new Dictionary<ServiceState, Icon>();
        private readonly List<IntPtr> _iconHandles = new List<IntPtr>();

        private volatile ServiceStatus _currentStatus = new ServiceStatus { State = ServiceState.Stopped };
        private int _pollInFlight;
        private int _opInFlight;
        private bool _exiting;

        public TrayAppContext(string repoRoot, int port, string mapSlug, string logDirOverride, bool autoStart)
        {
            _service = new ServiceManager(repoRoot, port, mapSlug, logDirOverride);
            _service.UnexpectedExit += OnServiceUnexpectedExit;
            _scanner = new ScannerLauncher(repoRoot);
            _scanner.ScanCompleted += OnScanCompleted;
            string defaultAcct;
            _scanner.LoadAccounts(out defaultAcct);
            _selectedAccountSlug = string.IsNullOrWhiteSpace(defaultAcct) ? "main" : defaultAcct;
            _uiMarshal = new Control();
            var unusedHandle = _uiMarshal.Handle; // Force handle creation on UI thread.

            _dpiScale = GetDpiScale(_uiMarshal);
            _menuWidth = ScalePx(BaseMenuWidth, _dpiScale);
            _headerHeight = ScalePx(BaseHeaderHeight, _dpiScale);
            _itemHeight = ScalePx(BaseItemHeight, _dpiScale);
            _sepHeight = ScalePx(BaseSepHeight, _dpiScale);
            _subMenuWidth = ScalePx(BaseSubMenuWidth, _dpiScale);
            _subItemHeight = ScalePx(BaseSubItemHeight, _dpiScale);
            _iconSize = ScalePx(BaseIconSize, _dpiScale);

            _menuFont = new Font("Segoe UI", 9.75f, FontStyle.Regular);
            _menuBoldFont = new Font("Segoe UI", 9.75f, FontStyle.Bold);
            _subFont = new Font("Segoe UI", 9.25f, FontStyle.Regular);
            _subBoldFont = new Font("Segoe UI", 9.25f, FontStyle.Bold);
            _icons = new MenuIcons(_iconSize);

            _baseBitmap = LoadEmbeddedBitmap();
            BuildStateIcons();

            _menu = new ContextMenuStrip
            {
                Renderer = new DarkMenuRenderer(_dpiScale),
                ShowImageMargin = false,
                ShowCheckMargin = false,
                AutoSize = false,
                ImageScalingSize = new Size(_iconSize, _iconSize),
                Font = _menuFont,
                Padding = new Padding(0, 0, 0, ScalePx(8, _dpiScale)),
                DropShadowEnabled = true
            };
            _menu.Opening += OnMenuOpening;
            _menu.Opened += delegate { Win11Dwm.TryApplyRoundedCorners(_menu); };

            _headerControl = new PaimonHeaderControl(_baseBitmap, _menuWidth, _headerHeight, _dpiScale);
            _headerHost = new ToolStripControlHost(_headerControl)
            {
                AutoSize = false,
                Size = new Size(_menuWidth, _headerHeight),
                Margin = Padding.Empty,
                Padding = Padding.Empty,
                Tag = "welcome_header"
            };

            _openWebItem = CreateMainMenuItem("Open Local Web App", MenuIconKind.WebApp, _menuBoldFont);
            _openWebItem.Click += OnOpenLocalWebApp;

            _guideMenuItem = CreateMainMenuItem("Open Generated Guide", MenuIconKind.GuideBook, _menuFont);
            _guideMenuItem.DropDownOpening += OnPopulateGuidesSubmenu;
            var subDrop = new ToolStripDropDownMenu
            {
                Renderer = new DarkMenuRenderer(_dpiScale),
                ShowImageMargin = false,
                ShowCheckMargin = false,
                AutoSize = false,
                ImageScalingSize = new Size(_iconSize, _iconSize),
                Font = _subFont,
                Padding = new Padding(0, ScalePx(6, _dpiScale), 0, ScalePx(6, _dpiScale)),
                DropShadowEnabled = true
            };
            subDrop.Opened += delegate { Win11Dwm.TryApplyRoundedCorners(subDrop); };
            _guideMenuItem.DropDown = subDrop;
            _guideMenuItem.DropDownItems.Add(new ToolStripMenuItem("Loading…") { Enabled = false });

            _updateDataMenuItem = CreateMainMenuItem("Update Game Data", MenuIconKind.SyncScan, _menuFont);
            _updateDataMenuItem.DropDownOpening += OnPopulateUpdateSubmenu;
            var updateDrop = new ToolStripDropDownMenu
            {
                Renderer = new DarkMenuRenderer(_dpiScale),
                ShowImageMargin = false,
                ShowCheckMargin = false,
                AutoSize = false,
                ImageScalingSize = new Size(_iconSize, _iconSize),
                Font = _subFont,
                Padding = new Padding(0, ScalePx(6, _dpiScale), 0, ScalePx(6, _dpiScale)),
                DropShadowEnabled = true
            };
            updateDrop.Opened += delegate { Win11Dwm.TryApplyRoundedCorners(updateDrop); };
            _updateDataMenuItem.DropDown = updateDrop;
            _updateDataMenuItem.DropDownItems.Add(new ToolStripMenuItem("Loading…") { Enabled = false });

            _toggleServiceItem = CreateMainMenuItem("Start Service", MenuIconKind.StartPlay, _menuFont);
            _toggleServiceItem.Click += OnToggleService;

            _restartServiceItem = CreateMainMenuItem("Restart Service", MenuIconKind.Restart, _menuFont);
            _restartServiceItem.Visible = false;
            _restartServiceItem.Click += OnRestartService;

            _openHoyolabItem = CreateMainMenuItem("Open HoYoLAB Map", MenuIconKind.MapPin, _menuFont);
            _openHoyolabItem.Click += delegate { OpenTarget(_service.HoYoLabMapUrl); };

            _installExtItem = CreateMainMenuItem("Install Chrome Extension…", MenuIconKind.Extension, _menuFont);
            _installExtItem.Click += OnOpenInstallExtension;

            _openLogsItem = CreateMainMenuItem("Open Logs Folder", MenuIconKind.LogsFolder, _menuFont);
            _openLogsItem.Click += OnOpenLogsFolder;

            _exitItem = CreateMainMenuItem("Exit Paimon Live Guide", MenuIconKind.ExitDoor, _menuFont);
            _exitItem.Click += OnExitClicked;

            _menu.Items.Add(_headerHost);
            _menu.Items.Add(CreateSeparator(_menuWidth));
            _menu.Items.Add(_openWebItem);
            _menu.Items.Add(_guideMenuItem);
            _menu.Items.Add(_updateDataMenuItem);
            _menu.Items.Add(CreateSeparator(_menuWidth));
            _menu.Items.Add(_toggleServiceItem);
            _menu.Items.Add(_restartServiceItem);
            _menu.Items.Add(CreateSeparator(_menuWidth));
            _menu.Items.Add(_openHoyolabItem);
            _menu.Items.Add(_installExtItem);
            _menu.Items.Add(_openLogsItem);
            _menu.Items.Add(CreateSeparator(_menuWidth));
            _menu.Items.Add(_exitItem);
            SyncMainMenuHeight();

            _notifyIcon = new NotifyIcon
            {
                Icon = GetStateIcon(ServiceState.Stopped),
                Text = AppName + " — Checking…",
                ContextMenuStrip = _menu,
                Visible = true
            };
            _notifyIcon.DoubleClick += OnOpenLocalWebApp;

            _pollTimer = new System.Windows.Forms.Timer { Interval = 2000 };
            _pollTimer.Tick += delegate { TriggerPoll(); };
            _pollTimer.Start();

            AppLog.Info(string.Format(CultureInfo.InvariantCulture,
                "TrayAppContext initialized (repo={0}, port={1}, map={2}, autoStart={3})",
                repoRoot, port, mapSlug, autoStart));

            ThreadPool.QueueUserWorkItem(delegate
            {
                var st = _service.PollStatus();
                MarshalUpdate(st);
                if (autoStart && st.State == ServiceState.Stopped)
                {
                    var res = _service.StartService();
                    if (!res.Ok)
                    {
                        ShowBalloon(AppName, res.Message, ToolTipIcon.Error);
                    }
                    else
                    {
                        ShowBalloon(AppName, "Starting Live Map Sync service…", ToolTipIcon.Info);
                    }
                    MarshalUpdate(_service.PollStatus());
                }
                else if (st.IsRunning)
                {
                    ShowBalloon(
                        AppName,
                        string.Format(CultureInfo.InvariantCulture,
                            "Attached to running Live Map Sync on port {0}.", _service.Port),
                        ToolTipIcon.Info);
                }
            });
        }

        public void ShowAlreadyRunningNotice()
        {
            ShowBalloon(
                AppName,
                "Already running in the system tray. Right-click the icon for options.",
                ToolTipIcon.Info);
        }

        private void OnServiceUnexpectedExit(int exitCode, string lastStderr)
        {
            string msg = string.Format(CultureInfo.InvariantCulture,
                "Live Map Sync exited unexpectedly (code {0}).", exitCode);
            if (!string.IsNullOrEmpty(lastStderr))
            {
                string trimmed = lastStderr.Length > 140 ? lastStderr.Substring(0, 137) + "…" : lastStderr;
                msg += " " + trimmed;
            }
            ShowBalloon(AppName, msg, ToolTipIcon.Error);
            TriggerPoll();
        }

        private void OnMenuOpening(object sender, System.ComponentModel.CancelEventArgs e)
        {
            ApplyStatusToUi(_currentStatus);
            TriggerPoll();
        }

        internal static float GetDpiScale(Control control)
        {
            try
            {
                using (var g = control.CreateGraphics())
                {
                    return Math.Max(1.0f, g.DpiX / 96f);
                }
            }
            catch
            {
                return 1.0f;
            }
        }

        internal static int ScalePx(float px, float scale)
        {
            return (int)Math.Round(px * scale);
        }

        private ToolStripMenuItem CreateMainMenuItem(string text, MenuIconKind iconKind, Font font)
        {
            return new ToolStripMenuItem(text)
            {
                AutoSize = false,
                Size = new Size(_menuWidth, _itemHeight),
                Font = font,
                Image = _icons.Get(iconKind, DarkColorTable.IconColor),
                ImageAlign = ContentAlignment.MiddleLeft,
                TextAlign = ContentAlignment.MiddleLeft,
                Margin = Padding.Empty,
                Padding = Padding.Empty
            };
        }

        private ToolStripMenuItem CreateSubMenuItem(string text, MenuIconKind iconKind, Font font, string tooltip = null)
        {
            return new ToolStripMenuItem(text)
            {
                AutoSize = false,
                Size = new Size(_subMenuWidth, _subItemHeight),
                Font = font,
                Image = _icons.Get(iconKind, DarkColorTable.IconColor),
                ImageAlign = ContentAlignment.MiddleLeft,
                TextAlign = ContentAlignment.MiddleLeft,
                ToolTipText = tooltip ?? string.Empty,
                Margin = Padding.Empty,
                Padding = Padding.Empty
            };
        }

        private ToolStripSeparator CreateSeparator(int width)
        {
            return new ToolStripSeparator
            {
                AutoSize = false,
                Size = new Size(width, _sepHeight),
                Margin = Padding.Empty
            };
        }

        private void OnPopulateGuidesSubmenu(object sender, EventArgs e)
        {
            var items = _guideMenuItem.DropDownItems;
            // Dispose previous dynamic items cleanly (without disposing shared fonts/icons).
            while (items.Count > 0)
            {
                var old = items[0];
                items.RemoveAt(0);
                old.Dispose();
            }

            string lmsGuide = Path.Combine(_service.GuidesDir, "live-map-sync.md");
            if (File.Exists(lmsGuide))
            {
                var lmsItem = CreateSubMenuItem("Live Map Sync Guide (.md)", MenuIconKind.MapPin, _subFont, "live-map-sync.md");
                lmsItem.Click += delegate { OpenTarget(lmsGuide); };
                items.Add(lmsItem);
            }

            // Dynamic Markdown guides from guides/
            if (Directory.Exists(_service.GuidesDir))
            {
                var mdFiles = Directory.GetFiles(_service.GuidesDir, "*.md");
                Array.Sort(mdFiles, StringComparer.OrdinalIgnoreCase);
                bool addedSep = false;
                foreach (string md in mdFiles)
                {
                    string fileName = Path.GetFileName(md);
                    if (string.Equals(fileName, "live-map-sync.md", StringComparison.OrdinalIgnoreCase))
                        continue;
                    if (!addedSep)
                    {
                        items.Add(CreateSeparator(_subMenuWidth));
                        addedSep = true;
                    }
                    string captured = md;
                    string label = ReadMarkdownTitle(md) ?? PrettifyTitle(Path.GetFileNameWithoutExtension(fileName));
                    var item = CreateSubMenuItem(label, MenuIconKind.DocPage, _subFont, fileName);
                    item.Click += delegate { OpenTarget(captured); };
                    items.Add(item);
                }
            }

            // Dynamic HTML report/team guide pages from docs/
            if (Directory.Exists(_service.DocsDir))
            {
                var htmlFiles = Directory.GetFiles(_service.DocsDir, "*.html");
                Array.Sort(htmlFiles, StringComparer.OrdinalIgnoreCase);
                bool addedSep = false;
                foreach (string html in htmlFiles)
                {
                    string fileName = Path.GetFileName(html);
                    if (string.Equals(fileName, "index.html", StringComparison.OrdinalIgnoreCase) ||
                        string.Equals(fileName, "ingame.html", StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }
                    if (!addedSep)
                    {
                        items.Add(CreateSeparator(_subMenuWidth));
                        addedSep = true;
                    }
                    string route = "/" + fileName;
                    string label = ReadHtmlTitle(html) ?? PrettifyTitle(Path.GetFileNameWithoutExtension(fileName));
                    var item = CreateSubMenuItem(label, MenuIconKind.TeamStar, _subFont, route);
                    item.Click += delegate { OpenLocalPage(route); };
                    items.Add(item);
                }
            }

            items.Add(CreateSeparator(_subMenuWidth));
            var openFolder = CreateSubMenuItem("Open Guides Folder", MenuIconKind.LogsFolder, _subFont);
            openFolder.Click += delegate
            {
                if (Directory.Exists(_service.GuidesDir))
                {
                    OpenTarget(_service.GuidesDir);
                }
                else
                {
                    ShowBalloon(AppName, "Guides folder not found: " + _service.GuidesDir, ToolTipIcon.Warning);
                }
            };
            items.Add(openFolder);
            int subH = ScalePx(12, _dpiScale); // top + bottom padding
            foreach (ToolStripItem si in items)
            {
                subH += si.Height;
            }
            _guideMenuItem.DropDown.Size = new Size(_subMenuWidth, subH);
        }

        private void OnPopulateUpdateSubmenu(object sender, EventArgs e)
        {
            var items = _updateDataMenuItem.DropDownItems;
            while (items.Count > 0)
            {
                var old = items[0];
                items.RemoveAt(0);
                old.Dispose();
            }

            int width = ScalePx(335, _dpiScale);
            string defaultSlug;
            var accounts = _scanner.LoadAccounts(out defaultSlug);
            var statusSnap = _currentStatus;
            string detectedSlug = statusSnap != null ? statusSnap.DetectedAccountSlug : null;
            bool uidPresent = statusSnap != null && statusSnap.UidPresent;
            bool uidBound = statusSnap != null && statusSnap.DetectedAccountBound;

            if (!string.IsNullOrWhiteSpace(detectedSlug))
            {
                foreach (var a in accounts)
                {
                    if (string.Equals(a.Slug, detectedSlug, StringComparison.OrdinalIgnoreCase))
                    {
                        _selectedAccountSlug = a.Slug;
                        break;
                    }
                }
            }

            bool selectedExists = false;
            foreach (var a in accounts)
            {
                if (string.Equals(a.Slug, _selectedAccountSlug, StringComparison.OrdinalIgnoreCase))
                {
                    selectedExists = true;
                    break;
                }
            }
            if (!selectedExists) _selectedAccountSlug = defaultSlug;

            // Account switcher rows
            foreach (var acct in accounts)
            {
                bool active = string.Equals(acct.Slug, _selectedAccountSlug, StringComparison.OrdinalIgnoreCase);
                bool inGame = !string.IsNullOrWhiteSpace(detectedSlug) &&
                    string.Equals(acct.Slug, detectedSlug, StringComparison.OrdinalIgnoreCase);
                string prefix = active ? "● " : "";
                string suffix = inGame ? "  [In-Game]" : "";
                string text = prefix + "Account: " + acct.DisplayText + suffix;
                var aItem = new ToolStripMenuItem(text)
                {
                    AutoSize = false,
                    Size = new Size(width, _subItemHeight),
                    Font = active ? _subBoldFont : _subFont,
                    Image = _icons.Get(MenuIconKind.AccountUser, active ? DarkColorTable.Gold : DarkColorTable.TextMuted),
                    ImageAlign = ContentAlignment.MiddleLeft,
                    TextAlign = ContentAlignment.MiddleLeft,
                    Margin = Padding.Empty,
                    Padding = Padding.Empty
                };
                string capturedSlug = acct.Slug;
                string capturedDisplay = acct.DisplayText;
                aItem.Click += delegate
                {
                    _selectedAccountSlug = capturedSlug;
                    ShowBalloon(AppName, "Scanner account set to " + capturedDisplay + ".", ToolTipIcon.Info);
                };
                items.Add(aItem);
            }

            if (uidPresent && !uidBound)
            {
                items.Add(CreateSeparator(width));
                foreach (var acct in accounts)
                {
                    string capturedSlug = acct.Slug;
                    string capturedLabel = acct.DisplayText;
                    var bindItem = new ToolStripMenuItem("Bind Current Login → " + capturedLabel)
                    {
                        AutoSize = false,
                        Size = new Size(width, _subItemHeight),
                        Font = _subFont,
                        Image = _icons.Get(MenuIconKind.AccountUser, DarkColorTable.Gold),
                        ImageAlign = ContentAlignment.MiddleLeft,
                        TextAlign = ContentAlignment.MiddleLeft,
                        Margin = Padding.Empty,
                        Padding = Padding.Empty
                    };
                    bindItem.Click += delegate
                    {
                        var res = _service.BindCurrentAccount(capturedSlug);
                        if (res.Ok) _selectedAccountSlug = capturedSlug;
                        ShowBalloon(AppName, res.Message, res.Ok ? ToolTipIcon.Info : ToolTipIcon.Error);
                        TriggerPoll();
                    };
                    items.Add(bindItem);
                }
            }

            items.Add(CreateSeparator(width));

            var actions = new[]
            {
                new { Action = ScanAction.UpdateTeam, Icon = MenuIconKind.UsersParty },
                new { Action = ScanAction.UpdateArtifacts, Icon = MenuIconKind.ArtifactDiamond },
                new { Action = ScanAction.UpdateWeapons, Icon = MenuIconKind.WeaponSword },
                new { Action = ScanAction.UpdateMaterials, Icon = MenuIconKind.MaterialsCube },
                new { Action = ScanAction.UpdateDevItems, Icon = MenuIconKind.DevItemsFlask },
                new { Action = ScanAction.UpdateRecipes, Icon = MenuIconKind.CookingPot }
            };

            foreach (var entry in actions)
            {
                var captured = entry.Action;
                var item = new ToolStripMenuItem(ScannerLauncher.GetActionLabel(captured))
                {
                    AutoSize = false,
                    Size = new Size(width, _subItemHeight),
                    Font = _subFont,
                    Image = _icons.Get(entry.Icon, DarkColorTable.IconColor),
                    ImageAlign = ContentAlignment.MiddleLeft,
                    TextAlign = ContentAlignment.MiddleLeft,
                    ToolTipText = ScannerLauncher.GetActionHint(captured),
                    Margin = Padding.Empty,
                    Padding = Padding.Empty
                };
                item.Click += delegate { OnRunScanAction(captured); };
                items.Add(item);
            }

            int h = ScalePx(12, _dpiScale);
            foreach (ToolStripItem si in items) h += si.Height;
            _updateDataMenuItem.DropDown.Size = new Size(width, h);
        }

        private void OnRunScanAction(ScanAction action)
        {
            if (_scanner.IsScanRunning)
            {
                ShowBalloon(AppName, "A scan window is already running. Wait for it to finish first.", ToolTipIcon.Warning);
                return;
            }

            string defaultSlug;
            var accounts = _scanner.LoadAccounts(out defaultSlug);
            string display = _selectedAccountSlug;
            foreach (var a in accounts)
            {
                if (string.Equals(a.Slug, _selectedAccountSlug, StringComparison.OrdinalIgnoreCase))
                {
                    display = a.DisplayText;
                    break;
                }
            }

            string label = ScannerLauncher.GetActionLabel(action);
            string hint = ScannerLauncher.GetActionHint(action);
            var screenInfo = _service.PollLiveScreen();
            bool isRecipes = action == ScanAction.UpdateRecipes;
            bool isCookingScreen = screenInfo.Reachable && string.Equals(screenInfo.Screen, "cooking", StringComparison.OrdinalIgnoreCase);
            string screenLine;
            if (screenInfo.Reachable && screenInfo.IsBlocked && !(isRecipes && isCookingScreen))
            {
                string blockedName = string.IsNullOrEmpty(screenInfo.ScreenLabel) ? screenInfo.Screen : screenInfo.ScreenLabel;
                MessageBox.Show(
                    string.Format(CultureInfo.InvariantCulture,
                        "Cannot run {0} right now — current screen is '{1}'.\n\n" +
                        "{2}",
                        label,
                        blockedName,
                        isRecipes
                            ? "Please open the Cook menu or stand in front of a stove with 'F Cook' visible first."
                            : "Please switch to Open World or a normal menu (e.g. Character/Inventory/Paimon Menu) first."),
                    AppName + " — " + label,
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
                return;
            }
            if (isRecipes)
            {
                screenLine = isCookingScreen
                    ? "• Detected screen: Cook menu (ready!)"
                    : "• IMPORTANT: Stand in front of a stove with \"F Cook\" visible, OR open the Cook menu first (avoid NPCs/other prompts — scanner presses F)";
            }
            else if (screenInfo.Reachable && screenInfo.IsOpenWorld)
            {
                screenLine = "• Detected screen: Open World (ready!)";
            }
            else if (screenInfo.Reachable && screenInfo.IsClosableMenu)
            {
                string menuName = string.IsNullOrEmpty(screenInfo.ScreenLabel) ? screenInfo.Screen : screenInfo.ScreenLabel;
                screenLine = string.Format(CultureInfo.InvariantCulture,
                    "• Detected screen: {0} (will auto-return to Open World)", menuName);
            }
            else
            {
                screenLine = "• Open World or any closable menu works (auto-return uses Live Map Sync)";
            }

            var choice = MessageBox.Show(
                string.Format(CultureInfo.InvariantCulture,
                    "{0} for {1}?\n\n{2}\n\n" +
                    "Before clicking Yes:\n" +
                    "{3}\n" +
                    "• Confirm the active in-game login matches {1}\n" +
                    "• Approve the Windows UAC prompt\n" +
                    "• Do not move the mouse or press keys while scanning\n\n" +
                    "Runs silently in the background — a notification appears when done.",
                    label, display, hint, screenLine),
                AppName + " — " + label,
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Information,
                MessageBoxDefaultButton.Button1);

            if (choice != DialogResult.Yes) return;

            var res = _scanner.LaunchScan(action, _selectedAccountSlug);
            ShowBalloon(AppName, res.Message, res.Ok ? ToolTipIcon.Info : ToolTipIcon.Error);
        }

        private void OnScanCompleted(ScanCompletedInfo info)
        {
            ToolTipIcon icon = info.ExitCode != 0
                ? ToolTipIcon.Error
                : (info.HasWarnings ? ToolTipIcon.Warning : ToolTipIcon.Info);
            ShowBalloon(AppName + " — " + info.Title, info.Summary, icon);
        }

        private void OnOpenLocalWebApp(object sender, EventArgs e)
        {
            OpenLocalPage("/index.html");
        }

        private void OpenLocalPage(string route)
        {
            string url = _service.BaseUrl + route;
            var snap = _currentStatus;
            if (snap.IsRunning)
            {
                OpenTarget(url);
                return;
            }

            if (snap.State == ServiceState.PortBusy)
            {
                ShowBalloon(
                    AppName,
                    string.Format(CultureInfo.InvariantCulture,
                        "Port {0} is occupied by another app. Cannot open {1}.", _service.Port, route),
                    ToolTipIcon.Warning);
                return;
            }

            if (Interlocked.CompareExchange(ref _opInFlight, 1, 0) != 0)
            {
                ShowBalloon(AppName, "Service operation already in progress…", ToolTipIcon.Info);
                return;
            }

            ShowBalloon(AppName, "Starting Live Map Sync to open the web app…", ToolTipIcon.Info);
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    if (_currentStatus.State != ServiceState.Starting)
                    {
                        var res = _service.StartService();
                        if (!res.Ok)
                        {
                            ShowBalloon(AppName, res.Message, ToolTipIcon.Error);
                            return;
                        }
                    }
                    bool ready = _service.WaitUntilReady(15000);
                    MarshalUpdate(_service.PollStatus());
                    if (ready)
                    {
                        MarshalAction(delegate { OpenTarget(url); });
                    }
                    else
                    {
                        ShowBalloon(
                            AppName,
                            "Live Map Sync is still loading (large map cache). Try opening the web app again shortly.",
                            ToolTipIcon.Warning);
                    }
                }
                finally
                {
                    Interlocked.Exchange(ref _opInFlight, 0);
                }
            });
        }

        private void OnToggleService(object sender, EventArgs e)
        {
            if (Interlocked.CompareExchange(ref _opInFlight, 1, 0) != 0) return;

            var snap = _currentStatus;
            bool shouldStop = snap.IsRunning || snap.State == ServiceState.Starting;
            _toggleServiceItem.Enabled = false;
            _restartServiceItem.Enabled = false;

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    var res = shouldStop ? _service.StopService() : _service.StartService();
                    var st = _service.PollStatus();
                    MarshalUpdate(st);
                    ShowBalloon(AppName, res.Message, res.Ok ? ToolTipIcon.Info : ToolTipIcon.Error);
                }
                finally
                {
                    Interlocked.Exchange(ref _opInFlight, 0);
                }
            });
        }

        private void OnRestartService(object sender, EventArgs e)
        {
            if (Interlocked.CompareExchange(ref _opInFlight, 1, 0) != 0) return;

            _toggleServiceItem.Enabled = false;
            _restartServiceItem.Enabled = false;
            ShowBalloon(AppName, "Restarting Live Map Sync…", ToolTipIcon.Info);

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    var stopRes = _service.StopService();
                    if (!stopRes.Ok)
                    {
                        MarshalUpdate(_service.PollStatus());
                        ShowBalloon(AppName, stopRes.Message, ToolTipIcon.Error);
                        return;
                    }
                    var startRes = _service.StartService();
                    MarshalUpdate(_service.PollStatus());
                    ShowBalloon(
                        AppName,
                        startRes.Ok ? "Live Map Sync restarting…" : startRes.Message,
                        startRes.Ok ? ToolTipIcon.Info : ToolTipIcon.Error);
                }
                finally
                {
                    Interlocked.Exchange(ref _opInFlight, 0);
                }
            });
        }

        private void OnOpenInstallExtension(object sender, EventArgs e)
        {
            if (_installExtForm != null && !_installExtForm.IsDisposed)
            {
                if (_installExtForm.WindowState == FormWindowState.Minimized)
                {
                    _installExtForm.WindowState = FormWindowState.Normal;
                }
                _installExtForm.Activate();
                return;
            }
            _installExtForm = new InstallExtensionForm(_service, _baseBitmap, _dpiScale);
            _installExtForm.FormClosed += delegate { _installExtForm = null; };
            _installExtForm.Show();
        }

        private void OnOpenLogsFolder(object sender, EventArgs e)
        {
            try
            {
                Directory.CreateDirectory(_service.LogsDir);
                OpenTarget(_service.LogsDir);
            }
            catch (Exception ex)
            {
                ShowBalloon(AppName, "Could not open logs folder: " + ex.Message, ToolTipIcon.Error);
            }
        }

        private void OnExitClicked(object sender, EventArgs e)
        {
            if (_exiting) return;

            var status = _service.PollStatus();
            bool shouldStop = false;
            if (status.State == ServiceState.RunningManaged ||
                (status.State == ServiceState.Starting && _service.HasOwnedProcess))
            {
                shouldStop = true;
            }
            else if (status.State == ServiceState.RunningExternal)
            {
                var choice = MessageBox.Show(
                    string.Format(CultureInfo.InvariantCulture,
                        "Live Map Sync is running externally on port {0}.\n\n" +
                        "Stop the Live Map Sync service too before exiting?",
                        _service.Port),
                    AppName,
                    MessageBoxButtons.YesNoCancel,
                    MessageBoxIcon.Question,
                    MessageBoxDefaultButton.Button2);

                if (choice == DialogResult.Cancel) return;
                shouldStop = choice == DialogResult.Yes;
            }

            _exiting = true;
            _pollTimer.Stop();
            _notifyIcon.Visible = false;

            if (shouldStop)
            {
                ThreadPool.QueueUserWorkItem(delegate
                {
                    var res = _service.StopService();
                    MarshalAction(delegate
                    {
                        if (!res.Ok)
                        {
                            MessageBox.Show(res.Message, AppName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                        }
                        ShutdownAndExit();
                    });
                });
                return;
            }

            ShutdownAndExit();
        }

        private void ShutdownAndExit()
        {
            AppLog.Info("Paimon Live Guide shutting down.");
            if (_installExtForm != null && !_installExtForm.IsDisposed)
            {
                _installExtForm.Close();
                _installExtForm.Dispose();
                _installExtForm = null;
            }
            _notifyIcon.Visible = false;
            _notifyIcon.Dispose();
            _pollTimer.Dispose();
            _menu.Dispose();
            _service.Dispose();
            foreach (var kv in _stateIcons)
            {
                if (kv.Value != null) kv.Value.Dispose();
            }
            _stateIcons.Clear();
            foreach (IntPtr h in _iconHandles)
            {
                DestroyIcon(h);
            }
            _iconHandles.Clear();
            if (_baseBitmap != null) _baseBitmap.Dispose();
            _icons.Dispose();
            _menuFont.Dispose();
            _menuBoldFont.Dispose();
            _subFont.Dispose();
            _subBoldFont.Dispose();
            _uiMarshal.Dispose();
            ExitThread();
        }

        private void TriggerPoll()
        {
            if (_exiting) return;
            if (Interlocked.CompareExchange(ref _pollInFlight, 1, 0) != 0) return;

            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    var st = _service.PollStatus();
                    MarshalUpdate(st);
                }
                finally
                {
                    Interlocked.Exchange(ref _pollInFlight, 0);
                }
            });
        }

        private void MarshalAction(Action action)
        {
            if (_uiMarshal.IsDisposed || !_uiMarshal.IsHandleCreated) return;
            try
            {
                _uiMarshal.BeginInvoke(action);
            }
            catch (ObjectDisposedException) { }
            catch (InvalidOperationException) { }
        }

        private void MarshalUpdate(ServiceStatus status)
        {
            if (_exiting) return;
            MarshalAction(delegate { ApplyStatusToUi(status); });
        }

        private void ApplyStatusToUi(ServiceStatus st)
        {
            _currentStatus = st;
            if (_exiting) return;
            _notifyIcon.Icon = GetStateIcon(st.State);
            bool busy = Interlocked.CompareExchange(ref _opInFlight, 0, 0) != 0;

            string statusText;
            string tooltip;
            Color dotColor;
            switch (st.State)
            {
                case ServiceState.RunningManaged:
                case ServiceState.RunningExternal:
                    string suffix = st.State == ServiceState.RunningExternal ? " (external)" : "";
                    statusText = string.Format(CultureInfo.InvariantCulture, "Running :{0}{1}", _service.Port, suffix);
                    dotColor = st.State == ServiceState.RunningExternal
                        ? Color.FromArgb(56, 189, 248)
                        : Color.FromArgb(16, 214, 176);
                    if (!string.IsNullOrEmpty(st.MapLoading))
                    {
                        tooltip = string.Format(CultureInfo.InvariantCulture, "{0} — Loading {1}", AppName, st.MapLoading);
                    }
                    else if (st.GameFound)
                    {
                        tooltip = string.Format(CultureInfo.InvariantCulture, "{0} — Live · {1}×{2} · {3:0.0} fps",
                            AppName, st.GameWidth, st.GameHeight, st.Fps);
                        statusText = string.Format(CultureInfo.InvariantCulture, "Live · {0}×{1} · {2:0.0} fps",
                            st.GameWidth, st.GameHeight, st.Fps);
                    }
                    else
                    {
                        tooltip = string.Format(CultureInfo.InvariantCulture, "{0} — Running · Waiting for game", AppName);
                    }
                    if (st.ExtensionConnected)
                    {
                        statusText += " · Ext OK";
                    }
                    if (!string.IsNullOrEmpty(st.DetectedAccountLabel))
                    {
                        statusText += " · " + st.DetectedAccountLabel;
                        tooltip += " · " + st.DetectedAccountLabel;
                    }
                    else if (st.UidPresent && !st.DetectedAccountBound)
                    {
                        statusText += " · Unbound";
                        tooltip += " · Unbound login";
                    }
                    _toggleServiceItem.Text = "Stop Service";
                    _toggleServiceItem.Image = _icons.Get(MenuIconKind.StopSquare, DarkColorTable.IconColor);
                    _toggleServiceItem.Enabled = !busy;
                    _restartServiceItem.Visible = true;
                    _restartServiceItem.Enabled = !busy;
                    break;

                case ServiceState.Starting:
                    statusText = "Starting Live Map Sync…";
                    dotColor = Color.FromArgb(245, 190, 66);
                    tooltip = AppName + " — Starting…";
                    _toggleServiceItem.Text = "Stop Service";
                    _toggleServiceItem.Image = _icons.Get(MenuIconKind.StopSquare, DarkColorTable.IconColor);
                    _toggleServiceItem.Enabled = !busy;
                    _restartServiceItem.Visible = false;
                    break;

                case ServiceState.Stopping:
                    statusText = "Stopping Live Map Sync…";
                    dotColor = Color.FromArgb(245, 190, 66);
                    tooltip = AppName + " — Stopping…";
                    _toggleServiceItem.Text = "Stopping…";
                    _toggleServiceItem.Image = _icons.Get(MenuIconKind.StopSquare, DarkColorTable.TextMuted);
                    _toggleServiceItem.Enabled = false;
                    _restartServiceItem.Visible = false;
                    break;

                case ServiceState.PortBusy:
                    statusText = string.Format(CultureInfo.InvariantCulture, "Port {0} in use (other app)", _service.Port);
                    dotColor = Color.FromArgb(239, 83, 80);
                    tooltip = string.Format(CultureInfo.InvariantCulture, "{0} — Port {1} busy", AppName, _service.Port);
                    _toggleServiceItem.Text = "Start Service";
                    _toggleServiceItem.Image = _icons.Get(MenuIconKind.StartPlay, DarkColorTable.TextMuted);
                    _toggleServiceItem.Enabled = false;
                    _restartServiceItem.Visible = false;
                    break;

                default:
                    statusText = "Service Stopped";
                    dotColor = Color.FromArgb(148, 163, 184);
                    tooltip = AppName + " — Stopped";
                    _toggleServiceItem.Text = "Start Service";
                    _toggleServiceItem.Image = _icons.Get(MenuIconKind.StartPlay, DarkColorTable.IconColor);
                    _toggleServiceItem.Enabled = !busy;
                    _restartServiceItem.Visible = false;
                    break;
            }

            _headerControl.UpdateStatus(AppName, statusText, dotColor);
            if (st.ExtensionConnected)
            {
                string ev = string.IsNullOrEmpty(st.ExtensionVersion) ? "" : " (v" + st.ExtensionVersion + ")";
                _installExtItem.Text = "Chrome Extension" + ev;
            }
            else
            {
                _installExtItem.Text = "Install Chrome Extension…";
            }
            SyncMainMenuHeight();
            if (tooltip.Length > 63) tooltip = tooltip.Substring(0, 62) + "…";
            _notifyIcon.Text = tooltip;
        }

        private void SyncMainMenuHeight()
        {
            int exactH = ScalePx(8, _dpiScale);
            exactH += _headerHeight;
            exactH += _sepHeight * 4;
            exactH += _itemHeight * (_restartServiceItem.Visible ? 9 : 8);
            if (_menu.Size.Width != _menuWidth || _menu.Size.Height != exactH)
            {
                _menu.Size = new Size(_menuWidth, exactH);
            }
        }

        private void ShowBalloon(string title, string text, ToolTipIcon icon)
        {
            if (_exiting) return;
            MarshalAction(delegate
            {
                if (!_exiting && _notifyIcon.Visible)
                {
                    _notifyIcon.ShowBalloonTip(3000, title, text, icon);
                }
            });
        }

        private void OpenTarget(string target)
        {
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = target,
                    UseShellExecute = true
                });
            }
            catch (Exception ex)
            {
                AppLog.Warn("Failed to open target '" + target + "': " + ex.Message);
                MessageBox.Show(
                    "Could not open:\n" + target + "\n\n" + ex.Message,
                    AppName,
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
            }
        }

        internal static string EscapeMenuText(string text)
        {
            // DarkMenuRenderer renders with TextFormatFlags.NoPrefix, so single '&' displays literally.
            return text ?? string.Empty;
        }

        internal static string ReadMarkdownTitle(string path)
        {
            try
            {
                using (var reader = new StreamReader(path, Encoding.UTF8))
                {
                    for (int i = 0; i < 10; i++)
                    {
                        string line = reader.ReadLine();
                        if (line == null) break;
                        string trimmed = line.Trim();
                        if (trimmed.StartsWith("# ", StringComparison.Ordinal))
                        {
                            string title = trimmed.Substring(2).Replace("`", "").Trim();
                            if (!string.IsNullOrEmpty(title)) return title;
                        }
                    }
                }
            }
            catch { }
            return null;
        }

        internal static string ReadHtmlTitle(string path)
        {
            try
            {
                using (var reader = new StreamReader(path, Encoding.UTF8))
                {
                    char[] buf = new char[2048];
                    int read = reader.Read(buf, 0, buf.Length);
                    if (read <= 0) return null;
                    string chunk = new string(buf, 0, read);
                    var m = Regex.Match(chunk, @"<title[^>]*>(.*?)</title>",
                        RegexOptions.IgnoreCase | RegexOptions.Singleline);
                    if (m.Success)
                    {
                        string title = WebUtility.HtmlDecode(m.Groups[1].Value).Trim();
                        int dash = title.IndexOf(" — Teyvat Archive", StringComparison.OrdinalIgnoreCase);
                        if (dash > 0) title = title.Substring(0, dash).Trim();
                        if (!string.IsNullOrEmpty(title)) return title;
                    }
                }
            }
            catch { }
            return null;
        }

        internal static string PrettifyTitle(string slug)
        {
            string spaced = slug.Replace('-', ' ').Replace('_', ' ');
            return CultureInfo.InvariantCulture.TextInfo.ToTitleCase(spaced);
        }

        internal static Bitmap LoadEmbeddedBitmap()
        {
            try
            {
                var asm = Assembly.GetExecutingAssembly();
                using (var stream = asm.GetManifestResourceStream("paimon_live_guide.png"))
                {
                    if (stream != null)
                    {
                        using (var img = Image.FromStream(stream))
                        {
                            return new Bitmap(img);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                AppLog.Warn("Failed to load embedded PNG icon: " + ex.Message);
            }
            return null;
        }

        internal static Bitmap RenderBadgedBitmap(Bitmap baseBitmap, Color dotColor, int size)
        {
            var bmp = new Bitmap(size, size, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.CompositingQuality = CompositingQuality.HighQuality;
                g.Clear(Color.Transparent);

                if (baseBitmap != null)
                {
                    g.DrawImage(baseBitmap, new Rectangle(0, 0, size, size));
                }

                // Crisp status dot in bottom-right corner with dark navy ring for tray readability.
                float dotSize = size * 0.25f;
                float ringPad = Math.Max(1.25f, size * 0.04f);
                float x = size - dotSize - Math.Max(1.5f, size * 0.04f);
                float y = size - dotSize - Math.Max(1.5f, size * 0.04f);
                using (var ring = new SolidBrush(Color.FromArgb(9, 18, 36)))
                {
                    g.FillEllipse(ring, x - ringPad, y - ringPad, dotSize + ringPad * 2f, dotSize + ringPad * 2f);
                }
                using (var fill = new SolidBrush(dotColor))
                {
                    g.FillEllipse(fill, x, y, dotSize, dotSize);
                }
            }
            return bmp;
        }

        private void BuildStateIcons()
        {
            // Render at native tray icon size (minimum 32px for crisp high-DPI scaling).
            int iconSize = Math.Max(32, SystemInformation.SmallIconSize.Width);
            _stateIcons[ServiceState.Stopped] = CreateBadgedIcon(Color.FromArgb(148, 163, 184), iconSize);
            _stateIcons[ServiceState.Starting] = CreateBadgedIcon(Color.FromArgb(245, 190, 66), iconSize);
            _stateIcons[ServiceState.Stopping] = CreateBadgedIcon(Color.FromArgb(245, 190, 66), iconSize);
            _stateIcons[ServiceState.RunningManaged] = CreateBadgedIcon(Color.FromArgb(16, 214, 176), iconSize);
            _stateIcons[ServiceState.RunningExternal] = CreateBadgedIcon(Color.FromArgb(56, 189, 248), iconSize);
            _stateIcons[ServiceState.PortBusy] = CreateBadgedIcon(Color.FromArgb(239, 83, 80), iconSize);
        }

        private Icon CreateBadgedIcon(Color dotColor, int size)
        {
            using (var bmp = RenderBadgedBitmap(_baseBitmap, dotColor, size))
            {
                IntPtr hIcon = bmp.GetHicon();
                _iconHandles.Add(hIcon);
                return Icon.FromHandle(hIcon);
            }
        }

        private Icon GetStateIcon(ServiceState state)
        {
            Icon icon;
            if (_stateIcons.TryGetValue(state, out icon)) return icon;
            return SystemIcons.Application;
        }
    }
}
