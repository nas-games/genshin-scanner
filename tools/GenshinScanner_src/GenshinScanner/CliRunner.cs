using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using System;
using System.Collections.Generic;
using System.Collections.Specialized;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using WindowsInput.Native;

namespace GenshinScanner
{
    internal static class CliRunner
    {
        private static readonly NLog.Logger Logger = NLog.LogManager.GetCurrentClassLogger();

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AttachConsole(int dwProcessId);

        private const int ATTACH_PARENT_PROCESS = -1;

        public static int Run(string[] args)
        {
            // Attach to parent console so stdout/stderr work in CLI invocations when available
            AttachConsole(ATTACH_PARENT_PROCESS);

            string mode = null;
            string outDir = null;
            string outFile = null;
            string recipesOutFile = null;
            string resultFile = null;
            bool forceUpdate = false;
            bool jsonOutput = false;
            bool saveSettings = false;
            bool mergeExisting = false;
            bool partyOnly = false;
            bool scanRecipes = false;
            bool autoOpenWorld = true;
            List<string> onlyCharactersOverride = null;

            var settings = Properties.Settings.Default;
            bool scanWeapons = settings.ScanWeapons;
            bool scanArtifacts = settings.ScanArtifacts;
            bool scanCharacters = settings.ScanCharacters;
            bool scanMaterials = settings.ScanMaterials;
            bool scanDevItems = settings.ScanCharDevItems;
            int minWeaponRarity = (int)settings.MinimumWeaponRarity;
            int minWeaponLevel = (int)settings.MinimumWeaponLevel;
            int minArtifactRarity = (int)settings.MinimumArtifactRarity;
            int minArtifactLevel = (int)settings.MinimumArtifactLevel;
            int minCharacterLevel = (int)settings.MinimumCharacterLevel;
            bool equipWeapons = settings.EquipWeapons;
            bool equipArtifacts = settings.EquipArtifacts;
            int delayIndex = settings.ScannerDelay;
            bool logScreenshots = settings.LogScreenshots;
            string travelerName = settings.TravelerName;
            string wandererName = settings.WandererName;
            int inventoryKey = settings.InventoryKey;
            int characterKey = settings.CharacterKey;
            int slot1Key = settings.Slot1Key <= 1 ? (int)VirtualKeyCode.VK_1 : settings.Slot1Key;
            List<string> executablesOverride = null;

            try
            {
                for (int i = 0; i < args.Length; i++)
                {
                    string arg = args[i];
                    string NextArg()
                    {
                        if (i + 1 >= args.Length) throw new ArgumentException($"Missing value for {arg}");
                        return args[++i];
                    }

                    switch (arg.ToLowerInvariant())
                    {
                        case "--help":
                        case "-h":
                            mode = "help";
                            break;
                        case "--version":
                        case "-v":
                            mode = "version";
                            break;
                        case "--check":
                            mode = "check";
                            break;
                        case "--config":
                            mode = "config";
                            break;
                        case "--check-updates":
                            mode = "check-updates";
                            break;
                        case "--update-db":
                            mode = "update-db";
                            break;
                        case "--self-test":
                            mode = "self-test";
                            break;
                        case "--scan":
                            mode = "scan";
                            break;
                        case "--force":
                            forceUpdate = true;
                            break;
                        case "--json":
                            jsonOutput = true;
                            break;
                        case "--save-settings":
                            saveSettings = true;
                            break;
                        case "--weapons":
                            scanWeapons = true;
                            break;
                        case "--no-weapons":
                            scanWeapons = false;
                            break;
                        case "--artifacts":
                            scanArtifacts = true;
                            break;
                        case "--no-artifacts":
                            scanArtifacts = false;
                            break;
                        case "--characters":
                            scanCharacters = true;
                            break;
                        case "--no-characters":
                            scanCharacters = false;
                            break;
                        case "--materials":
                            scanMaterials = true;
                            break;
                        case "--no-materials":
                            scanMaterials = false;
                            break;
                        case "--dev-items":
                            scanDevItems = true;
                            break;
                        case "--no-dev-items":
                            scanDevItems = false;
                            break;
                        case "--equip-weapons":
                            equipWeapons = true;
                            break;
                        case "--no-equip-weapons":
                            equipWeapons = false;
                            break;
                        case "--equip-artifacts":
                            equipArtifacts = true;
                            break;
                        case "--no-equip-artifacts":
                            equipArtifacts = false;
                            break;
                        case "--min-weapon-rarity":
                            minWeaponRarity = int.Parse(NextArg());
                            break;
                        case "--min-weapon-level":
                            minWeaponLevel = int.Parse(NextArg());
                            break;
                        case "--min-artifact-rarity":
                            minArtifactRarity = int.Parse(NextArg());
                            break;
                        case "--min-artifact-level":
                            minArtifactLevel = int.Parse(NextArg());
                            break;
                        case "--min-character-level":
                            minCharacterLevel = int.Parse(NextArg());
                            break;
                        case "--only-characters":
                            onlyCharactersOverride = NextArg()
                                .Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries)
                                .Select(s => s.Trim())
                                .Where(s => !string.IsNullOrWhiteSpace(s))
                                .ToList();
                            break;
                        case "--party":
                            partyOnly = true;
                            break;
                        case "--merge":
                            mergeExisting = true;
                            break;
                        case "--no-merge":
                            mergeExisting = false;
                            break;
                        case "--recipes":
                            scanRecipes = true;
                            break;
                        case "--no-recipes":
                            scanRecipes = false;
                            break;
                        case "--recipes-out-file":
                            recipesOutFile = NextArg();
                            break;
                        case "--delay":
                            delayIndex = int.Parse(NextArg());
                            break;
                        case "--traveler-name":
                            travelerName = NextArg();
                            break;
                        case "--wanderer-name":
                            wandererName = NextArg();
                            break;
                        case "--inventory-key":
                            inventoryKey = ParseKeyCode(NextArg());
                            break;
                        case "--character-key":
                            characterKey = ParseKeyCode(NextArg());
                            break;
                        case "--slot1-key":
                            slot1Key = ParseKeyCode(NextArg());
                            break;
                        case "--executables":
                            executablesOverride = NextArg()
                                .Split(new[] { ',' }, StringSplitOptions.RemoveEmptyEntries)
                                .Select(s => s.Trim().Replace(".exe", ""))
                                .Where(s => !string.IsNullOrWhiteSpace(s))
                                .ToList();
                            break;
                        case "--out":
                            outDir = NextArg();
                            break;
                        case "--out-file":
                            outFile = NextArg();
                            break;
                        case "--result-file":
                            resultFile = NextArg();
                            break;
                        case "--log-screenshots":
                            logScreenshots = true;
                            break;
                        case "--no-auto-open-world":
                            autoOpenWorld = false;
                            break;
                        default:
                            throw new ArgumentException($"Unknown argument: {arg}");
                    }
                }

                if (string.IsNullOrEmpty(mode) || mode == "help")
                {
                    PrintHelp();
                    return 0;
                }

                object payload;
                int exitCode = 0;

                switch (mode)
                {
                    case "version":
                        payload = BuildVersionPayload();
                        break;
                    case "config":
                        payload = BuildConfigPayload();
                        break;
                    case "check-updates":
                        payload = RunCheckUpdates(out exitCode);
                        break;
                    case "check":
                        if (executablesOverride != null && executablesOverride.Count > 0)
                        {
                            ApplyExecutables(settings, executablesOverride);
                        }
                        payload = RunCheck(out exitCode);
                        break;
                    case "update-db":
                        payload = RunUpdateDb(forceUpdate, out exitCode);
                        break;
                    case "self-test":
                        payload = RunSelfTest(out exitCode);
                        break;
                    case "scan":
                        settings.ScanWeapons = scanWeapons;
                        settings.ScanArtifacts = scanArtifacts;
                        settings.ScanCharacters = scanCharacters;
                        settings.ScanMaterials = scanMaterials;
                        settings.ScanCharDevItems = scanDevItems;
                        settings.MinimumWeaponRarity = (decimal)minWeaponRarity;
                        settings.MinimumWeaponLevel = (decimal)minWeaponLevel;
                        settings.MinimumArtifactRarity = (decimal)minArtifactRarity;
                        settings.MinimumArtifactLevel = (decimal)minArtifactLevel;
                        settings.MinimumCharacterLevel = (decimal)minCharacterLevel;
                        settings.EquipWeapons = equipWeapons;
                        settings.EquipArtifacts = equipArtifacts;
                        settings.ScannerDelay = delayIndex;
                        settings.LogScreenshots = logScreenshots;
                        settings.TravelerName = travelerName;
                        settings.WandererName = wandererName;
                        settings.InventoryKey = inventoryKey;
                        settings.CharacterKey = characterKey;
                        settings.Slot1Key = slot1Key;
                        if (executablesOverride != null && executablesOverride.Count > 0)
                        {
                            ApplyExecutables(settings, executablesOverride);
                        }
                        if (!string.IsNullOrWhiteSpace(outDir))
                        {
                            settings.OutputPath = Path.GetFullPath(outDir);
                        }

                        Navigation.inventoryKey = (VirtualKeyCode)inventoryKey;
                        Navigation.characterKey = (VirtualKeyCode)characterKey;
                        Navigation.slotOneKey = (VirtualKeyCode)slot1Key;
                        CharacterScraper.RawTargetCharacters = onlyCharactersOverride;
                        CharacterScraper.PartyOnly = partyOnly;

                        if (saveSettings)
                        {
                            settings.Save();
                        }

                        payload = RunScan(outDir, outFile, recipesOutFile, scanRecipes, autoOpenWorld, delayIndex, mergeExisting, out exitCode);
                        break;
                    default:
                        throw new ArgumentException($"Unsupported mode: {mode}");
                }

                EmitResult(payload, resultFile, jsonOutput || string.IsNullOrEmpty(resultFile));
                return exitCode;
            }
            catch (Exception ex)
            {
                Logger.Error(ex, "CLI execution failed");
                var errorPayload = new Dictionary<string, object>
                {
                    { "status", "error" },
                    { "error", ex.Message },
                    { "details", ex.ToString() }
                };
                EmitResult(errorPayload, resultFile, true);
                return 1;
            }
        }

