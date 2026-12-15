using NLog;
using System;
using System.Windows.Forms;

namespace GenshinScanner
{
	internal static class Program
	{
		private static readonly Logger Logger = LogManager.GetCurrentClassLogger();
		/// <summary>
		/// The main entry point for the application.
		/// </summary>
		[STAThread]
		private static int Main(string[] args)
		{
			ConfigureLogging();
            try
            {
				if (Environment.OSVersion.Version.Major >= 6)
					SetProcessDPIAware();

				if (args != null && args.Length > 0)
				{
					int exitCode = CliRunner.Run(args);
					Logger.Info("CLI finished with exit code {0}", exitCode);
					return exitCode;
				}

				Application.EnableVisualStyles();
				Application.SetCompatibleTextRenderingDefault(false);
				Application.Run(new MainForm());
            }
            catch (Exception ex)
            {
				Logger.Fatal(ex, "Main application crashed");
				MessageBox.Show("GenshinScanner has encountered an error it was not meant to handle." +
					" Please check the application's log in ./logging/ for details.",
					"Application Crashed",
					MessageBoxButtons.OK, MessageBoxIcon.Error);
				return 1;
            }
			Logger.Info("Application closed");
			return 0;
		}

        private static void ConfigureLogging()
        {
            var config = new NLog.Config.LoggingConfiguration();

			var debugFile = new NLog.Targets.FileTarget("logfile")
			{
				Layout = "${date:format=yyyy-MM-dd HH\\:mm\\:ss.fff}|${level:uppercase=true}|${logger:shortName=True}|${message:withexception=true}",
				FileName = "./logging/GenshinScanner.debug.log",
				ArchiveFileName = "logging/archives/GenshinScanner.{####}.debug.log",
				ArchiveNumbering = NLog.Targets.ArchiveNumberingMode.Date,
				ArchiveDateFormat = "yyyyMMddHHmmss",
				MaxArchiveFiles = 4,
				ConcurrentWrites = true,
				KeepFileOpen = true,
				ArchiveOldFileOnStartup = true,
				ArchiveFileKind = NLog.Targets.FilePathKind.Relative
			};

			var logFile = new NLog.Targets.FileTarget("logfile")
			{
				Layout = "${date:format=yyyy-MM-dd HH\\:mm\\:ss.fff}|${level:uppercase=true}|${logger:shortName=True}|${message:withexception=true}",
				FileName = "./logging/GenshinScanner.log",
				ArchiveFileName = "logging/archives/GenshinScanner.{####}.log",
				ArchiveNumbering = NLog.Targets.ArchiveNumberingMode.Date,
				ArchiveDateFormat = "yyyyMMddHHmmss",
				MaxArchiveFiles = 4,
				ConcurrentWrites = true,
				KeepFileOpen = true,
				ArchiveOldFileOnStartup = true,
				ArchiveFileKind = NLog.Targets.FilePathKind.Relative
			};

			var logConsole = new NLog.Targets.ConsoleTarget("logconsole")
			{
				Layout = "${date:format=yyyy-MM-dd HH\\:mm\\:ss.fff}|${level:uppercase=true}|${logger:shortName=True}|${message:withexception=true}",
			};

			config.AddRule(LogLevel.Debug, LogLevel.Fatal, logConsole);
			config.AddRule(LogLevel.Debug, LogLevel.Fatal, debugFile);
			config.AddRule(LogLevel.Info, LogLevel.Fatal, logFile);

            LogManager.Configuration = config;
        }

        // ***also dllimport of that function***
        [System.Runtime.InteropServices.DllImport("user32.dll")]
		private static extern bool SetProcessDPIAware();
	}
}