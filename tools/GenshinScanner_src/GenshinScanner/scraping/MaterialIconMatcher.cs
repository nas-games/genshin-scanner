using Newtonsoft.Json.Linq;
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

namespace GenshinScanner
{
	/// <summary>
	/// Fast masked-RGBA icon template matcher for Material and Character Development Item cards.
	/// Matches opaque icon foreground pixels against cached local UI_ItemIcon PNGs with strict
	/// ZNCC + MAE + runner-up margin gates so ambiguous or unknown icons safely fall back to OCR.
	/// </summary>
	internal static class MaterialIconMatcher
	{
		private static readonly NLog.Logger Logger = NLog.LogManager.GetCurrentClassLogger();

		private const int TemplateSize = 32;
		private const float MinZncc = 0.88f;
		private const float MaxMae = 22.0f;
		private const float MinMargin = 0.08f;
		// High-margin secondary gate for slightly dimmed/scaled cards that still have unmistakable identity
		private const float HighMarginMinZncc = 0.80f;
		private const float HighMarginMaxMae = 25.0f;
		private const float HighMarginMinMargin = 0.14f;

		private struct IconTemplate
		{
			public string GoodKey;
			public int[] MaskIdx;      // Pixel indices (0..1023) where alpha > 200
			public float[] Rgb;        // Flat [r0,g0,b0, r1,g1,b1, ...] for masked pixels
			public float[] Centered;   // Unit-normalized zero-mean RGB vector for ZNCC
		}

		private static readonly object InitLock = new object();
		private static bool initialized;
		private static IconTemplate[] templates = new IconTemplate[0];

		public static bool IsReady
		{
			get
			{
				EnsureInitialized();
				return templates.Length > 0;
			}
		}

		public static int TemplateCount
		{
			get
			{
				EnsureInitialized();
				return templates.Length;
			}
		}

		public static void EnsureInitialized()
		{
			if (initialized) return;
			lock (InitLock)
			{
				if (initialized) return;
				initialized = true;
				try
				{
					LoadTemplates();
				}
				catch (Exception ex)
				{
					Logger.Warn(ex, "MaterialIconMatcher initialization failed; falling back to OCR clicking.");
					templates = new IconTemplate[0];
				}
			}
		}