        private static int ParseKeyCode(string input)
        {
            if (int.TryParse(input, out int numeric))
            {
                if (numeric >= 0 && numeric <= 9 && input.Length == 1)
                {
                    return (int)Keys.D0 + numeric;
                }
                return numeric;
            }

            if (Enum.TryParse<Keys>(input, true, out Keys parsed))
            {
                return (int)parsed;
            }

            if (input.Length == 1 && char.IsLetterOrDigit(input[0]))
            {
                char ch = char.ToUpperInvariant(input[0]);
                return (int)ch;
            }

            throw new ArgumentException($"Invalid key code: {input}");
        }

        private static void ApplyExecutables(Properties.Settings settings, List<string> names)
        {
            var col = new StringCollection();
            foreach (var n in names) col.Add(n);
            settings.Executables = col;
        }

        private static object BuildVersionPayload()
        {
            var version = Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
            var db = new DatabaseManager();
            return new Dictionary<string, object>
            {
                { "status", "ok" },
                { "app", "GenshinScanner" },
                { "version", version },
                { "gameDataVersion", db.LocalVersion.ToString(2) }
            };
        }

        private static object BuildConfigPayload()
        {
            var s = Properties.Settings.Default;
            var exes = new List<string>();
            if (s.Executables != null)
            {
                foreach (string item in s.Executables) exes.Add(item);
            }

