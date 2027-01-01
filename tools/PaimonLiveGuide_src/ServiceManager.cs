using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Management;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace PaimonLiveGuide
{
    internal enum ServiceState
    {
        Stopped,
        Starting,
        RunningManaged,
        RunningExternal,
        PortBusy,
        Stopping
    }

    internal sealed class ServiceStatus
    {
        public ServiceState State { get; set; }
        public string Version { get; set; }
        public string MapSlug { get; set; }
        public string MapLoading { get; set; }
        public bool GameFound { get; set; }
        public int GameWidth { get; set; }
        public int GameHeight { get; set; }
        public double Fps { get; set; }
        public double UptimeSeconds { get; set; }
        public string LastError { get; set; }
        public string LogFile { get; set; }
        public bool ExtensionConnected { get; set; }
        public string ExtensionVersion { get; set; }
        public string DetectedAccountSlug { get; set; }
        public string DetectedAccountLabel { get; set; }
        public bool DetectedAccountBound { get; set; }
        public bool UidPresent { get; set; }

        public bool IsRunning
        {
            get
            {
                return State == ServiceState.RunningManaged
                    || State == ServiceState.RunningExternal;
            }
        }
    }

    internal sealed class ScreenStateInfo
    {
        public bool Reachable { get; set; }
        public string Status { get; set; }
        public string Mode { get; set; }
        public string Screen { get; set; }
        public string ScreenLabel { get; set; }

        public bool IsOpenWorld
        {
            get
            {
                return Status == "tracking_global"
                    || Status == "tracking_local"
                    || Status == "tracking_m_seed"
                    || string.Equals(Screen, "open_world", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(Screen, "open_world_layered", StringComparison.OrdinalIgnoreCase);
            }
        }

        public bool IsBlocked
        {
            get
            {
                return string.Equals(Status, "game_hidden", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(Screen, "game_hidden", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(Screen, "login_screen", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(Screen, "dialogue", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(Screen, "domain", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(Screen, "domain_hud", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(Screen, "shooting_range", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(Screen, "edge_of_survival", StringComparison.OrdinalIgnoreCase);
            }
        }

        public bool IsClosableMenu
        {
            get
            {
                if (string.Equals(Mode, "m_map", StringComparison.OrdinalIgnoreCase)) return true;
                switch ((Screen ?? "").ToLowerInvariant())
                {
                    case "character":
                    case "inventory":
                    case "paimon_menu":
                    case "settings":
                    case "wish":
                    case "battle_pass":
                    case "events":
                    case "quests":
                    case "cooking":
                    case "crafting":
                    case "forging":
                    case "adventurer_handbook":
                    case "archive":
                    case "coop":
                    case "shop":
                    case "tcg":
                    case "serenitea_pot":
                    case "party_setup":
                    case "dressing_room":
                    case "enhance":
                    case "training_guide":
                    case "miliastra":
                    case "mail":
                    case "achievements":
                    case "friends":
                    case "notices":
                    case "reputation":
                    case "feedback":
                    case "time":
                    case "camera":
                        return true;
                    default:
                        return false;
                }
            }
        }
    }

    internal sealed class ServiceOperationResult
    {
        public bool Ok { get; set; }
        public string Message { get; set; }
    }

    internal sealed class ServiceManager : IDisposable
    {
        public const string Host = "127.0.0.1";
        public const int DefaultPort = 8765;
        public const string ServiceId = "teyvat-live-map-sync";

        private readonly object _lock = new object();
        private readonly string _repoRoot;
        private readonly int _port;
        private readonly string _mapSlug;
        private readonly string _logDirOverride;
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();

        private Process _ownedProcess;
        private bool _intentionalStop;
        private DateTime _startingUntilUtc = DateTime.MinValue;
        private DateTime _stoppingUntilUtc = DateTime.MinValue;
        private StreamWriter _launcherLogWriter;
        private string _lastStderrLine;

        public event Action<int, string> UnexpectedExit;

        public ServiceManager(string repoRoot, int port = DefaultPort, string mapSlug = "teyvat", string logDirOverride = null)
        {
            _repoRoot = repoRoot;
            _port = port;
            _mapSlug = mapSlug;
            _logDirOverride = string.IsNullOrWhiteSpace(logDirOverride) ? null : logDirOverride;
        }

        public string RepoRoot { get { return _repoRoot; } }
        public int Port { get { return _port; } }
        public string MapSlug { get { return _mapSlug; } }
        public string BaseUrl { get { return string.Format(CultureInfo.InvariantCulture, "http://{0}:{1}", Host, _port); } }
        public string WebAppUrl { get { return BaseUrl + "/index.html"; } }
        public string InGameArchiveUrl { get { return BaseUrl + "/ingame.html"; } }
        public string HoYoLabMapUrl { get { return "https://act.hoyolab.com/ys/app/interactive-map?lang=en-us#/map/2"; } }
        public string LogsDir { get { return _logDirOverride ?? Path.Combine(_repoRoot, "logs", "live_map_sync"); } }
        public string GuidesDir { get { return Path.Combine(_repoRoot, "guides"); } }
        public string DocsDir { get { return Path.Combine(_repoRoot, "docs"); } }
        public string ExtensionDir { get { return Path.Combine(_repoRoot, "tools", "hoyolab_live_bridge"); } }
        public string PythonExe { get { return Path.Combine(_repoRoot, ".venv", "Scripts", "python.exe"); } }
        public string ServerScript { get { return Path.Combine(_repoRoot, "scripts", "live_map_server.py"); } }

        public ServiceOperationResult BindCurrentAccount(string accountSlug)
        {
            try
            {
                string payload = _json.Serialize(new Dictionary<string, object> { { "account", accountSlug } });
                byte[] bytes = Encoding.UTF8.GetBytes(payload);
                var req = (HttpWebRequest)WebRequest.Create(BaseUrl + "/api/bind-account");
                req.Method = "POST";
                req.ContentType = "application/json";
                req.ContentLength = bytes.Length;
                req.Timeout = 2500;
                req.ReadWriteTimeout = 2500;
                req.Proxy = null;
                using (var reqStream = req.GetRequestStream())
                {
                    reqStream.Write(bytes, 0, bytes.Length);
                }
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var stream = resp.GetResponseStream())
                using (var reader = new StreamReader(stream, Encoding.UTF8))
                {
                    var map = _json.Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
                    if (map != null && GetBool(map, "ok"))
                    {
                        string lbl = GetStr(map, "label") ?? accountSlug;
                        return new ServiceOperationResult
                        {
                            Ok = true,
                            Message = string.Format(CultureInfo.InvariantCulture, "Bound current game login to {0} ({1}).", lbl, accountSlug)
                        };
                    }
                    return new ServiceOperationResult { Ok = false, Message = GetStr(map, "error") ?? "Failed to bind login." };
                }
            }
            catch (Exception ex)
            {
                return new ServiceOperationResult { Ok = false, Message = "Bind failed: " + ex.Message };
            }
        }

        public ScreenStateInfo PollLiveScreen()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(BaseUrl + "/api/live-pos");
                req.Method = "GET";
                req.Timeout = 1200;
                req.ReadWriteTimeout = 1200;
                req.Proxy = null;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var stream = resp.GetResponseStream())
                using (var reader = new StreamReader(stream, Encoding.UTF8))
                {
                    var map = _json.Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
                    if (map != null)
                    {
                        return new ScreenStateInfo
                        {
                            Reachable = true,
                            Status = GetStr(map, "status") ?? "",
                            Mode = GetStr(map, "mode") ?? "",
                            Screen = GetStr(map, "screen") ?? "",
                            ScreenLabel = GetStr(map, "screen_label") ?? ""
                        };
                    }
                }
            }
            catch { }
            return new ScreenStateInfo { Reachable = false };
        }

        public bool HasOwnedProcess
        {
            get
            {
                lock (_lock)
                {
                    if (_ownedProcess == null) return false;
                    try { return !_ownedProcess.HasExited; }
                    catch { return false; }
                }
            }
        }

        public ServiceStatus PollStatus()
        {
            var status = new ServiceStatus { State = ServiceState.Stopped };
            bool ownedAlive = HasOwnedProcess;

            try
            {
                var req = (HttpWebRequest)WebRequest.Create(BaseUrl + "/api/live-health");
                req.Method = "GET";
                req.Timeout = 1500;
                req.ReadWriteTimeout = 1500;
                req.Proxy = null;

                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var stream = resp.GetResponseStream())
                using (var reader = new StreamReader(stream, Encoding.UTF8))
                {
                    string body = reader.ReadToEnd();
                    var map = _json.Deserialize<Dictionary<string, object>>(body);
                    if (map != null && string.Equals(GetStr(map, "service"), ServiceId, StringComparison.Ordinal))
                    {
                        status.State = ownedAlive ? ServiceState.RunningManaged : ServiceState.RunningExternal;
                        status.Version = GetStr(map, "version");
                        status.MapSlug = GetStr(map, "map_slug");
                        status.MapLoading = GetStr(map, "map_loading");
                        status.Fps = GetDouble(map, "fps");
                        status.UptimeSeconds = GetDouble(map, "uptime_s");
                        status.LastError = GetStr(map, "last_error");
                        status.LogFile = GetStr(map, "log_file");

                        var gameObj = map.ContainsKey("game") ? map["game"] as Dictionary<string, object> : null;
                        if (gameObj != null)
                        {
                            status.GameFound = GetBool(gameObj, "found");
                            status.GameWidth = (int)GetDouble(gameObj, "width");
                            status.GameHeight = (int)GetDouble(gameObj, "height");
                        }

                        var extObj = map.ContainsKey("extension") ? map["extension"] as Dictionary<string, object> : null;
                        if (extObj != null)
                        {
                            status.ExtensionConnected = GetBool(extObj, "connected");
                            status.ExtensionVersion = GetStr(extObj, "version");
                        }

                        var detObj = map.ContainsKey("detected_account") ? map["detected_account"] as Dictionary<string, object> : null;
                        if (detObj != null)
                        {
                            status.DetectedAccountSlug = GetStr(detObj, "slug");
                            status.DetectedAccountLabel = GetStr(detObj, "label");
                            status.DetectedAccountBound = GetBool(detObj, "bound");
                            status.UidPresent = GetBool(detObj, "uid_present");
                        }

                        lock (_lock)
                        {
                            _startingUntilUtc = DateTime.MinValue;
                            if (DateTime.UtcNow > _stoppingUntilUtc)
                            {
                                _stoppingUntilUtc = DateTime.MinValue;
                            }
                        }
                        return status;
                    }
                }
            }
            catch (WebException)
            {
                // Fall through to port/process inspection.
            }
            catch (Exception ex)
            {
                AppLog.Warn("PollStatus parse/network issue: " + ex.Message);
            }

            lock (_lock)
            {
                if (DateTime.UtcNow < _stoppingUntilUtc)
                {
                    status.State = ServiceState.Stopping;
                    return status;
                }
                if (ownedAlive || DateTime.UtcNow < _startingUntilUtc)
                {
                    status.State = ServiceState.Starting;
                    return status;
                }
            }

            if (IsPortListening(Host, _port))
            {
                int[] pids = FindListeningPids(_port);
                bool looksLikeLiveMap = false;
                foreach (int pid in pids)
                {
                    string cmd = GetProcessCommandLine(pid);
                    if (!string.IsNullOrEmpty(cmd) &&
                        cmd.IndexOf("live_map_server.py", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        looksLikeLiveMap = true;
                        break;
                    }
                }
                status.State = looksLikeLiveMap ? ServiceState.Starting : ServiceState.PortBusy;
                return status;
            }

            status.State = ServiceState.Stopped;
            return status;
        }

        public ServiceOperationResult StartService()
        {
            var current = PollStatus();
            if (current.IsRunning)
            {
                return new ServiceOperationResult { Ok = true, Message = "Live Map Sync is already running." };
            }
            if (current.State == ServiceState.Starting)
            {
                return new ServiceOperationResult { Ok = true, Message = "Live Map Sync is already starting..." };
            }
            if (current.State == ServiceState.PortBusy)
            {
                return new ServiceOperationResult
                {
                    Ok = false,
                    Message = string.Format(CultureInfo.InvariantCulture, "Port {0} is already used by another program.", _port)
                };
            }

            if (!File.Exists(PythonExe))
            {
                return new ServiceOperationResult { Ok = false, Message = "Python venv not found:\n" + PythonExe };
            }
            if (!File.Exists(ServerScript))
            {
                return new ServiceOperationResult { Ok = false, Message = "Server script not found:\n" + ServerScript };
            }

            try
            {
                Directory.CreateDirectory(LogsDir);
                CloseLauncherLog();
                string logPath = Path.Combine(LogsDir, "paimon_guide_launcher.log");
                lock (_lock)
                {
                    _lastStderrLine = null;
                    _intentionalStop = false;
                    _launcherLogWriter = new StreamWriter(logPath, true, new UTF8Encoding(false))
                    {
                        AutoFlush = true
                    };
                    _launcherLogWriter.WriteLine(
                        string.Format(CultureInfo.InvariantCulture,
                            "[{0:yyyy-MM-dd HH:mm:ss}] Starting live_map_server.py --port {1} --map {2}",
                            DateTime.Now, _port, _mapSlug));
                }

                string args = string.Format(CultureInfo.InvariantCulture, "\"{0}\" --port {1} --map {2}",
                    ServerScript, _port, _mapSlug);
                if (_logDirOverride != null)
                {
                    args += string.Format(CultureInfo.InvariantCulture, " --log-dir \"{0}\"", _logDirOverride);
                }

                var psi = new ProcessStartInfo
                {
                    FileName = PythonExe,
                    Arguments = args,
                    WorkingDirectory = _repoRoot,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    StandardOutputEncoding = Encoding.UTF8,
                    StandardErrorEncoding = Encoding.UTF8
                };

                var proc = new Process
                {
                    StartInfo = psi,
                    EnableRaisingEvents = true
                };
                proc.OutputDataReceived += OnProcessStdout;
                proc.ErrorDataReceived += OnProcessStderr;
                proc.Exited += OnProcessExited;

                if (!proc.Start())
                {
                    CloseLauncherLog();
                    return new ServiceOperationResult { Ok = false, Message = "Failed to start Live Map Sync process." };
                }

                proc.BeginOutputReadLine();
                proc.BeginErrorReadLine();

                lock (_lock)
                {
                    _ownedProcess = proc;
                    _startingUntilUtc = DateTime.UtcNow.AddSeconds(30);
                    _stoppingUntilUtc = DateTime.MinValue;
                }

                AppLog.Info(string.Format(CultureInfo.InvariantCulture, "Started managed live_map_server.py PID={0} port={1}", proc.Id, _port));
                return new ServiceOperationResult { Ok = true, Message = "Starting Live Map Sync..." };
            }
            catch (Exception ex)
            {
                AppLog.Error("StartService failed", ex);
                CloseLauncherLog();
                return new ServiceOperationResult { Ok = false, Message = "Failed to start service: " + ex.Message };
            }
        }

        public ServiceOperationResult StopService()
        {
            Process owned;
            lock (_lock)
            {
                _intentionalStop = true;
                _startingUntilUtc = DateTime.MinValue;
                _stoppingUntilUtc = DateTime.UtcNow.AddSeconds(10);
                owned = _ownedProcess;
                _ownedProcess = null;
            }

            bool anyKilled = false;
            var errors = new List<string>();

            // 1. Stop owned process tree first.
            if (owned != null)
            {
                try
                {
                    bool exited = false;
                    try { exited = owned.HasExited; } catch { exited = true; }
                    if (!exited)
                    {
                        string killErr;
                        if (KillProcessTree(owned.Id, out killErr))
                        {
                            anyKilled = true;
                            AppLog.Info("Stopped managed process tree PID=" + owned.Id);
                        }
                        else if (!string.IsNullOrEmpty(killErr))
                        {
                            errors.Add(killErr);
                            AppLog.Warn("KillProcessTree (managed PID=" + owned.Id + "): " + killErr);
                        }
                    }
                }
                catch (Exception ex)
                {
                    errors.Add(ex.Message);
                    AppLog.Warn("Error stopping managed process: " + ex.Message);
                }
                finally
                {
                    try { owned.Dispose(); } catch { }
                    CloseLauncherLog();
                }
            }

            // 2. Also stop any verified external live_map_server.py listening on the configured port.
            int[] pids = FindListeningPids(_port);
            var targetRoots = new HashSet<int>();
            foreach (int pid in pids)
            {
                string cmd = GetProcessCommandLine(pid);
                if (!string.IsNullOrEmpty(cmd) &&
                    cmd.IndexOf("live_map_server.py", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    int rootPid = pid;
                    int parentPid = GetParentProcessId(pid);
                    if (parentPid > 0)
                    {
                        string parentCmd = GetProcessCommandLine(parentPid);
                        if (!string.IsNullOrEmpty(parentCmd) &&
                            parentCmd.IndexOf("live_map_server.py", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            rootPid = parentPid;
                        }
                    }
                    targetRoots.Add(rootPid);
                }
            }

            foreach (int rootPid in targetRoots)
            {
                string killErr;
                if (KillProcessTree(rootPid, out killErr))
                {
                    anyKilled = true;
                    AppLog.Info("Stopped external live_map_server.py tree PID=" + rootPid);
                }
                else if (!string.IsNullOrEmpty(killErr))
                {
                    errors.Add(killErr);
                    AppLog.Warn("KillProcessTree (external PID=" + rootPid + "): " + killErr);
                }
            }

            // 3. Wait briefly for the socket to release.
            var deadline = DateTime.UtcNow.AddSeconds(4);
            while (DateTime.UtcNow < deadline && IsPortListening(Host, _port))
            {
                Thread.Sleep(150);
            }

            lock (_lock)
            {
                _stoppingUntilUtc = DateTime.MinValue;
            }

            if (IsPortListening(Host, _port))
            {
                if (!anyKilled && targetRoots.Count == 0 && errors.Count == 0)
                {
                    return new ServiceOperationResult
                    {
                        Ok = false,
                        Message = string.Format(CultureInfo.InvariantCulture,
                            "Port {0} is used by another program (not Live Map Sync).", _port)
                    };
                }
                string hint = errors.Count > 0 ? "\n" + string.Join("\n", errors) : string.Empty;
                return new ServiceOperationResult
                {
                    Ok = false,
                    Message = string.Format(CultureInfo.InvariantCulture,
                        "Could not stop Live Map Sync on port {0}. If it is running as Administrator, " +
                        "close its console window or restart Paimon Live Guide as Administrator.{1}",
                        _port, hint)
                };
            }

            if (!anyKilled && errors.Count > 0)
            {
                return new ServiceOperationResult { Ok = false, Message = string.Join("\n", errors) };
            }

            return new ServiceOperationResult { Ok = true, Message = "Live Map Sync stopped." };
        }

        public bool WaitUntilReady(int timeoutMs)
        {
            var deadline = DateTime.UtcNow.AddMilliseconds(timeoutMs);
            while (DateTime.UtcNow < deadline)
            {
                var st = PollStatus();
                if (st.IsRunning) return true;
                if (st.State == ServiceState.PortBusy || st.State == ServiceState.Stopped) return false;
                Thread.Sleep(250);
            }
            return false;
        }

        public void Dispose()
        {
            CloseLauncherLog();
            Process owned;
            lock (_lock)
            {
                owned = _ownedProcess;
                _ownedProcess = null;
            }
            if (owned != null)
            {
                try { owned.Dispose(); } catch { }
            }
        }

        private void OnProcessStdout(object sender, DataReceivedEventArgs e)
        {
            if (string.IsNullOrEmpty(e.Data)) return;
            lock (_lock)
            {
                if (_launcherLogWriter != null)
                {
                    try { _launcherLogWriter.WriteLine(e.Data); } catch { }
                }
            }
        }

        private void OnProcessStderr(object sender, DataReceivedEventArgs e)
        {
            if (string.IsNullOrEmpty(e.Data)) return;
            lock (_lock)
            {
                _lastStderrLine = e.Data.Trim();
                if (_launcherLogWriter != null)
                {
                    try { _launcherLogWriter.WriteLine("[stderr] " + e.Data); } catch { }
                }
            }
        }

        private void OnProcessExited(object sender, EventArgs e)
        {
            var proc = sender as Process;
            int code = -1;
            try
            {
                if (proc != null) code = proc.ExitCode;
            }
            catch
            {
                // Process object may already be disposed during shutdown.
            }

            bool notifyUnexpected = false;
            string detail = null;
            lock (_lock)
            {
                if (_launcherLogWriter != null)
                {
                    try
                    {
                        _launcherLogWriter.WriteLine(
                            string.Format(CultureInfo.InvariantCulture,
                                "[{0:yyyy-MM-dd HH:mm:ss}] Process exited with code {1}",
                                DateTime.Now, code));
                    }
                    catch { }
                }
                if (ReferenceEquals(_ownedProcess, proc))
                {
                    _ownedProcess = null;
                    _startingUntilUtc = DateTime.MinValue;
                    if (!_intentionalStop && code != 0)
                    {
                        notifyUnexpected = true;
                        detail = _lastStderrLine;
                    }
                }
            }

            if (notifyUnexpected)
            {
                AppLog.Warn(string.Format(CultureInfo.InvariantCulture,
                    "Managed live_map_server.py exited unexpectedly (code={0}): {1}", code, detail ?? "(no stderr)"));
                var handler = UnexpectedExit;
                if (handler != null)
                {
                    handler(code, detail);
                }
            }
        }

        private void CloseLauncherLog()
        {
            lock (_lock)
            {
                if (_launcherLogWriter != null)
                {
                    try { _launcherLogWriter.Dispose(); } catch { }
                    _launcherLogWriter = null;
                }
            }
        }

        internal static bool IsPortListening(string host, int port)
        {
            try
            {
                using (var client = new TcpClient())
                {
                    var ar = client.BeginConnect(host, port, null, null);
                    bool connected = ar.AsyncWaitHandle.WaitOne(250);
                    if (connected && client.Connected)
                    {
                        client.EndConnect(ar);
                        return true;
                    }
                }
            }
            catch { }
            return false;
        }

        internal static int[] FindListeningPids(int port)
        {
            var result = new HashSet<int>();
            string portSuffix = ":" + port.ToString(CultureInfo.InvariantCulture);
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "netstat.exe",
                    Arguments = "-ano -p TCP",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true
                };
                using (var p = Process.Start(psi))
                {
                    if (p == null) return new int[0];
                    string output = p.StandardOutput.ReadToEnd();
                    p.WaitForExit(3000);
                    foreach (string rawLine in output.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries))
                    {
                        string[] parts = Regex.Split(rawLine.Trim(), @"\s+");
                        if (parts.Length < 5) continue;
                        if (!string.Equals(parts[0], "TCP", StringComparison.OrdinalIgnoreCase)) continue;
                        if (!string.Equals(parts[3], "LISTENING", StringComparison.OrdinalIgnoreCase)) continue;
                        if (!parts[1].EndsWith(portSuffix, StringComparison.Ordinal)) continue;
                        int pid;
                        if (int.TryParse(parts[4], NumberStyles.Integer, CultureInfo.InvariantCulture, out pid) && pid > 0)
                        {
                            result.Add(pid);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                AppLog.Warn("FindListeningPids failed: " + ex.Message);
            }
            var arr = new int[result.Count];
            result.CopyTo(arr);
            return arr;
        }

        internal static string GetProcessCommandLine(int pid)
        {
            try
            {
                string query = string.Format(CultureInfo.InvariantCulture,
                    "SELECT CommandLine FROM Win32_Process WHERE ProcessId = {0}", pid);
                using (var searcher = new ManagementObjectSearcher(query))
                using (var results = searcher.Get())
                {
                    foreach (ManagementObject obj in results)
                    {
                        object val = obj["CommandLine"];
                        return val == null ? string.Empty : val.ToString();
                    }
                }
            }
            catch (Exception ex)
            {
                AppLog.Warn(string.Format(CultureInfo.InvariantCulture, "GetProcessCommandLine({0}) failed: {1}", pid, ex.Message));
            }
            return string.Empty;
        }

        internal static int GetParentProcessId(int pid)
        {
            try
            {
                string query = string.Format(CultureInfo.InvariantCulture,
                    "SELECT ParentProcessId FROM Win32_Process WHERE ProcessId = {0}", pid);
                using (var searcher = new ManagementObjectSearcher(query))
                using (var results = searcher.Get())
                {
                    foreach (ManagementObject obj in results)
                    {
                        object val = obj["ParentProcessId"];
                        if (val != null)
                        {
                            return Convert.ToInt32(val, CultureInfo.InvariantCulture);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                AppLog.Warn(string.Format(CultureInfo.InvariantCulture, "GetParentProcessId({0}) failed: {1}", pid, ex.Message));
            }
            return 0;
        }

        private static bool KillProcessTree(int pid, out string error)
        {
            error = null;
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "taskkill.exe",
                    Arguments = string.Format(CultureInfo.InvariantCulture, "/PID {0} /T /F", pid),
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                using (var p = Process.Start(psi))
                {
                    if (p == null)
                    {
                        error = "Could not launch taskkill.exe";
                        return false;
                    }
                    string stderr = p.StandardError.ReadToEnd();
                    p.WaitForExit(5000);
                    if (p.ExitCode == 0) return true;
                    error = string.IsNullOrWhiteSpace(stderr)
                        ? string.Format(CultureInfo.InvariantCulture, "taskkill exited with code {0}", p.ExitCode)
                        : stderr.Trim();
                    return false;
                }
            }
            catch (Exception ex)
            {
                error = ex.Message;
                return false;
            }
        }

        private static string GetStr(Dictionary<string, object> dict, string key)
        {
            object val;
            if (!dict.TryGetValue(key, out val) || val == null) return null;
            return val.ToString();
        }

        internal static double GetDouble(Dictionary<string, object> dict, string key)
        {
            object val;
            if (!dict.TryGetValue(key, out val) || val == null) return 0.0;
            double d;
            return double.TryParse(val.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out d) ? d : 0.0;
        }

        private static bool GetBool(Dictionary<string, object> dict, string key)
        {
            object val;
            if (!dict.TryGetValue(key, out val) || val == null) return false;
            bool b;
            return bool.TryParse(val.ToString(), out b) && b;
        }
    }
}