		private static void LoadTemplates()
		{
			string baseDir = AppDomain.CurrentDomain.BaseDirectory;
			string[] refCandidates =
			{
				Path.GetFullPath(Path.Combine(baseDir, "..", "..", "data", "ref", "materials.ref.json")),
				Path.GetFullPath(Path.Combine(Environment.CurrentDirectory, "..", "..", "data", "ref", "materials.ref.json")),
				Path.GetFullPath(Path.Combine(Environment.CurrentDirectory, "data", "ref", "materials.ref.json")),
			};
			string[] iconDirCandidates =
			{
				Path.GetFullPath(Path.Combine(baseDir, "..", "..", "docs", "assets", "icons")),
				Path.GetFullPath(Path.Combine(Environment.CurrentDirectory, "..", "..", "docs", "assets", "icons")),
				Path.GetFullPath(Path.Combine(Environment.CurrentDirectory, "docs", "assets", "icons")),
			};

			string refPath = refCandidates.FirstOrDefault(File.Exists);
			string iconsDir = iconDirCandidates.FirstOrDefault(Directory.Exists);
			if (refPath == null || iconsDir == null)
			{
				Logger.Debug("Material icon assets not found (ref={0}, icons={1}); click-OCR fallback active.", refPath ?? "null", iconsDir ?? "null");
				return;
			}

			JObject refObj = JObject.Parse(File.ReadAllText(refPath));
			var loaded = new List<IconTemplate>(refObj.Count);

			foreach (var prop in refObj.Properties())
			{
				string goodKey = prop.Name;
				string iconUrl = prop.Value?["icon_url"]?.ToString();
				if (string.IsNullOrEmpty(iconUrl)) continue;
				string fileName = iconUrl.Substring(iconUrl.LastIndexOf('/') + 1);
				if (string.IsNullOrEmpty(fileName)) continue;
				string iconPath = Path.Combine(iconsDir, fileName);
				if (!File.Exists(iconPath)) continue;

				// Only keep keys known to GenshinProcesor's material lookup
				if (!GenshinProcesor.IsValidMaterial(goodKey)) continue;

				try
				{
					using (Bitmap src = new Bitmap(iconPath))
					using (Bitmap resized = new Bitmap(TemplateSize, TemplateSize, PixelFormat.Format32bppArgb))
					{
						using (Graphics g = Graphics.FromImage(resized))
						{
							g.InterpolationMode = InterpolationMode.Bilinear;
							g.PixelOffsetMode = PixelOffsetMode.Half;
							g.Clear(Color.Transparent);
							g.DrawImage(src, 0, 0, TemplateSize, TemplateSize);
						}

						var maskList = new List<int>(TemplateSize * TemplateSize);
						var rgbList = new List<float>(TemplateSize * TemplateSize * 3);

						var bd = resized.LockBits(new Rectangle(0, 0, TemplateSize, TemplateSize), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
						try
						{
							byte[] buf = new byte[bd.Stride * TemplateSize];
							Marshal.Copy(bd.Scan0, buf, 0, buf.Length);
							for (int y = 0; y < TemplateSize; y++)
							{
								int row = y * bd.Stride;
								for (int x = 0; x < TemplateSize; x++)
								{
									int o = row + x * 4;
									byte a = buf[o + 3];
									if (a > 200)
									{
										maskList.Add(y * TemplateSize + x);
										rgbList.Add(buf[o + 2]); // R
										rgbList.Add(buf[o + 1]); // G
										rgbList.Add(buf[o + 0]); // B
									}
								}
							}
						}
						finally
						{
							resized.UnlockBits(bd);
						}

						if (maskList.Count < 40) continue;

						float[] rgb = rgbList.ToArray();
						float mean = 0f;
						for (int i = 0; i < rgb.Length; i++) mean += rgb[i];
						mean /= rgb.Length;

						float sumSq = 0f;
						float[] centered = new float[rgb.Length];
						for (int i = 0; i < rgb.Length; i++)
						{
							float d = rgb[i] - mean;
							centered[i] = d;
							sumSq += d * d;
						}
						float norm = (float)Math.Sqrt(sumSq);
						if (norm < 1e-3f) continue;
						float invNorm = 1.0f / norm;
						for (int i = 0; i < centered.Length; i++) centered[i] *= invNorm;

						loaded.Add(new IconTemplate
						{
							GoodKey = goodKey,
							MaskIdx = maskList.ToArray(),
							Rgb = rgb,
							Centered = centered,
						});
					}
				}
				catch (Exception ex)
				{
					Logger.Debug(ex, "Skipping unreadable icon {0}", iconPath);
				}
			}

			templates = loaded.ToArray();
			Logger.Info("MaterialIconMatcher loaded {0} local icon templates from {1}", templates.Length, iconsDir);
		}

		/// <summary>
		/// Locates the exact cream quantity pill band (pillTop..pillBottom) below a card's icon area.
		/// Works regardless of GetPageOfItems Y-offset or scroll drift.
		/// </summary>
		public static bool TryFindCreamPill(Bitmap pageBitmap, Rectangle cardRect, out int pillTop, out int pillBottom)
		{
			pillTop = -1;
			pillBottom = -1;
			if (pageBitmap == null) return false;

			int x0 = Math.Max(0, cardRect.X + 8);
			int x1 = Math.Min(pageBitmap.Width, cardRect.Right - 8);
			int y0 = Math.Max(0, (int)(cardRect.Y + 0.65 * cardRect.Height));
			int y1 = Math.Min(pageBitmap.Height, cardRect.Bottom + 65);
			int innerW = x1 - x0;
			if (innerW < 20 || y1 <= y0 + 10) return false;

			int scanH = y1 - y0;
			var bd = pageBitmap.LockBits(new Rectangle(x0, y0, innerW, scanH), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
			try
			{
				byte[] buf = new byte[bd.Stride * scanH];
				Marshal.Copy(bd.Scan0, buf, 0, buf.Length);
				int creamRows = 0;
				int threshold = (int)(innerW * 0.45);
				for (int y = 0; y < scanH; y++)
				{
					int row = y * bd.Stride;
					int count = 0;
					for (int x = 0; x < innerW; x++)
					{
						int o = row + x * 3;
						int b = buf[o];
						int g = buf[o + 1];
						int r = buf[o + 2];
						int maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
						int minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
						if (r > 205 && g > 200 && b > 190 && (maxC - minC) < 40)
							count++;
					}
					if (count >= threshold)
					{
						if (pillTop == -1) pillTop = y0 + y;
						pillBottom = y0 + y;
						creamRows++;
					}
					else if (pillTop != -1 && creamRows >= 15)
					{
						// Stop at the first dark gap after the cream pill ends (prevents bleeding into next row)
						break;
					}
				}
				return pillTop != -1 && creamRows >= 10;
			}
			finally
			{
				pageBitmap.UnlockBits(bd);
			}
		}

		/// <summary>
		/// Attempts to match a card's icon region directly from a full-page screenshot.
		/// Anchors the icon square directly above the detected cream pill so GetPageOfItems Y-offsets never matter.
		/// Returns null if confidence or margin over runner-up is below strict zero-risk thresholds.
		/// </summary>
		public static string MatchCard(Bitmap pageBitmap, Rectangle cardRect)
		{
			int pillTop = -1, pillBottom = -1;
			TryFindCreamPill(pageBitmap, cardRect, out pillTop, out pillBottom);
			return MatchCard(pageBitmap, cardRect, pillTop, pillBottom);
		}

		public static string MatchCard(Bitmap pageBitmap, Rectangle cardRect, int pillTop, int pillBottom)
		{
			EnsureInitialized();
			if (templates.Length == 0 || pageBitmap == null) return null;

			int iw = (int)Math.Round(0.947 * cardRect.Width);
			int dx = (int)Math.Round(0.024 * cardRect.Width);
			int sx = cardRect.X + dx;
			int syBase = pillTop > 0
				? pillTop - (int)Math.Round(0.970 * cardRect.Width)
				: cardRect.Y + (int)Math.Round(0.174 * cardRect.Height);

			// Try normal position first, then slight upward shift for selected/rescaled cards
			int[] offsets = { syBase, syBase - 3, syBase - 6 };
			string lastBestKey = null;
			float lastBestZncc = 0f, lastBestMae = 999f, lastMargin = 0f;

			foreach (int sy in offsets)
			{
				if (iw < 24 || sx < 0 || sy < 0 || sx + iw > pageBitmap.Width || sy + iw > pageBitmap.Height)
					continue;

				float[] cropRgb = new float[TemplateSize * TemplateSize * 3];
				using (Bitmap thumb = new Bitmap(TemplateSize, TemplateSize, PixelFormat.Format24bppRgb))
				{
					using (Graphics g = Graphics.FromImage(thumb))
					{
						g.InterpolationMode = InterpolationMode.HighQualityBilinear;
						g.PixelOffsetMode = PixelOffsetMode.Half;
						g.DrawImage(pageBitmap, new Rectangle(0, 0, TemplateSize, TemplateSize), new Rectangle(sx, sy, iw, iw), GraphicsUnit.Pixel);
					}

					var bd = thumb.LockBits(new Rectangle(0, 0, TemplateSize, TemplateSize), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
					try
					{
						byte[] buf = new byte[bd.Stride * TemplateSize];
						Marshal.Copy(bd.Scan0, buf, 0, buf.Length);
						for (int y = 0; y < TemplateSize; y++)
						{
							int row = y * bd.Stride;
							for (int x = 0; x < TemplateSize; x++)
							{
								int o = row + x * 3;
								int p = (y * TemplateSize + x) * 3;
								cropRgb[p] = buf[o + 2];     // R
								cropRgb[p + 1] = buf[o + 1]; // G
								cropRgb[p + 2] = buf[o + 0]; // B
							}
						}
					}
					finally
					{
						thumb.UnlockBits(bd);
					}
				}

				float bestCombined = float.MinValue;
				float secondCombined = float.MinValue;
				float bestZncc = 0f;
				float bestMae = float.MaxValue;
				string bestKey = null;

				for (int t = 0; t < templates.Length; t++)
				{
					ref IconTemplate tpl = ref templates[t];
					int[] m = tpl.MaskIdx;
					float[] tRgb = tpl.Rgb;
					float[] tCent = tpl.Centered;
					int n = m.Length;
					int n3 = n * 3;

					float sum = 0f;
					for (int i = 0; i < n; i++)
					{
						int p = m[i] * 3;
						sum += cropRgb[p] + cropRgb[p + 1] + cropRgb[p + 2];
					}
					float mean = sum / n3;

					float dot = 0f;
					float sumSq = 0f;
					float absErr = 0f;
					for (int i = 0; i < n; i++)
					{
						int p = m[i] * 3;
						int q = i * 3;
						float r = cropRgb[p];
						float g = cropRgb[p + 1];
						float b = cropRgb[p + 2];

						float dr = r - mean;
						float dg = g - mean;
						float db = b - mean;

						sumSq += dr * dr + dg * dg + db * db;
						dot += dr * tCent[q] + dg * tCent[q + 1] + db * tCent[q + 2];
						absErr += Math.Abs(r - tRgb[q]) + Math.Abs(g - tRgb[q + 1]) + Math.Abs(b - tRgb[q + 2]);
					}

					float norm = (float)Math.Sqrt(sumSq);
					if (norm < 1e-3f) continue;
					float zncc = dot / norm;
					float mae = absErr / n3;
					float combined = zncc - mae * 0.003f;

					if (combined > bestCombined)
					{
						secondCombined = bestCombined;
						bestCombined = combined;
						bestZncc = zncc;
						bestMae = mae;
						bestKey = tpl.GoodKey;
					}
					else if (combined > secondCombined)
					{
						secondCombined = combined;
					}
				}

				float margin = bestCombined - secondCombined;
				bool strongHit = bestZncc >= MinZncc && bestMae <= MaxMae && margin >= MinMargin;
				bool highMarginHit = bestZncc >= HighMarginMinZncc && bestMae <= HighMarginMaxMae && margin >= HighMarginMinMargin;
				if (bestKey != null && (strongHit || highMarginHit))
					return bestKey;

				if (bestZncc > lastBestZncc)
				{
					lastBestKey = bestKey;
					lastBestZncc = bestZncc;
					lastBestMae = bestMae;
					lastMargin = margin;
				}
			}

			Logger.Debug("Icon match fallback at ({0},{1},pill={2}..{3}): best={4} zncc={5:F3} mae={6:F1} margin={7:F3}",
				cardRect.X, cardRect.Y, pillTop, pillBottom, lastBestKey ?? "none", lastBestZncc, lastBestMae, lastMargin);
			return null;
		}
	}
}