            return new Dictionary<string, object>
            {
                { "status", "ok" },
                { "scanWeapons", s.ScanWeapons },
                { "scanArtifacts", s.ScanArtifacts },
                { "scanCharacters", s.ScanCharacters },
                { "scanMaterials", s.ScanMaterials },
                { "scanCharDevItems", s.ScanCharDevItems },
                { "equipWeapons", s.EquipWeapons },
                { "equipArtifacts", s.EquipArtifacts },
                { "minWeaponRarity", s.MinimumWeaponRarity },
                { "minWeaponLevel", s.MinimumWeaponLevel },
                { "minArtifactRarity", s.MinimumArtifactRarity },
                { "minArtifactLevel", s.MinimumArtifactLevel },
                { "minCharacterLevel", s.MinimumCharacterLevel },
                { "scannerDelay", s.ScannerDelay },
                { "logScreenshots", s.LogScreenshots },
                { "travelerName", s.TravelerName },
                { "wandererName", s.WandererName },
                { "inventoryKey", s.InventoryKey },
                { "characterKey", s.CharacterKey },
                { "slot1Key", s.Slot1Key },
                { "outputPath", string.IsNullOrWhiteSpace(s.OutputPath) ? ResolveDefaultOutputDir() : s.OutputPath },
                { "executables", exes }
            };
        }

        private static object RunCheckUpdates(out int exitCode)
        {
            var db = new DatabaseManager();
            try
            {
                bool available = db.UpdateAvailable();
                exitCode = 0;
                return new Dictionary<string, object>
                {
                    { "status", "ok" },
                    { "updateAvailable", available },
                    { "localVersion", db.LocalVersion.ToString(3) },
                    { "remoteVersion", db.RemoteVersion.ToString(3) }
                };
            }
            catch (Exception ex)
            {
                exitCode = 1;
                return new Dictionary<string, object>
                {
                    { "status", "error" },
                    { "localVersion", db.LocalVersion.ToString(3) },
                    { "error", ex.Message }
                };
            }
        }

        private static object RunCheck(out int exitCode)
        {
            exitCode = 0;
            var db = new DatabaseManager();
            bool gameFound = false;
            int width = 0, height = 0, left = 0, top = 0;
            string aspect = null;
            bool supportedAspect = false;
            string error = null;

            try
            {
                Navigation.Reset();
                Navigation.Initialize();
                gameFound = true;
                width = Navigation.GetWidth();
                height = Navigation.GetHeight();
                left = Navigation.GetPosition().Left;
                top = Navigation.GetPosition().Top;
                var ratio = Navigation.GetAspectRatio();
                aspect = $"{ratio.Width}:{ratio.Height}";
                supportedAspect = Navigation.IsTargetResolution();
                if (!supportedAspect)
                {
                    error = $"{width}x{height} ({aspect}) is unsupported. Requires {Navigation.TargetWidth}x{Navigation.TargetHeight} Borderless.";
                    exitCode = 2;
                }
            }
            catch (Exception ex)
            {
                error = ex.Message;
                exitCode = 2;
            }
            finally
            {
                Navigation.Reset();
            }

