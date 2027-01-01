using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace PaimonLiveGuide
{
    internal sealed class InstallExtensionForm : Form
    {
        private readonly ServiceManager _service;
        private readonly PaimonHeaderControl _header;
        private readonly Button _copyPathBtn;
        private readonly Button _openFolderBtn;
        private readonly Button _openChromeBtn;
        private readonly System.Windows.Forms.Timer _statusTimer;
        private readonly float _scale;
        private int _pollInFlight;

        public InstallExtensionForm(ServiceManager service, Bitmap paimonBitmap, float dpiScale)
        {
            _service = service;
            _scale = Math.Max(1.0f, dpiScale);

            Text = "Install Chrome Extension — Paimon Live Guide";
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = DarkColorTable.Bg;
            ForeColor = DarkColorTable.TextPrimary;
            ClientSize = new Size(S(500), S(356));
            Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

            try
            {
                if (paimonBitmap != null)
                {
                    IntPtr hIcon = paimonBitmap.GetHicon();
                    Icon = (Icon)Icon.FromHandle(hIcon).Clone();
                    DestroyIcon(hIcon);
                }
            }
            catch { }

            _header = new PaimonHeaderControl(paimonBitmap, ClientSize.Width, S(74), _scale)
            {
                Location = new Point(0, 0)
            };
            Controls.Add(_header);

            var divider = new Panel
            {
                BackColor = DarkColorTable.SepColor,
                Location = new Point(0, S(74)),
                Size = new Size(ClientSize.Width, 1)
            };
            Controls.Add(divider);

            var intro = new Label
            {
                Text = "Chrome requires a quick one-time load for unpacked extensions:",
                ForeColor = DarkColorTable.TextPrimary,
                Font = new Font("Segoe UI", 9.75f, FontStyle.Bold),
                Location = new Point(S(20), S(90)),
                Size = new Size(ClientSize.Width - S(40), S(24))
            };
            Controls.Add(intro);

            var steps = new Label
            {
                Text =
                    "1. Click \"Open chrome://extensions\" below (or open it in Chrome).\n" +
                    "2. Turn ON \"Developer mode\" in the top-right corner.\n" +
                    "3. Click \"Load unpacked\" and paste the folder path below.\n" +
                    "4. Open or refresh HoYoLAB's Interactive Map — status flips to Ext OK.",
                ForeColor = Color.FromArgb(196, 208, 224),
                Font = new Font("Segoe UI", 9.25f, FontStyle.Regular),
                Location = new Point(S(20), S(120)),
                Size = new Size(ClientSize.Width - S(40), S(86))
            };
            Controls.Add(steps);

            var pathLabel = new Label
            {
                Text = "Extension folder:",
                ForeColor = DarkColorTable.TextMuted,
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                Location = new Point(S(20), S(214)),
                Size = new Size(S(200), S(18))
            };
            Controls.Add(pathLabel);

            var pathBox = new TextBox
            {
                Text = _service.ExtensionDir,
                ReadOnly = true,
                BackColor = Color.FromArgb(10, 16, 28),
                ForeColor = DarkColorTable.Gold,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 9.25f, FontStyle.Regular),
                Location = new Point(S(20), S(236)),
                Size = new Size(ClientSize.Width - S(40), S(28))
            };
            Controls.Add(pathBox);

            int btnY = S(284);
            int btnH = S(38);
            int gap = S(10);
            int totalW = ClientSize.Width - S(40);
            int btnW = (totalW - gap * 2) / 3;

            _openChromeBtn = MakeButton("Open chrome://extensions", true, new Point(S(20), btnY), new Size(btnW + S(26), btnH));
            _openChromeBtn.Click += OnOpenChromeExtensions;

            int restW = (totalW - _openChromeBtn.Width - gap * 2) / 2;
            _copyPathBtn = MakeButton("Copy Path", false, new Point(_openChromeBtn.Right + gap, btnY), new Size(restW, btnH));
            _copyPathBtn.Click += OnCopyPath;

            _openFolderBtn = MakeButton("Open Folder", false, new Point(_copyPathBtn.Right + gap, btnY), new Size(totalW - _openChromeBtn.Width - restW - gap * 2, btnH));
            _openFolderBtn.Click += OnOpenFolder;

            Controls.Add(_openChromeBtn);
            Controls.Add(_copyPathBtn);
            Controls.Add(_openFolderBtn);

            var hint = new Label
            {
                Text = "Tip: Opening chrome://extensions also copies the folder path to your clipboard.",
                ForeColor = DarkColorTable.TextMuted,
                Font = new Font("Segoe UI", 8.25f, FontStyle.Regular),
                Location = new Point(S(20), S(328)),
                Size = new Size(ClientSize.Width - S(40), S(20))
            };
            Controls.Add(hint);

            _statusTimer = new System.Windows.Forms.Timer { Interval = 2000 };
            _statusTimer.Tick += delegate { RefreshStatus(); };
            Load += delegate
            {
                Win11Dwm.TryApplyRoundedCorners(this);
                RefreshStatus();
                _statusTimer.Start();
            };
            FormClosed += delegate
            {
                _statusTimer.Stop();
                _statusTimer.Dispose();
            };
        }

        [System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]
        private static extern bool DestroyIcon(IntPtr hIcon);

        private int S(float px)
        {
            return (int)Math.Round(px * _scale);
        }

        private Button MakeButton(string text, bool primary, Point location, Size size)
        {
            var btn = new Button
            {
                Text = text,
                Location = location,
                Size = size,
                FlatStyle = FlatStyle.Flat,
                Cursor = Cursors.Hand,
                Font = new Font("Segoe UI", 9.0f, primary ? FontStyle.Bold : FontStyle.Regular),
                BackColor = primary ? Color.FromArgb(14, 116, 128) : Color.FromArgb(26, 40, 64),
                ForeColor = Color.White
            };
            btn.FlatAppearance.BorderSize = 1;
            btn.FlatAppearance.BorderColor = primary ? Color.FromArgb(30, 190, 184) : DarkColorTable.BorderSolid;
            btn.FlatAppearance.MouseOverBackColor = primary ? Color.FromArgb(20, 142, 156) : Color.FromArgb(36, 56, 88);
            return btn;
        }

        private void OnCopyPath(object sender, EventArgs e)
        {
            try
            {
                Clipboard.SetText(_service.ExtensionDir);
                _copyPathBtn.Text = "Copied!";
                var reset = new System.Windows.Forms.Timer { Interval = 1800 };
                reset.Tick += delegate
                {
                    reset.Stop();
                    reset.Dispose();
                    if (!IsDisposed) _copyPathBtn.Text = "Copy Path";
                };
                reset.Start();
            }
            catch (Exception ex)
            {
                MessageBox.Show("Could not copy path: " + ex.Message, "Paimon Live Guide",
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void OnOpenFolder(object sender, EventArgs e)
        {
            try
            {
                if (!Directory.Exists(_service.ExtensionDir))
                {
                    MessageBox.Show("Extension folder not found:\n" + _service.ExtensionDir,
                        "Paimon Live Guide", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return;
                }
                Process.Start(new ProcessStartInfo
                {
                    FileName = _service.ExtensionDir,
                    UseShellExecute = true
                });
            }
            catch (Exception ex)
            {
                MessageBox.Show("Could not open folder: " + ex.Message, "Paimon Live Guide",
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void OnOpenChromeExtensions(object sender, EventArgs e)
        {
            try
            {
                if (Directory.Exists(_service.ExtensionDir))
                {
                    Clipboard.SetText(_service.ExtensionDir);
                    _copyPathBtn.Text = "Copied!";
                }
            }
            catch { }

            string chromeExe = FindChromeExecutable();
            if (!string.IsNullOrEmpty(chromeExe))
            {
                try
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = chromeExe,
                        Arguments = "chrome://extensions",
                        UseShellExecute = false
                    });
                    return;
                }
                catch { }
            }

            try
            {
                Clipboard.SetText("chrome://extensions");
            }
            catch { }
            MessageBox.Show(
                "Could not launch Chrome automatically.\n\n" +
                "\"chrome://extensions\" has been copied to your clipboard — paste it into Chrome's address bar.",
                "Paimon Live Guide",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information);
        }

        internal static string FindChromeExecutable()
        {
            string[] candidates =
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Google", "Chrome", "Application", "chrome.exe")
            };
            foreach (string c in candidates)
            {
                if (!string.IsNullOrEmpty(c) && File.Exists(c)) return c;
            }
            try
            {
                using (var key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe"))
                {
                    if (key != null)
                    {
                        string val = key.GetValue(null) as string;
                        if (!string.IsNullOrEmpty(val) && File.Exists(val)) return val;
                    }
                }
            }
            catch { }
            return null;
        }

        private void RefreshStatus()
        {
            if (IsDisposed || Interlocked.CompareExchange(ref _pollInFlight, 1, 0) != 0) return;
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    var st = _service.PollStatus();
                    if (!IsDisposed && IsHandleCreated)
                    {
                        BeginInvoke((Action)delegate
                        {
                            if (IsDisposed) return;
                            if (st.ExtensionConnected)
                            {
                                string v = string.IsNullOrEmpty(st.ExtensionVersion) ? "" : " v" + st.ExtensionVersion;
                                _header.UpdateStatus("Chrome Extension", "Connected" + v, Color.FromArgb(16, 214, 176));
                            }
                            else if (st.IsRunning)
                            {
                                _header.UpdateStatus("Chrome Extension", "Not connected yet — load unpacked below", Color.FromArgb(245, 190, 66));
                            }
                            else
                            {
                                _header.UpdateStatus("Chrome Extension", "Load unpacked into Chrome", Color.FromArgb(148, 163, 184));
                            }
                        });
                    }
                }
                finally
                {
                    Interlocked.Exchange(ref _pollInFlight, 0);
                }
            });
        }
    }
}
