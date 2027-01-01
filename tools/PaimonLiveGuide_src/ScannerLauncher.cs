using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

namespace PaimonLiveGuide
{
    internal enum ScanAction
    {
        UpdateTeam,
        UpdateArtifacts,
        UpdateWeapons,
        UpdateMaterials,
        UpdateDevItems,
        UpdateRecipes
    }

    internal sealed class AccountEntry
    {
        public string Slug { get; set; }
        public string Label { get; set; }
        public string Server { get; set; }
        public bool IsDefault { get; set; }

        public string DisplayText
        {
            get
            {
                if (!string.IsNullOrWhiteSpace(Label) &&
                    !string.Equals(Label, Slug, StringComparison.OrdinalIgnoreCase))
                {
                    return string.Format(CultureInfo.InvariantCulture, "{0} ({1})", Label, Slug);
                }
                return Slug;
            }
        }
    }

    internal sealed class ScanCompletedInfo
    {
        public ScanAction Action { get; set; }
        public string AccountSlug { get; set; }
        public int ExitCode { get; set; }
        public bool HasWarnings { get; set; }
        public string Title { get; set; }
        public string Summary { get; set; }
        public string LogPath { get; set; }
    }

    internal sealed class ScannerLauncher
    {
        private readonly string _repoRoot;
        private readonly object _sync = new object();
        private Process _activeScan;

        public event Action<ScanCompletedInfo> ScanCompleted;

        public ScannerLauncher(string repoRoot)
        {
            _repoRoot = repoRoot;
        }

        public string PythonExe { get { return Path.Combine(_repoRoot, ".venv", "Scripts", "python.exe"); } }
        public string ScannerScript { get { return Path.Combine(_repoRoot, "scripts", "genshin_scanner.py"); } }
        public string AccountsJsonPath { get { return Path.Combine(_repoRoot, "data", "accounts", "accounts.json"); } }
        public string LastScanLogPath { get { return Path.Combine(_repoRoot, "logs", "live_map_sync", "last_scan.log"); } }

        public bool IsScanRunning
        {
            get
            {
                lock (_sync)
                {
                    if (_activeScan == null) return false;
                    try
                    {
                        if (_activeScan.HasExited)
                        {
                            _activeScan.Dispose();
                            _activeScan = null;
                            return false;
                        }
                        return true;
                    }
                    catch
                    {
                        _activeScan = null;
                        return false;
                    }
                }
            }
        }

        public List<AccountEntry> LoadAccounts(out string defaultSlug)
        {
            var result = new List<AccountEntry>();
            defaultSlug = "main";
            try
            {
                if (!File.Exists(AccountsJsonPath))
                {
                    result.Add(new AccountEntry { Slug = "main", Label = "Main", IsDefault = true });
                    return result;
                }
                string raw = File.ReadAllText(AccountsJsonPath, Encoding.UTF8);
                var ser = new JavaScriptSerializer();
                var root = ser.Deserialize<Dictionary<string, object>>(raw);
                if (root == null) return result;

                if (root.ContainsKey("default_account") && root["default_account"] != null)
                {
                    defaultSlug = root["default_account"].ToString();
                }

                var listObj = root.ContainsKey("accounts") ? root["accounts"] as System.Collections.ArrayList : null;
                if (listObj != null)
                {
                    foreach (object item in listObj)
                    {
                        var dict = item as Dictionary<string, object>;
                        if (dict == null) continue;
                        string slug = dict.ContainsKey("slug") && dict["slug"] != null ? dict["slug"].ToString() : null;
                        if (string.IsNullOrWhiteSpace(slug)) continue;
                        string label = dict.ContainsKey("label") && dict["label"] != null ? dict["label"].ToString() : slug;
                        string server = dict.ContainsKey("server") && dict["server"] != null ? dict["server"].ToString() : "";
                        bool isDef = dict.ContainsKey("default") && dict["default"] is bool && (bool)dict["default"];
                        result.Add(new AccountEntry
                        {
                            Slug = slug,
                            Label = label,
                            Server = server,
                            IsDefault = isDef
                        });
                    }
                }
            }
            catch (Exception ex)
            {
                AppLog.Warn("Failed to read accounts.json: " + ex.Message);
            }

            if (result.Count == 0)
            {
                result.Add(new AccountEntry { Slug = "main", Label = "Main", IsDefault = true });
            }
            return result;
        }

