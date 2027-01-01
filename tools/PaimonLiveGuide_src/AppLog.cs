using System;
using System.IO;
using System.Text;

namespace PaimonLiveGuide
{
    internal static class AppLog
    {
        private static readonly object Sync = new object();
        private static string _logPath;
        private const long MaxBytes = 512 * 1024;

        public static void Configure(string logsDir)
        {
            try
            {
                Directory.CreateDirectory(logsDir);
                _logPath = Path.Combine(logsDir, "paimon_guide.log");
            }
            catch
            {
                _logPath = null;
            }
        }

        public static void Info(string message)
        {
            Write("INFO", message);
        }

        public static void Warn(string message)
        {
            Write("WARN", message);
        }

        public static void Error(string message, Exception ex = null)
        {
            string full = ex == null ? message : message + " | " + ex.GetType().Name + ": " + ex.Message + "\n" + ex.StackTrace;
            Write("ERROR", full);
        }

        private static void Write(string level, string message)
        {
            if (string.IsNullOrEmpty(_logPath)) return;
            lock (Sync)
            {
                try
                {
                    var fi = new FileInfo(_logPath);
                    if (fi.Exists && fi.Length > MaxBytes)
                    {
                        string bak = _logPath + ".1";
                        if (File.Exists(bak)) File.Delete(bak);
                        File.Move(_logPath, bak);
                    }
                    string line = string.Format("[{0:yyyy-MM-dd HH:mm:ss}] [{1}] {2}{3}",
                        DateTime.Now, level, message, Environment.NewLine);
                    File.AppendAllText(_logPath, line, new UTF8Encoding(false));
                }
                catch
                {
                    // Never throw from logging.
                }
            }
        }
    }
}