            return new Dictionary<string, object>
            {
                { "status", exitCode == 0 ? "ok" : "not_ready" },
                { "appVersion", Assembly.GetExecutingAssembly().GetName().Version.ToString(3) },
                { "gameDataVersion", db.LocalVersion.ToString(2) },
                { "gameRunning", gameFound },
                { "resolution", gameFound ? $"{width}x{height}" : null },
                { "windowPosition", gameFound ? new { left, top } : null },
                { "aspectRatio", aspect },
                { "supportedAspect", supportedAspect },
                { "tessdataReady", Directory.Exists(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "tessdata")) },
                { "error", error }
            };
        }

        private static object RunUpdateDb(bool force, out int exitCode)
        {
            var db = new DatabaseManager();
            var status = db.UpdateGameData(force);
            exitCode = status == UpdateStatus.Fail ? 1 : 0;
            return new Dictionary<string, object>
            {
                { "status", status.ToString().ToLowerInvariant() },
                { "gameDataVersion", db.LocalVersion.ToString(2) }
            };
        }

        private static readonly HashSet<string> ClosableMenuScreens = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "character", "inventory", "paimon_menu", "settings", "wish",
            "battle_pass", "events", "quests", "cooking", "crafting", "forging",
            "adventurer_handbook", "archive", "coop", "shop", "tcg",
            "serenitea_pot", "party_setup", "dressing_room", "enhance",
            "training_guide", "miliastra", "mail", "achievements", "friends",
            "notices", "reputation", "feedback", "time", "camera"
        };

        private static readonly HashSet<string> BlockingScreens = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "login_screen", "dialogue", "domain", "domain_hud",
            "shooting_range", "edge_of_survival", "game_hidden"
        };

        internal static JObject FetchLivePos(int timeoutMs = 1500)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:8765/api/live-pos");
                req.Method = "GET";
                req.Timeout = timeoutMs;
                req.ReadWriteTimeout = timeoutMs;
                req.Proxy = null;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var stream = resp.GetResponseStream())
                using (var reader = new StreamReader(stream, Encoding.UTF8))
                {
                    return JObject.Parse(reader.ReadToEnd());
                }
            }
            catch
            {
                return null;
            }
        }

        internal static bool IsOpenWorldPos(JObject pos)
        {
            if (pos == null) return false;
            string status = pos.Value<string>("status") ?? "";
            string screen = pos.Value<string>("screen") ?? "";
            if (status == "tracking_global" || status == "tracking_local" || status == "tracking_m_seed")
            {
                return true;
            }
            return screen.Equals("open_world", StringComparison.OrdinalIgnoreCase)
                || screen.Equals("open_world_layered", StringComparison.OrdinalIgnoreCase);
        }

        internal static bool IsClosableMenuPos(JObject pos)
        {
            if (pos == null) return false;
            string mode = pos.Value<string>("mode") ?? "";
            string screen = pos.Value<string>("screen") ?? "";
            return mode.Equals("m_map", StringComparison.OrdinalIgnoreCase)
                || ClosableMenuScreens.Contains(screen);
        }

        internal static void EnsureOpenWorldScreen()
        {
            var initial = FetchLivePos();
            if (initial == null)
            {
                Logger.Info("Live Map Sync API not reachable; skipping automatic Open World return.");
                return;
            }

            int escapesPressed = 0;
            int loadingWaits = 0;
            int unlabeledWaits = 0;
            for (int attempt = 0; attempt < 12; attempt++)
            {
                var pos = attempt == 0 ? initial : FetchLivePos();
                if (pos == null) return;

                string status = pos.Value<string>("status") ?? "";
                string screen = pos.Value<string>("screen") ?? "";
                string screenLabel = pos.Value<string>("screen_label") ?? screen;
                string reason = pos.Value<string>("reason") ?? "";
                long seqBefore = pos.Value<long?>("seq") ?? -1;

                if (IsOpenWorldPos(pos))
                {
                    if (escapesPressed > 0)
                    {
                        Logger.Info("Returned to Open World after {0} Escape press(es).", escapesPressed);
                        Thread.Sleep(400);
                    }
                    return;
                }

                if (status.Equals("game_hidden", StringComparison.OrdinalIgnoreCase) || BlockingScreens.Contains(screen))
                {
                    throw new InvalidOperationException(
                        $"Cannot start scan from '{screenLabel}'. Return to Open World or a closable menu first.");
                }

                if (screen.Equals("loading_screen", StringComparison.OrdinalIgnoreCase) ||
                    reason.Equals("loading_screen", StringComparison.OrdinalIgnoreCase) ||
                    screen.Equals("loading", StringComparison.OrdinalIgnoreCase))
                {
                    if (loadingWaits++ >= 10)
                    {
                        throw new InvalidOperationException("Timed out waiting for loading screen to finish.");
                    }
                    Logger.Info("Waiting for loading screen to finish...");
                    Thread.Sleep(1000);
                    continue;
                }

                bool isClosable = IsClosableMenuPos(pos);
                if (!isClosable)
                {
                    // Right after SetForegroundWindow / UAC / Escape, Live Map Sync can transiently report 'unlabeled'
                    // while classifying the newly visible frame. Poll briefly before deciding to give up.
                    if (unlabeledWaits < 3)
                    {
                        unlabeledWaits++;
                        Logger.Debug("Screen transiently '{0}' ({1}); waiting for fresh classification ({2}/3)...",
                            screenLabel, status, unlabeledWaits);
                        Thread.Sleep(250);
                        continue;
                    }
                    Logger.Warn("Current screen '{0}' ({1}) is not recognized as a closable menu; proceeding without Escape.", screenLabel, status);
                    return;
                }

                if (escapesPressed >= 5)
                {
                    throw new InvalidOperationException($"Could not reach Open World after {escapesPressed} Escape presses (still on '{screenLabel}').");
                }

                Logger.Info("Detected '{0}' screen — pressing Escape to return to Open World ({1}/5)...", screenLabel, escapesPressed + 1);
                Navigation.MainMenuScreen();
                escapesPressed++;
                unlabeledWaits = 0;

                // Wait for Live Map Sync to publish a newer frame after Escape.
                var deadline = DateTime.UtcNow.AddMilliseconds(2500);
                Thread.Sleep(500);
                while (DateTime.UtcNow < deadline)
                {
                    var next = FetchLivePos(1000);
                    if (next == null) break;
                    long seqNow = next.Value<long?>("seq") ?? -1;
                    if (seqNow >= seqBefore + 2)
                    {
                        break;
                    }
                    Thread.Sleep(250);
                }
            }
        }

        private static object RunScan(
            string outDir,
            string outFile,
            string recipesOutFile,
            bool scanRecipes,
            bool autoOpenWorld,
            int delayIndex,
            bool mergeExisting,
            out int exitCode)
        {
            var stopwatch = Stopwatch.StartNew();
            exitCode = 0;
            ScannerEngine data = null;
            var outputFiles = new List<string>();

            try
            {
                UserInterface.ResetErrors();
                Navigation.Reset();
                Navigation.Initialize();

                var ratio = Navigation.GetAspectRatio();
                if (!Navigation.IsTargetResolution())
                {
                    throw new NotImplementedException($"{Navigation.GetSize().Width}x{Navigation.GetSize().Height} is unsupported. Requires {Navigation.TargetWidth}x{Navigation.TargetHeight} Borderless.");
                }

                using (var probeCapture = Navigation.CaptureWindow())
                {
                    if (Navigation.GetSize() != probeCapture.Size)
                    {
                        throw new FormatException("Window size and screenshot size mismatch. Ensure Genshin Impact is in Borderless or Windowed mode.");
                    }
                }

                data = new ScannerEngine
                {
                    ScanRecipesEnabled = scanRecipes
                };
                double delayMult = delayIndex == 0 ? 0.5 : (delayIndex == 2 ? 1.5 : 1.0);
                Navigation.SetDelay(delayMult);

                if (!scanRecipes && autoOpenWorld)
                {
                    EnsureOpenWorldScreen();
                }

                Logger.Info("CLI scan started ({0}x{1})", Navigation.GetWidth(), Navigation.GetHeight());
                data.GatherData();

                bool hasGoodSections = Properties.Settings.Default.ScanWeapons
                    || Properties.Settings.Default.ScanArtifacts
                    || Properties.Settings.Default.ScanCharacters
                    || Properties.Settings.Default.ScanMaterials
                    || Properties.Settings.Default.ScanCharDevItems;

                JObject outputPayload = new JObject();
                Dictionary<string, object> mergeSummary = null;

                if (hasGoodSections)
                {
                    GOOD good = new GOOD(data);
                    outputPayload = JObject.Parse(JsonConvert.SerializeObject(good));

                    if (mergeExisting)
                    {
                        string mergeSource = !string.IsNullOrWhiteSpace(outFile)
                            ? Path.GetFullPath(outFile)
                            : Path.Combine(
                                !string.IsNullOrWhiteSpace(outDir) ? Path.GetFullPath(outDir) : ResolveDefaultOutputDir(),
                                "good-export.json");
                        if (File.Exists(mergeSource))
                        {
                            outputPayload = MergeGoodPayload(mergeSource, outputPayload, Properties.Settings.Default, out mergeSummary);
                            Logger.Info("Merged partial scan into existing GOOD export: {0}", mergeSource);
                        }
                    }
                    else if (Properties.Settings.Default.ScanCharacters && CharacterScraper.HasTargetFilter)
                    {
                        PruneOrphanedLocations(outputPayload);
                    }

                    string serializedJson = outputPayload.ToString(Formatting.Indented);
                    if (!string.IsNullOrWhiteSpace(outFile))
                    {
                        string resolvedFile = Path.GetFullPath(outFile);
                        WriteSerializedGood(serializedJson, resolvedFile);
                        outputFiles.Add(resolvedFile);
                    }

                    if (!string.IsNullOrWhiteSpace(outDir) || string.IsNullOrWhiteSpace(outFile))
                    {
                        string targetDir = !string.IsNullOrWhiteSpace(outDir)
                            ? Path.GetFullPath(outDir)
                            : ResolveDefaultOutputDir();
                        Directory.CreateDirectory(targetDir);
                        string timestampedFile = Path.Combine(targetDir, $"genshinData_GOOD_{DateTime.Now:yyyy_MM_dd_HH_mm}.json");
                        WriteSerializedGood(serializedJson, timestampedFile);
                        outputFiles.Add(timestampedFile);
                    }
                }

                if (scanRecipes)
                {
                    string targetRecipesPath = !string.IsNullOrWhiteSpace(recipesOutFile)
                        ? Path.GetFullPath(recipesOutFile)
                        : Path.Combine(
                            !string.IsNullOrWhiteSpace(outDir) ? Path.GetFullPath(outDir) : ResolveDefaultOutputDir(),
                            "recipes-export.json");
                    var recipesPayload = new JObject
                    {
                        { "source", "GenshinScanner" },
                        { "scanned_at", DateTime.UtcNow.ToString("o") },
                        { "recipes", JArray.FromObject(data.Recipes ?? new List<ScannedRecipe>()) }
                    };
                    WriteSerializedGood(recipesPayload.ToString(Formatting.Indented), targetRecipesPath);
                    outputFiles.Add(targetRecipesPath);
                }

                stopwatch.Stop();
                var errors = UserInterface.GetRecordedErrors();
                var failedItems = UserInterface.GetFailedItems();
                var scanResult = new Dictionary<string, object>
                {
                    { "status", errors.Count == 0 && failedItems.Count == 0 ? "ok" : "completed_with_errors" },
                    { "merged", mergeExisting },
                    { "resolution", $"{Navigation.GetWidth()}x{Navigation.GetHeight()}" },
                    { "aspectRatio", $"{ratio.Width}:{ratio.Height}" },
                    { "durationSeconds", Math.Round(stopwatch.Elapsed.TotalSeconds, 2) },
                    { "counts", new Dictionary<string, int>
                        {
                            { "characters", (outputPayload["characters"] as JArray)?.Count ?? 0 },
                            { "weapons", (outputPayload["weapons"] as JArray)?.Count ?? 0 },
                            { "artifacts", (outputPayload["artifacts"] as JArray)?.Count ?? 0 },
                            { "materials", (outputPayload["materials"] as JObject)?.Count ?? 0 },
                            { "recipes", data.Recipes?.Count ?? 0 }
                        }
                    },
                    { "outputFiles", outputFiles },
                    { "errors", errors },
                    { "failedItems", failedItems }
                };
                if (mergeSummary != null)
                {
                    scanResult["mergeSummary"] = mergeSummary;
                }
                return scanResult;
            }
            catch (Exception ex)
            {
                data?.StopImageProcessorWorkers();
                exitCode = 1;
                stopwatch.Stop();
                var errors = UserInterface.GetRecordedErrors();
                errors.Add(ex.Message);
                return new Dictionary<string, object>
                {
                    { "status", "error" },
                    { "durationSeconds", Math.Round(stopwatch.Elapsed.TotalSeconds, 2) },
                    { "error", ex.Message },
                    { "errors", errors },
                    { "failedItems", UserInterface.GetFailedItems() }
                };
            }
            finally
            {
                CharacterScraper.RawTargetCharacters = null;
                CharacterScraper.PartyOnly = false;
                Navigation.Reset();
            }
        }

        private static JObject MergeGoodPayload(
            string existingPath,
            JObject freshObj,
            Properties.Settings settings,
            out Dictionary<string, object> mergeSummary)
        {
            JObject existingObj = JObject.Parse(File.ReadAllText(existingPath));
            var merged = (JObject)existingObj.DeepClone();
            foreach (string metaKey in new[] { "format", "version", "kamera_version", "source" })
            {
                if (freshObj[metaKey] != null)
                    merged[metaKey] = freshObj[metaKey].DeepClone();
            }

            var addedCharacters = new List<string>();
            var updatedCharacters = new List<string>();
            string oldTravelerKey = null;
            string newTravelerKey = null;

            if (settings.ScanCharacters)
            {
                var mergedChars = (merged["characters"] as JArray) ?? new JArray();
                var freshChars = (freshObj["characters"] as JArray) ?? new JArray();
                foreach (JObject fc in freshChars)
                {
                    string fkey = (string)fc["key"] ?? "";
                    int existingIdx = -1;
                    for (int i = 0; i < mergedChars.Count; i++)
                    {
                        string ckey = (string)mergedChars[i]["key"] ?? "";
                        if (string.Equals(ckey, fkey, StringComparison.OrdinalIgnoreCase)
                            || (fkey.StartsWith("Traveler", StringComparison.OrdinalIgnoreCase)
                                && ckey.StartsWith("Traveler", StringComparison.OrdinalIgnoreCase)))
                        {
                            if (fkey.StartsWith("Traveler", StringComparison.OrdinalIgnoreCase)
                                && !string.Equals(ckey, fkey, StringComparison.OrdinalIgnoreCase))
                            {
                                oldTravelerKey = ckey;
                                newTravelerKey = fkey;
                            }
                            existingIdx = i;
                            break;
                        }
                    }
                    if (existingIdx >= 0)
                    {
                        mergedChars[existingIdx] = fc.DeepClone();
                        if (!string.IsNullOrWhiteSpace(fkey)) updatedCharacters.Add(fkey);
                    }
                    else
                    {
                        mergedChars.Add(fc.DeepClone());
                        if (!string.IsNullOrWhiteSpace(fkey)) addedCharacters.Add(fkey);
                    }
                }
                merged["characters"] = mergedChars;
            }

            bool weaponsReplaced = settings.ScanWeapons && freshObj["weapons"] != null;
            if (weaponsReplaced)
                merged["weapons"] = freshObj["weapons"].DeepClone();

            bool artifactsReplaced = settings.ScanArtifacts && freshObj["artifacts"] != null;
            if (artifactsReplaced)
                merged["artifacts"] = freshObj["artifacts"].DeepClone();

            if ((settings.ScanMaterials || settings.ScanCharDevItems) && freshObj["materials"] is JObject freshMaterials)
            {
                if (settings.ScanMaterials && settings.ScanCharDevItems)
                {
                    merged["materials"] = freshMaterials.DeepClone();
                }
                else
                {
                    var existingMaterials = (merged["materials"] as JObject) ?? new JObject();
                    foreach (var prop in freshMaterials.Properties())
                    {
                        existingMaterials[prop.Name] = prop.Value.DeepClone();
                    }
                    merged["materials"] = existingMaterials;
                }
            }

            int travelerLocationsRemapped = 0;
            if (!string.IsNullOrEmpty(oldTravelerKey) && !string.IsNullOrEmpty(newTravelerKey))
            {
                if (!weaponsReplaced)
                    travelerLocationsRemapped += RemapLocationKey(merged["weapons"] as JArray, oldTravelerKey, newTravelerKey);
                if (!artifactsReplaced)
                    travelerLocationsRemapped += RemapLocationKey(merged["artifacts"] as JArray, oldTravelerKey, newTravelerKey);
            }

            // When weapons/artifacts are scanned without characters, GOOD.cs leaves location as "Traveler".
            // Map "Traveler" to the existing Traveler element key before pruning orphaned locations.
            string activeTravelerKey = null;
            if (merged["characters"] is JArray mergedCharArr)
            {
                foreach (var c in mergedCharArr)
                {
                    string ck = (string)c["key"];
                    if (!string.IsNullOrEmpty(ck) && ck.StartsWith("Traveler", StringComparison.OrdinalIgnoreCase))
                    {
                        activeTravelerKey = ck;
                        break;
                    }
                }
            }
            if (!string.IsNullOrEmpty(activeTravelerKey))
            {
                if (weaponsReplaced)
                    travelerLocationsRemapped += RemapLocationKey(merged["weapons"] as JArray, "Traveler", activeTravelerKey);
                if (artifactsReplaced)
                    travelerLocationsRemapped += RemapLocationKey(merged["artifacts"] as JArray, "Traveler", activeTravelerKey);
            }

            PruneOrphanedLocations(merged);

            mergeSummary = new Dictionary<string, object>
            {
                { "addedCharacters", addedCharacters },
                { "updatedCharacters", updatedCharacters },
                { "weaponsReplaced", weaponsReplaced },
                { "artifactsReplaced", artifactsReplaced },
                { "travelerLocationRemapped", !string.IsNullOrEmpty(newTravelerKey) ? $"{oldTravelerKey} -> {newTravelerKey} ({travelerLocationsRemapped})" : null }
            };
            return merged;
        }

        private static int RemapLocationKey(JArray items, string oldKey, string newKey)
        {
            if (items == null) return 0;
            int count = 0;
            foreach (var item in items)
            {
                string loc = (string)item["location"];
                if (string.Equals(loc, oldKey, StringComparison.OrdinalIgnoreCase))
                {
                    item["location"] = newKey;
                    count++;
                }
            }
            return count;
        }

        private static void PruneOrphanedLocations(JObject payload)
        {
            var chars = payload["characters"] as JArray;
            if (chars == null) return;

            var validKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var c in chars)
            {
                string key = (string)c["key"];
                if (!string.IsNullOrWhiteSpace(key))
                    validKeys.Add(key);
            }

            foreach (string section in new[] { "weapons", "artifacts" })
            {
                var arr = payload[section] as JArray;
                if (arr == null) continue;
                foreach (var item in arr)
                {
                    string loc = (string)item["location"];
                    if (!string.IsNullOrEmpty(loc) && !validKeys.Contains(loc))
                        item["location"] = "";
                }
            }
        }

        private static void WriteSerializedGood(string json, string path)
        {
            string dir = Path.GetDirectoryName(Path.GetFullPath(path));
            if (!string.IsNullOrEmpty(dir))
                Directory.CreateDirectory(dir);
            File.WriteAllText(path, json);
        }

        private static object RunSelfTest(out int exitCode)
        {
            var checks = new List<Dictionary<string, object>>();
            int failures = 0;

            void AssertCheck(string name, bool passed, string detail = null)
            {
                if (!passed) failures++;
                checks.Add(new Dictionary<string, object>
                {
                    { "name", name },
                    { "passed", passed },
                    { "detail", detail }
                });
            }

            try
            {
                GenshinProcesor.ReloadData();

                var char95 = new Character("Mavuika", "pyro", 95, true, 0, 0, new[] { 10, 10, 10 }) { NameGOOD = "Mavuika" };
                var char100 = new Character("Mavuika", "pyro", 100, false, 0, 0, new[] { 10, 10, 10 }) { NameGOOD = "Mavuika" };
                var char101 = new Character("Mavuika", "pyro", 101, false, 0, 0, new[] { 10, 10, 10 }) { NameGOOD = "Mavuika" };
                AssertCheck("character_lv95_valid", char95.HasValidLevel() && char95.Ascension == 6);
                AssertCheck("character_lv100_valid", char100.HasValidLevel() && char100.Ascension == 6);
                AssertCheck("character_lv101_invalid", !char101.HasValidLevel());

                AssertCheck("traveler_cryo_element", GenshinProcesor.CharacterMatchesElement("Traveler", "cryo"));
                AssertCheck("stat_fuzzy_critrate", GenshinProcesor.FindClosestStat("critrate", 80) == "critRate_");
                AssertCheck("stat_fuzzy_hp_percent", GenshinProcesor.FindClosestStat("hp%", 80) == "hp_");
                AssertCheck("weapon_lookup", GenshinProcesor.IsValidWeapon("AThousandBlazingSuns"));

                var art = new Artifact(
                    "ObsidianCodex", 5, 20, "circlet", "critDMG_",
                    new List<Artifact.SubStat>
                    {
                        new Artifact.SubStat { stat = "critRate_", value = 10.5m, unactivated = false },
                        new Artifact.SubStat { stat = "atk_", value = 9.9m, unactivated = false },
                        new Artifact.SubStat { stat = "eleMas", value = 23m, unactivated = true },
                    },
                    "Mavuika", 1, true, true, true);
                AssertCheck("artifact_good_v3_valid", art.IsValid() && art.AstralMark && art.ElixirCrafted);

                string tempPath = Path.Combine(Path.GetTempPath(), $"genshin_merge_test_{Guid.NewGuid():N}.json");
                try
                {
                    var existing = new JObject
                    {
                        { "format", "GOOD" },
                        { "version", 3 },
                        { "characters", new JArray
                            {
                                new JObject { { "key", "TravelerPyro" }, { "level", 90 } },
                                new JObject { { "key", "Mavuika" }, { "level", 90 } }
                            }
                        },
                        { "weapons", new JArray
                            {
                                new JObject { { "key", "SacrificialSword" }, { "location", "TravelerPyro" } },
                                new JObject { { "key", "FavoniusSword" }, { "location", "RemovedChar" } }
                            }
                        },
                        { "artifacts", new JArray
                            {
                                new JObject { { "setKey", "ScrollOfTheHeroOfCinderCity" }, { "location", "TravelerPyro" } }
                            }
                        }
                    };
                    File.WriteAllText(tempPath, existing.ToString());

                    var fresh = new JObject
                    {
                        { "format", "GOOD" },
                        { "version", 3 },
                        { "characters", new JArray
                            {
                                new JObject { { "key", "TravelerCryo" }, { "level", 90 } },
                                new JObject { { "key", "Varesa" }, { "level", 90 } }
                            }
                        }
                    };

                    var s = Properties.Settings.Default;
                    bool prevChar = s.ScanCharacters, prevWpn = s.ScanWeapons, prevArt = s.ScanArtifacts, prevMat = s.ScanMaterials, prevDev = s.ScanCharDevItems;
                    try
                    {
                        s.ScanCharacters = true;
                        s.ScanWeapons = false;
                        s.ScanArtifacts = false;
                        s.ScanMaterials = false;
                        s.ScanCharDevItems = false;

                        var merged = MergeGoodPayload(tempPath, fresh, s, out var mergeSummary);
                        string wpnLoc = (string)merged["weapons"][0]["location"];
                        string orphanLoc = (string)merged["weapons"][1]["location"];
                        string artLoc = (string)merged["artifacts"][0]["location"];
                        int charCount = (merged["characters"] as JArray)?.Count ?? 0;

                        AssertCheck("merge_traveler_remaps_gear", wpnLoc == "TravelerCryo" && artLoc == "TravelerCryo", $"{wpnLoc}/{artLoc}");
                        AssertCheck("merge_prunes_orphan_location", orphanLoc == "", $"got '{orphanLoc}'");
                        AssertCheck("merge_char_count", charCount == 3, $"got {charCount}");
                        AssertCheck("merge_summary_populated", mergeSummary != null && ((List<string>)mergeSummary["addedCharacters"]).Contains("Varesa"));
                    }
                    finally
                    {
                        s.ScanCharacters = prevChar;
                        s.ScanWeapons = prevWpn;
                        s.ScanArtifacts = prevArt;
                        s.ScanMaterials = prevMat;
                        s.ScanCharDevItems = prevDev;
                    }
                }
                finally
                {
                    if (File.Exists(tempPath)) File.Delete(tempPath);
                }
            }
            catch (Exception ex)
            {
                failures++;
                checks.Add(new Dictionary<string, object> { { "name", "self_test_exception" }, { "passed", false }, { "detail", ex.ToString() } });
            }

            exitCode = failures == 0 ? 0 : 1;
            return new Dictionary<string, object>
            {
                { "status", failures == 0 ? "ok" : "failed" },
                { "passed", checks.Count - failures },
                { "failed", failures },
                { "checks", checks }
            };
        }

        private static string ResolveDefaultOutputDir()
        {
            string repoDataRaw = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, @"..\..\data\raw"));
            return Directory.Exists(repoDataRaw)
                ? repoDataRaw
                : Path.Combine(Directory.GetCurrentDirectory(), "GenshinData");
        }

        private static void EmitResult(object payload, string resultFile, bool printJson)
        {
            string json = JsonConvert.SerializeObject(payload, Formatting.Indented);
            if (!string.IsNullOrWhiteSpace(resultFile))
            {
                string fullPath = Path.GetFullPath(resultFile);
                string dir = Path.GetDirectoryName(fullPath);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                File.WriteAllText(fullPath, json);
            }
            if (printJson)
            {
                Console.WriteLine(json);
            }
        }

        private static void PrintHelp()
        {
            Console.WriteLine(
@"GenshinScanner CLI (runs GUI when invoked with no arguments)

Commands:
  --check                   Verify game process, resolution, aspect ratio, and data files
  --config                  Dump effective scanner configuration as JSON
  --check-updates           Check Dimbreath AnimeGameData for newer game data
  --update-db [--force]     Update inventorylists from Dimbreath AnimeGameData
  --self-test               Run offline C# validation and merge self-tests
  --scan                    Run automated OCR scan and export GOOD v3 JSON
  --version                 Print scanner and game data versions
  --help                    Show this help message

Scan Options:
  --weapons / --no-weapons               Toggle weapon scanning
  --artifacts / --no-artifacts           Toggle artifact scanning
  --characters / --no-characters         Toggle character scanning
  --materials / --no-materials           Toggle material scanning
  --dev-items / --no-dev-items           Toggle character dev item scanning
  --recipes / --no-recipes               Toggle unlocked cooking recipe scanning (Cook menu)
  --equip-weapons / --no-equip-weapons   Toggle equipped weapon attribution
  --equip-artifacts / --no-equip-artifacts Toggle equipped artifact attribution
  --min-weapon-rarity <1-5>              Minimum weapon rarity
  --min-weapon-level <1-90>              Minimum weapon level
  --min-artifact-rarity <1-5>            Minimum artifact rarity
  --min-artifact-level <0-20>            Minimum artifact level
  --min-character-level <1-100>          Minimum character level
  --only-characters <n1,n2,...>          Scan only named characters (supports comma list)
  --party                                Scan only the top 4 active party character slots
  --merge                                Merge partial scan results into existing --out-file json
  --delay <0|1|2>                        Scanner speed (0=fast, 1=normal, 2=slow)
  --traveler-name <name>                 Custom Traveler in-game name
  --wanderer-name <name>                 Custom Wanderer in-game name
  --inventory-key <key>                  Inventory keybind (default B)
  --character-key <key>                  Character screen keybind (default C)
  --slot1-key <key>                      Party slot 1 keybind (default 1)
  --executables <list>                   Comma-separated game process names
  --save-settings                        Persist CLI settings to user config
  --out <directory>                      Output directory for timestamped GOOD JSON
  --out-file <path>                      Exact output file path (e.g. data/raw/good-export.json)
  --recipes-out-file <path>              Exact recipe export path (e.g. data/raw/recipes-export.json)
  --log-screenshots                      Save debug crops under ./logging/
  --result-file <path>                   Write structured JSON execution report to path
  --json                                 Print JSON result to stdout");
        }
    }
}