        public static string GetActionLabel(ScanAction action)
        {
            switch (action)
            {
                case ScanAction.UpdateTeam: return "Update Team";
                case ScanAction.UpdateArtifacts: return "Update Artifacts";
                case ScanAction.UpdateWeapons: return "Update Weapons";
                case ScanAction.UpdateMaterials: return "Update Materials";
                case ScanAction.UpdateDevItems: return "Update Dev Items";
                case ScanAction.UpdateRecipes: return "Update Recipes";
                default: return action.ToString();
            }
        }

        public static string GetActionHint(ScanAction action)
        {
            switch (action)
            {
                case ScanAction.UpdateTeam:
                    return "Scans active 4-character party (~25s) and updates the web database & icons.";
                case ScanAction.UpdateArtifacts:
                    return "Scans 5★ artifacts only (preserves characters, weapons, materials & dev items).";
                case ScanAction.UpdateWeapons:
                    return "Scans weapons only (preserves characters, artifacts, materials & dev items).";
                case ScanAction.UpdateMaterials:
                    return "Scans bag materials only (preserves characters, gear & dev items).";
                case ScanAction.UpdateDevItems:
                    return "Scans character development items only (preserves characters, gear & materials).";
                case ScanAction.UpdateRecipes:
                    return "Scans unlocked cooking recipes (open the Cook menu or stand in front of a stove with F Cook visible).";
                default:
                    return string.Empty;
            }
        }

        public static string[] BuildScanArguments(ScanAction action, string accountSlug)
        {
            var args = new List<string> { "scan", "--account", accountSlug };
            switch (action)
            {
                case ScanAction.UpdateTeam:
                    args.Add("--party");
                    break;
                case ScanAction.UpdateArtifacts:
                    args.AddRange(new[] { "--artifacts", "--no-weapons", "--no-characters", "--no-materials", "--no-dev-items", "--merge" });
                    break;
                case ScanAction.UpdateWeapons:
                    args.AddRange(new[] { "--weapons", "--no-artifacts", "--no-characters", "--no-materials", "--no-dev-items", "--merge" });
                    break;
                case ScanAction.UpdateMaterials:
                    args.AddRange(new[] { "--materials", "--no-weapons", "--no-artifacts", "--no-characters", "--no-dev-items", "--merge" });
                    break;
                case ScanAction.UpdateDevItems:
                    args.AddRange(new[] { "--dev-items", "--no-weapons", "--no-artifacts", "--no-characters", "--no-materials", "--merge" });
                    break;
                case ScanAction.UpdateRecipes:
                    args.AddRange(new[] { "--recipes", "--no-weapons", "--no-artifacts", "--no-characters", "--no-materials", "--no-dev-items" });
                    break;
            }
            args.AddRange(new[] { "--sync-db", "--sync-icons" });
            return args.ToArray();
        }

        public ServiceOperationResult LaunchScan(ScanAction action, string accountSlug)
        {
            if (IsScanRunning)
            {
                return new ServiceOperationResult
                {
                    Ok = false,
                    Message = "A scan is already running. Wait for the completion notification before starting another."
                };
            }
            if (!File.Exists(PythonExe))
            {
                return new ServiceOperationResult { Ok = false, Message = "Python venv not found:\n" + PythonExe };
            }
            if (!File.Exists(ScannerScript))
            {
                return new ServiceOperationResult { Ok = false, Message = "Scanner script not found:\n" + ScannerScript };
            }

            string label = GetActionLabel(action);
            string[] scanArgs = BuildScanArguments(action, accountSlug);
            var argBuf = new StringBuilder();
            argBuf.Append('"').Append(ScannerScript).Append('"');
            foreach (string a in scanArgs)
            {
                argBuf.Append(' ');
                if (a.IndexOf(' ') >= 0) argBuf.Append('"').Append(a.Replace("\"", "\\\"")).Append('"');
                else argBuf.Append(a);
            }

            var stdoutBuf = new StringBuilder();
            var stderrBuf = new StringBuilder();
            var bufLock = new object();

            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = PythonExe,
                    Arguments = argBuf.ToString(),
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

                proc.OutputDataReceived += delegate(object s, DataReceivedEventArgs e)
                {
                    if (e.Data == null) return;
                    lock (bufLock) { stdoutBuf.AppendLine(e.Data); }
                };
                proc.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e)
                {
                    if (e.Data == null) return;
                    lock (bufLock) { stderrBuf.AppendLine(e.Data); }
                };
                proc.Exited += delegate
                {
                    int code = -1;
                    try { code = proc.ExitCode; } catch { }
                    try { proc.WaitForExit(1500); } catch { }

                    string outText;
                    string errText;
                    lock (bufLock)
                    {
                        outText = stdoutBuf.ToString();
                        errText = stderrBuf.ToString();
                    }

                    lock (_sync)
                    {
                        if (ReferenceEquals(_activeScan, proc)) _activeScan = null;
                    }
                    try { proc.Dispose(); } catch { }

                    WriteLastScanLog(label, accountSlug, code, outText, errText);
                    var info = BuildCompletionInfo(action, accountSlug, code, outText, errText);
                    AppLog.Info(string.Format(CultureInfo.InvariantCulture,
                        "Scan finished: {0} ({1}) code={2} warnings={3} | {4}",
                        label, accountSlug, code, info.HasWarnings, info.Summary));

                    var handler = ScanCompleted;
                    if (handler != null) handler(info);
                };

                if (!proc.Start())
                {
                    return new ServiceOperationResult { Ok = false, Message = "Failed to start background scan." };
                }
                proc.BeginOutputReadLine();
                proc.BeginErrorReadLine();

                lock (_sync)
                {
                    _activeScan = proc;
                }
                AppLog.Info(string.Format(CultureInfo.InvariantCulture,
                    "Started silent scan '{0}' for account '{1}' (PID={2})", label, accountSlug, proc.Id));
                return new ServiceOperationResult
                {
                    Ok = true,
                    Message = string.Format(CultureInfo.InvariantCulture,
                        "Running {0} ({1}) in background — approve the UAC prompt.", label, accountSlug)
                };
            }
            catch (Exception ex)
            {
                AppLog.Error("LaunchScan failed", ex);
                return new ServiceOperationResult { Ok = false, Message = "Failed to launch scan: " + ex.Message };
            }
        }

        private void WriteLastScanLog(string label, string accountSlug, int code, string stdout, string stderr)
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(LastScanLogPath));
                var sb = new StringBuilder();
                sb.AppendFormat(CultureInfo.InvariantCulture,
                    "=== Paimon Live Guide Scan Log ==={0}Time: {1:yyyy-MM-dd HH:mm:ss}{0}Action: {2}{0}Account: {3}{0}ExitCode: {4}{0}{0}",
                    Environment.NewLine, DateTime.Now, label, accountSlug, code);
                if (!string.IsNullOrWhiteSpace(stdout))
                {
                    sb.AppendLine("--- STDOUT ---").AppendLine(stdout.TrimEnd());
                }
                if (!string.IsNullOrWhiteSpace(stderr))
                {
                    sb.AppendLine().AppendLine("--- STDERR ---").AppendLine(stderr.TrimEnd());
                }
                File.WriteAllText(LastScanLogPath, sb.ToString(), new UTF8Encoding(false));
            }
            catch (Exception ex)
            {
                AppLog.Warn("Failed writing last_scan.log: " + ex.Message);
            }
        }

        internal ScanCompletedInfo BuildCompletionInfo(ScanAction action, string accountSlug, int code, string stdout, string stderr)
        {
            string label = GetActionLabel(action);
            var info = new ScanCompletedInfo
            {
                Action = action,
                AccountSlug = accountSlug,
                ExitCode = code,
                Title = label + " (" + accountSlug + ")",
                LogPath = LastScanLogPath
            };

            if (code != 0)
            {
                info.HasWarnings = true;
                string err = (stderr ?? string.Empty).Trim();
                if (string.IsNullOrEmpty(err)) err = (stdout ?? string.Empty).Trim();
                if (err.Length > 140) err = err.Substring(0, 137) + "…";
                info.Summary = string.Format(CultureInfo.InvariantCulture,
                    "Failed (exit code {0}). {1}", code, string.IsNullOrEmpty(err) ? "See last_scan.log." : err);
                return info;
            }

            try
            {
                int jsonStart = stdout != null ? stdout.IndexOf('{') : -1;
                if (jsonStart >= 0)
                {
                    var ser = new JavaScriptSerializer { MaxJsonLength = 4 * 1024 * 1024 };
                    var root = ser.Deserialize<Dictionary<string, object>>(stdout.Substring(jsonStart));
                    if (root != null)
                    {
                        var failed = root.ContainsKey("failedItems") ? root["failedItems"] as System.Collections.ArrayList : null;
                        int failCount = failed != null ? failed.Count : 0;
                        var errs = root.ContainsKey("errors") ? root["errors"] as System.Collections.ArrayList : null;
                        int errCount = errs != null ? errs.Count : 0;

                        string countSummary = "";
                        var counts = root.ContainsKey("counts") ? root["counts"] as Dictionary<string, object> : null;
                        if (counts != null)
                        {
                            switch (action)
                            {
                                case ScanAction.UpdateTeam:
                                    countSummary = counts.ContainsKey("characters") ? counts["characters"] + " chars" : "";
                                    break;
                                case ScanAction.UpdateArtifacts:
                                    countSummary = counts.ContainsKey("artifacts") ? counts["artifacts"] + " artifacts" : "";
                                    break;
                                case ScanAction.UpdateWeapons:
                                    countSummary = counts.ContainsKey("weapons") ? counts["weapons"] + " weapons" : "";
                                    break;
                                case ScanAction.UpdateMaterials:
                                    countSummary = counts.ContainsKey("materials") ? counts["materials"] + " materials" : "";
                                    break;
                                case ScanAction.UpdateDevItems:
                                    countSummary = counts.ContainsKey("materials") ? counts["materials"] + " materials/dev items" : "";
                                    break;
                                case ScanAction.UpdateRecipes:
                                    if (counts.ContainsKey("unlocked_recipes") && counts.ContainsKey("recipes"))
                                    {
                                        countSummary = counts["unlocked_recipes"] + "/" + counts["recipes"] + " recipes";
                                    }
                                    else if (counts.ContainsKey("recipes"))
                                    {
                                        countSummary = counts["recipes"] + " recipes";
                                    }
                                    break;
                            }
                        }

                        if (failCount > 0 || errCount > 0)
                        {
                            info.HasWarnings = true;
                            if (failCount > 0)
                            {
                                string firstReason = "";
                                var f0 = failed[0] as Dictionary<string, object>;
                                if (f0 != null)
                                {
                                    string fid = f0.ContainsKey("id") ? Convert.ToString(f0["id"]) : "";
                                    string freason = f0.ContainsKey("reason") ? Convert.ToString(f0["reason"]) : "";
                                    firstReason = string.Format(CultureInfo.InvariantCulture, " (#{0}: {1})", fid, freason);
                                }
                                info.Summary = string.Format(CultureInfo.InvariantCulture,
                                    "Completed{0} with {1} failed item(s){2}. Check last_scan.log.",
                                    string.IsNullOrEmpty(countSummary) ? "" : " (" + countSummary + ")",
                                    failCount,
                                    firstReason);
                            }
                            else
                            {
                                string firstErr = Convert.ToString(errs[0] ?? "").Split('\n')[0].Trim();
                                if (firstErr.Length > 100) firstErr = firstErr.Substring(0, 97) + "…";
                                info.Summary = string.Format(CultureInfo.InvariantCulture,
                                    "Error: {0} (check last_scan.log).", firstErr);
                            }
                            return info;
                        }

                        info.Summary = string.IsNullOrEmpty(countSummary)
                            ? "Completed successfully. Web database & icons synced."
                            : string.Format(CultureInfo.InvariantCulture, "Completed — {0} synced.", countSummary);
                        return info;
                    }
                }
            }
            catch (Exception ex)
            {
                AppLog.Warn("Could not parse scan JSON summary: " + ex.Message);
            }

            info.Summary = "Completed successfully. Web database & icons synced.";
            return info;
        }
    }
}
