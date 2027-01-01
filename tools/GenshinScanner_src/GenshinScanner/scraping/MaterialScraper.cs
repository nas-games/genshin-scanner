using Accord.Imaging;
using Accord.Imaging.Filters;
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Runtime.Serialization;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace GenshinScanner
{
    [Serializable]
	public struct Material : ISerializable
	{
		public string name;
		public int count;

		public Material(string _name, int _count)
		{
			name = _name;
			count = _count;
		}

		public void GetObjectData(SerializationInfo info, StreamingContext context) => info.AddValue(name, count);

		public override int GetHashCode()
		{
			return name.GetHashCode();
		}

		public override bool Equals(object obj)
		{
			return obj is Material material && name == material.name;
		}
	}

	internal class MaterialScraper : InventoryScraper
	{
		private static NLog.Logger Logger = NLog.LogManager.GetCurrentClassLogger();


		public MaterialScraper()
		{
			inventoryPage = InventoryPage.CharacterDevelopmentItems;
		}

		public MaterialScraper(InventoryPage section) : base()
		{
			inventoryPage = section;
		}

		internal void SetInventoryPage(InventoryPage page)
		{
			if (materialPages.Contains(page)) inventoryPage = page;
		}

		public void Scan_Materials(ref Inventory inventory)
		{
			if (!inventory.Materials.Contains(new Material("Mora", 0)))
			{
				int mora = ScanMora(throwOnFailure: true);
				inventory.Materials.Add(new Material("Mora", mora));
			}

			MaterialIconMatcher.EnsureInitialized();
			int scrollCount = 0;
			int iconHits = 0;
			int ocrFallbacks = 0;
			HashSet<string> seenNames = new HashSet<string>(inventory.Materials.Select(m => m.name));
			HashSet<ulong> seenPlateHashes = new HashSet<ulong>();
			object materialsLock = new object();
			List<Task> pendingWorkers = new List<Task>();
			// Option 4: use 6 of the 8 pre-initialized Tesseract engines for parallel OCR
			SemaphoreSlim workerGate = new SemaphoreSlim(6, 6);
			Inventory targetInventory = inventory;

			// Option 2: cache page-1 grid rectangles across pages 2..N-1 (re-detect on LastPage)
			List<Rectangle> cachedRects = null;
			int cachedCols = 0, cachedRows = 0;

			// Option 1 helper: fast 32x8 grayscale perceptual hash of nameplate crop (<1ms)
			ulong ComputeNameplateHash(Bitmap plate)
			{
				ulong hash = 14695981039346656037UL; // FNV-1a offset basis
				using (Bitmap tiny = GenshinProcesor.ResizeImage(plate, 32, 8))
				{
					for (int y = 0; y < tiny.Height; y++)
					{
						for (int x = 0; x < tiny.Width; x++)
						{
							Color c = tiny.GetPixel(x, y);
							byte bucket = (byte)((int)(c.R * 0.299 + c.G * 0.587 + c.B * 0.114) >> 4); // 4-bit quantized
							hash ^= bucket;
							hash *= 1099511628211UL;
						}
					}
				}
				return hash;
			}

			Bitmap CropQuantityFromPage(Bitmap pageBmp, Rectangle rect, int pillTop, int pillBottom)
			{
				int top, bottom;
				if (pillTop > 0 && pillBottom > pillTop)
				{
					top = Math.Max(0, pillTop - 16);
					bottom = Math.Min(pageBmp.Height, pillBottom + 2);
				}
				else
				{
					top = Math.Max(0, (int)(rect.Y + (0.8 * rect.Height)));
					bottom = Math.Min(pageBmp.Height, rect.Bottom + 48);
				}
				int x = Math.Max(0, rect.X);
				int right = Math.Min(pageBmp.Width, rect.Right);
				int cw = Math.Max(1, right - x);
				int ch = Math.Max(1, bottom - top);
				Rectangle crop = new Rectangle(x, top, cw, ch);
				return pageBmp.Clone(crop, pageBmp.PixelFormat);
			}

			Bitmap CaptureNameplateBitmap()
			{
				var refWidth = 1280.0;
				var refHeight = 800.0;
				var width = Navigation.GetWidth();
				var height = Navigation.GetHeight();
				var reference = new Rectangle(872, 80, 327, 37);
				var region = new RECT(
					Left: (int)(reference.Left / refWidth * width),
					Top: (int)(reference.Top / refHeight * height),
					Right: (int)(reference.Right / refWidth * width),
					Bottom: (int)(reference.Bottom / refHeight * height));
				return Navigation.CaptureRegion(region);
			}

			void QueueKnownMaterial(Bitmap qtyBmp, string itemName, Bitmap plateBmp)
			{
				workerGate.Wait();
				Task t = Task.Run(() =>
				{
					try
					{
						int count = ParseQuantityFromBitmap(qtyBmp);
						if (count == 0)
						{
							UserInterface.AddError($"Failed to parse quantity for {itemName}");
							SaveInventoryBitmap(qtyBmp, $"{itemName}_Quantity.png");
						}
						else if (Properties.Settings.Default.LogScreenshots)
						{
							SaveInventoryBitmap(qtyBmp, $"{itemName}_Quantity.png");
						}
						var mat = new Material(itemName, count);
						lock (materialsLock)
						{
							targetInventory.Materials.Add(mat);
						}
						UserInterface.ResetCharacterDisplay();
						if (plateBmp != null)
							UserInterface.SetMaterial(plateBmp, qtyBmp, itemName, count);
					}
					catch (Exception ex)
					{
						Logger.Error(ex, "Error processing material quantity for {0}", itemName);
						UserInterface.AddError($"Failed to parse quantity for {itemName}");
					}
					finally
					{
						qtyBmp.Dispose();
						plateBmp?.Dispose();
						workerGate.Release();
					}
				});
				pendingWorkers.Add(t);
			}

			// Option 1: fully parallel nameplate + quantity worker for fallback cards
			void QueueFallbackCard(Bitmap qtyBmp, Bitmap plateBmp, InventoryPage pageKind)
			{
				workerGate.Wait();
				Task t = Task.Run(() =>
				{
					try
					{
						string itemName = ParseMaterialNameFromBitmap(plateBmp, pageKind);
						if (string.IsNullOrEmpty(itemName)) return;

						lock (materialsLock)
						{
							if (seenNames.Contains(itemName)) return;
							seenNames.Add(itemName);
						}

						int count = ParseQuantityFromBitmap(qtyBmp);
						if (count == 0)
						{
							UserInterface.AddError($"Failed to parse quantity for {itemName}");
							SaveInventoryBitmap(qtyBmp, $"{itemName}_Quantity.png");
						}
						else if (Properties.Settings.Default.LogScreenshots)
						{
							SaveInventoryBitmap(qtyBmp, $"{itemName}_Quantity.png");
						}
						var mat = new Material(itemName, count);
						lock (materialsLock)
						{
							targetInventory.Materials.Add(mat);
						}
						UserInterface.ResetCharacterDisplay();
						UserInterface.SetMaterial(plateBmp, qtyBmp, itemName, count);
					}
					catch (Exception ex)
					{
						Logger.Error(ex, "Error processing fallback material card");
					}
					finally
					{
						qtyBmp.Dispose();
						plateBmp.Dispose();
						workerGate.Release();
					}
				});
				pendingWorkers.Add(t);
			}

			List<Rectangle> rectangles;
			int page = 1;
			InventoryPage currentKind = inventoryPage;

			try
			{
				while (true)
				{
					int rows, cols;
					if (cachedRects == null)
					{
						(rectangles, cols, rows) = GetPageOfItems(page, acceptLess: true);
						cachedRects = rectangles;
						cachedCols = cols;
						cachedRows = rows;
					}
					else
					{
						rectangles = cachedRects;
						cols = cachedCols;
						rows = cachedRows;
					}

					// Remove last row (may be partially clipped/faded before scrolling)
					var r = rectangles.Take(rectangles.Count() - cols).ToList();
					Logger.Debug("Scanning material page {0} ({1} cards, iconMatcher={2})", page, r.Count, MaterialIconMatcher.IsReady);

					// Option 5: capture the entire page ONCE and match icons locally (pill-anchored!)
					using (Bitmap pageBmp = Navigation.CaptureWindow())
					{
						foreach (var rectangle in r)
						{
							int pillTop, pillBottom;
							MaterialIconMatcher.TryFindCreamPill(pageBmp, rectangle, out pillTop, out pillBottom);
							string matchedName = MaterialIconMatcher.MatchCard(pageBmp, rectangle, pillTop, pillBottom);
							if (matchedName != null)
							{
								iconHits++;
								bool isRepeat;
								lock (materialsLock)
								{
									isRepeat = seenNames.Contains(matchedName);
									if (!isRepeat) seenNames.Add(matchedName);
								}
								if (isRepeat)
								{
									Logger.Debug("Repeat material (icon) '{0}' found. Scrolling to end.", matchedName);
									goto LastPage;
								}
								Bitmap qtyBmp = CropQuantityFromPage(pageBmp, rectangle, pillTop, pillBottom);
								QueueKnownMaterial(qtyBmp, matchedName, null);
								continue;
							}

							// Fallback (Option 1 + Option 3): click card, hash nameplate, offload OCR
							ocrFallbacks++;
							ClickItemAndWaitForCard(rectangle);
							Bitmap nameplate = CaptureNameplateBitmap();
							ulong plateHash = ComputeNameplateHash(nameplate);

							bool hashSeen;
							lock (materialsLock)
							{
								hashSeen = seenPlateHashes.Contains(plateHash);
							}

							if (hashSeen)
							{
								string itemName = ParseMaterialNameFromBitmap(nameplate, currentKind);
								bool isRepeat;
								lock (materialsLock)
								{
									isRepeat = !string.IsNullOrEmpty(itemName) && seenNames.Contains(itemName);
								}
								if (isRepeat)
								{
									Logger.Debug("Repeat material (hash+OCR) '{0}' found. Scrolling to end.", itemName);
									nameplate.Dispose();
									goto LastPage;
								}
								if (!string.IsNullOrEmpty(itemName))
								{
									lock (materialsLock) { seenNames.Add(itemName); }
									Bitmap qtyBmp = CropQuantityFromPage(pageBmp, rectangle, pillTop, pillBottom);
									QueueKnownMaterial(qtyBmp, itemName, nameplate);
								}
								else
								{
									nameplate.Dispose();
								}
							}
							else
							{
								lock (materialsLock) { seenPlateHashes.Add(plateHash); }
								Bitmap qtyBmp = CropQuantityFromPage(pageBmp, rectangle, pillTop, pillBottom);
								QueueFallbackCard(qtyBmp, nameplate, currentKind);
							}
						}
					}

					if (r.Count == 0)
					{
						Logger.Warn("No material cards located on page {0}; aborting tab scan.", page);
						return;
					}

					// Drain fallback name-OCR tasks before repeat check on scrolled pages would matter
					Navigation.SetCursor(r.Last().Center().X, r.Last().Center().Y);
					Navigation.Click();
					Navigation.Wait(35);

					Logger.Debug("Finished page {0} of materials. Scrolling...", page);

					// 2560x1600 material card row pitch (~9.67 notches/row): 39, 39, 38 notches for 4-row advance
					int scrollNotches = (int)Math.Floor(9.67 * Math.Max(1, rows - 1)) + (scrollCount % 3 != 2 ? 1 : 0);
					for (int k = 0; k < scrollNotches; k++)
					{
						Navigation.sim.Mouse.VerticalScroll(-1);
						Navigation.Wait(8);
					}
					scrollCount++;
					Navigation.SystemWait(Navigation.Speed.Fast);
					++page;
				}

			LastPage:
				// Ensure any pending fallback nameplate OCR completes before walking LastPage backwards
				if (pendingWorkers.Count > 0)
				{
					Task.WaitAll(pendingWorkers.ToArray());
					pendingWorkers.Clear();
				}

				for (int i = 0; i < 20; i++)
				{
					Navigation.sim.Mouse.VerticalScroll(-1);
					Navigation.SystemWait(Navigation.Speed.InventoryScroll);
				}

				Navigation.Wait(300);

				(rectangles, _, _) = GetPageOfItems(page, acceptLess: true);
				bool passby = true;
				using (Bitmap lastPageBmp = Navigation.CaptureWindow())
				{
					for (int i = rectangles.Count - 1; i >= 0; i--)
					{
						Rectangle rectangle = rectangles[i];
						int pillTop, pillBottom;
						MaterialIconMatcher.TryFindCreamPill(lastPageBmp, rectangle, out pillTop, out pillBottom);
						string itemName = MaterialIconMatcher.MatchCard(lastPageBmp, rectangle, pillTop, pillBottom);
						Bitmap nameplate = null;

						if (itemName != null)
						{
							iconHits++;
						}
						else
						{
							ocrFallbacks++;
							ClickItemAndWaitForCard(rectangle);
							nameplate = CaptureNameplateBitmap();
							itemName = ParseMaterialNameFromBitmap(nameplate, currentKind);
						}

						bool alreadySeen;
						lock (materialsLock)
						{
							alreadySeen = !string.IsNullOrEmpty(itemName) && seenNames.Contains(itemName);
						}

						if (alreadySeen && passby)
						{
							nameplate?.Dispose();
							continue;
						}

						if (!alreadySeen && !string.IsNullOrEmpty(itemName))
						{
							lock (materialsLock) { seenNames.Add(itemName); }
							Bitmap qtyBmp = CropQuantityFromPage(lastPageBmp, rectangle, pillTop, pillBottom);
							QueueKnownMaterial(qtyBmp, itemName, nameplate);
							passby = false;
						}
						else if (alreadySeen)
						{
							Logger.Debug("Last material scanned, {0}.", itemName);
							nameplate?.Dispose();
							break;
						}
						else
						{
							nameplate?.Dispose();
						}
					}
				}
			}
			finally
			{
				if (pendingWorkers.Count > 0)
					Task.WaitAll(pendingWorkers.ToArray());
				workerGate.Dispose();
				Logger.Info("Material scan summary ({0}): iconHits={1}, ocrFallbacks={2}", currentKind, iconHits, ocrFallbacks);
			}
		}

		private int ScanMora(bool throwOnFailure = false)
		{
			var region = new Rectangle(
				x: (int)(125 / 1280.0 * Navigation.GetWidth()),
				y: (int)(740 / 800.0 * Navigation.GetHeight()),
				width: (int)(300 / 1280.0 * Navigation.GetWidth()),
				height: (int)(30 / 800.0 * Navigation.GetHeight()));

			using (var screenshot = Navigation.CaptureRegion(region))
			{
				string mora = ParseMoraFromScreenshot(screenshot);

				if (int.TryParse(mora, out int count))
				{
					UserInterface.ResetCharacterDisplay();
					UserInterface.SetMora(screenshot, count);
                    if (Properties.Settings.Default.LogScreenshots) 
						SaveInventoryBitmap(screenshot, "mora.png");
					return count;
				}

				UserInterface.SetNavigation_Image(screenshot);
				SaveInventoryBitmap(screenshot, "mora.png");
				if (throwOnFailure)
				{
					// Abort early so ScannerEngine retries cleanly instead of scanning the wrong tab
					// or overwriting the existing Mora count with 0.
					throw new FormatException("Unable to parse mora count");
				}
				UserInterface.AddError("Unable to parse mora count");
				return 0;
			}
		}

		public static string ParseMoraFromScreenshot(Bitmap screenshot)
		{
			using (var gray = GenshinProcesor.ConvertToGrayscale(screenshot))
			{
				var invert = (Bitmap)gray.Clone();
				GenshinProcesor.SetInvert(ref invert);
				var input = GenshinProcesor.AnalyzeText(invert).Split(' ').ToList();
				Logger.Debug("Scanned mora input: {0}", input.ToString());
				input.RemoveAll(e => Regex.IsMatch(e.Trim(), @"[^0-9]") || string.IsNullOrWhiteSpace(e.Trim()));
				var mora = input.LastOrDefault();
				Logger.Debug("Parsed mora input: {0}", mora);
				return mora;
			}
		}

		private static string ParseMaterialNameFromBitmap(Bitmap bm, InventoryPage pageKind)
		{
			using (Bitmap gamma = GenshinProcesor.WithGamma(bm, 0.2, 0.2, 0.2))
			using (Bitmap n = GenshinProcesor.ConvertToGrayscale(gamma))
			{
				GenshinProcesor.SetInvert(n);

				string text = GenshinProcesor.AnalyzeText(n, Tesseract.PageSegMode.Auto);
				text = Regex.Replace(text, @"[\W\s]", string.Empty).ToLower();

				if (pageKind == InventoryPage.CharacterDevelopmentItems)
					return GenshinProcesor.FindClosestDevelopmentName(text);

				if (pageKind == InventoryPage.Materials)
					return GenshinProcesor.FindClosestMaterialName(text);

				return null;
			}
		}

		public string ScanMaterialName(out Bitmap nameplate)
		{
			// Grab item name on right
			var refWidth = 1280.0;
			var refHeight = 800.0;

			var width = Navigation.GetWidth();
			var height = Navigation.GetHeight();

			var reference = new Rectangle(872, 80, 327, 37);

			// Nameplate is in the same place in 16:9 and 16:10
			var region= new RECT(
				Left:   (int)( reference.Left   / refWidth  * width),
				Top:    (int)( reference.Top    / refHeight * height),
				Right:  (int)( reference.Right  / refWidth  * width),
				Bottom: (int)( reference.Bottom / refHeight * height));

			using (Bitmap bm = Navigation.CaptureRegion(region))
			{
				nameplate = (Bitmap)bm.Clone();
				return ParseMaterialNameFromBitmap(bm, inventoryPage);
			}
		}

		private static int ParseCleanQuantity(Bitmap bm)
		{
			int w = bm.Width;
			int h = bm.Height;
			int xStart = (int)(w * 0.12);
			int xEnd = (int)(w * 0.88);
			if (xEnd <= xStart + 2 || h < 8) return 0;

			// Scan bottom-up to lock onto ONLY the contiguous bottom cream quantity pill band.
			// Scanning top-down breaks on white/cream items (e.g. Fabric, Flour, Sugar) whose art mimics cream rows.
			int pillStart = -1;
			int pillEnd = -1;
			int lastStarRow = -1;
			int innerW = xEnd - xStart;

			for (int y = h - 1; y >= 0; y--)
			{
				int creamCount = 0;
				int starCount = 0;
				for (int x = xStart; x < xEnd; x++)
				{
					Color c = bm.GetPixel(x, y);
					int maxC = Math.Max(c.R, Math.Max(c.G, c.B));
					int minC = Math.Min(c.R, Math.Min(c.G, c.B));
					int spread = maxC - minC;
					if (c.R > 190 && c.G > 185 && c.B > 175 && spread < 45)
						creamCount++;
					if (c.R - c.B > 55 && c.R > 170)
						starCount++;
				}
				if (creamCount >= innerW * 0.55)
				{
					if (pillEnd == -1) pillEnd = y;
					pillStart = y;
				}
				else if (pillEnd != -1 && (pillEnd - y) >= 8)
				{
					// Crossed into the card art background above the bottom quantity pill.
					break;
				}
				if (starCount >= 3 && y < h * 0.65 && lastStarRow == -1)
					lastStarRow = y;
			}

			int yStart = pillStart >= 0 ? pillStart + 1 : (int)(h * 0.72);
			if (lastStarRow >= 0 && lastStarRow + 2 > yStart)
				yStart = lastStarRow + 2;
			int yEnd = pillEnd >= yStart ? pillEnd : h - 1;

			// Extract dark low-saturation slate digit pixels inside the pill band
			int minX = w, maxX = -1, minY = h, maxY = -1;
			int darkPixels = 0;
			bool[,] isDigit = new bool[w, h];
			for (int y = yStart; y <= yEnd; y++)
			{
				for (int x = xStart; x < xEnd; x++)
				{
					Color c = bm.GetPixel(x, y);
					double lum = c.R * 0.299 + c.G * 0.587 + c.B * 0.114;
					int spread = Math.Max(c.R, Math.Max(c.G, c.B)) - Math.Min(c.R, Math.Min(c.G, c.B));
					if (lum < 145 && spread < 55)
					{
						isDigit[x, y] = true;
						darkPixels++;
						if (x < minX) minX = x;
						if (x > maxX) maxX = x;
						if (y < minY) minY = y;
						if (y > maxY) maxY = y;
					}
				}
			}

			if (darkPixels < 15 || maxX < minX || maxY < minY)
				return 0;

			int cropW = maxX - minX + 1;
			int cropH = maxY - minY + 1;
			int scale = Math.Max(2, (int)Math.Ceiling(48.0 / Math.Max(1, cropH)));
			int pad = 16;

			using (Bitmap clean = new Bitmap(cropW + 2 * 4, cropH + 2 * 4))
			{
				using (Graphics g = Graphics.FromImage(clean))
					g.Clear(Color.White);
				for (int y = minY; y <= maxY; y++)
					for (int x = minX; x <= maxX; x++)
						if (isDigit[x, y])
							clean.SetPixel(x - minX + 4, y - minY + 4, Color.Black);

				using (Bitmap scaled = GenshinProcesor.ResizeImage(clean, clean.Width * scale, clean.Height * scale))
				using (Bitmap padded = new Bitmap(scaled.Width + 2 * pad, scaled.Height + 2 * pad))
				{
					using (Graphics g = Graphics.FromImage(padded))
					{
						g.Clear(Color.White);
						g.DrawImage(scaled, pad, pad);
					}
					// Threshold back to crisp black-on-white after resize
					Bitmap gray = GenshinProcesor.ConvertToGrayscale(padded);
					Bitmap bin = new Threshold(160).Apply(gray);
					gray.Dispose();

					try
					{
						Tesseract.PageSegMode[] modes =
						{
							Tesseract.PageSegMode.SingleWord,
							Tesseract.PageSegMode.SingleChar,
							Tesseract.PageSegMode.SingleLine
						};
						foreach (var mode in modes)
						{
							string raw = GenshinProcesor.AnalyzeText(bin, mode, numbersOnly: true).Trim();
							string digits = Regex.Replace(raw, @"[^0-9]", string.Empty);
							if (int.TryParse(digits, out int val) && val > 0)
								return val;
						}
					}
					finally
					{
						bin.Dispose();
					}
				}
			}
			return 0;
		}

		public static int ScanMaterialCount(Rectangle rectangle, out Bitmap quantity)
		{
			int bottom = Math.Min(Navigation.GetHeight(), rectangle.Bottom + 18);
			var region = new RECT(
				Left: rectangle.X,
				Top: (int)(rectangle.Y + (0.8 * rectangle.Height)), // Only get the bottom of inventory item
				Right: rectangle.Right,
				Bottom: bottom);

			using (Bitmap bm = Navigation.CaptureRegion(region))
			{
				quantity = (Bitmap)bm.Clone();
				return ParseQuantityFromBitmap(bm);
			}
		}

		private static int ParseQuantityFromBitmap(Bitmap bm)
		{
			Dictionary<int, int> counts = new Dictionary<int, int>();

			var rRange = new Accord.IntRange(0, 150);
			var bRange = new Accord.IntRange(0, 150);
			var gRange = new Accord.IntRange(0, 150);

			// Primary pass: isolated black-on-white digit with star & border masking + padding
			int cleanVal = ParseCleanQuantity(bm);
			if (cleanVal > 0)
				return cleanVal;

			for (var scale = 1.0; scale <= 3; scale += 0.5)
			{
				using (Bitmap rescaled = GenshinProcesor.ResizeImage(bm, (int)(bm.Width * scale), (int)(bm.Height * scale)))
				{
					Bitmap copy = (Bitmap)rescaled.Clone();
					GenshinProcesor.FilterColors(ref copy, rRange, bRange, gRange);

					for (int i = 0; i < copy.Width; i++)
						for (int j = 0; j < copy.Height * 0.33; j++)
							copy.SetPixel(i, j, Color.White);

					Bitmap n = GenshinProcesor.ConvertToGrayscale(copy);

					GenshinProcesor.SetInvert(ref n);
					n = new Threshold(50).Apply(n);

					string original = GenshinProcesor.AnalyzeText(n, Tesseract.PageSegMode.SingleWord, numbersOnly: true).Trim();
					if (string.IsNullOrEmpty(original))
						original = GenshinProcesor.AnalyzeText(n, Tesseract.PageSegMode.SingleLine, numbersOnly: true).Trim();

					n.Dispose();
					copy.Dispose();

					if (int.TryParse(original, out int val) && val > 0) return val;

					// Might be worth it to train some more numbers
					var cleaned = original;

					cleaned = cleaned.Replace("M", "111");

					cleaned = Regex.Replace(cleaned, @"[^0-9]", string.Empty);

					int.TryParse(cleaned, out val);

					Logger.Debug($"Scanned: {original} -> Regex: {cleaned} -> Parsed: {val}");

					if (counts.TryGetValue(val, out var counter))
					{
						if (counter >= 3 && val != 0) return val;
						counts[val]++;
					}
					else
					{
						counts.Add(val, 1);
					}
				}
			}

			var nullableMode = SafeExtractMaxCounter(counts);
			if (nullableMode == null)
				return 0;

			var mode = nullableMode.Value;
			if (mode.Key > 0)
				return mode.Key;

			if (counts.Count >= 5)
				return 0;

			counts.Remove(mode.Key);
			return SafeExtractMaxCounter(counts)?.Key ?? 0;
		}

		private static KeyValuePair<int, int>? SafeExtractMaxCounter(Dictionary<int, int> counts)
		{
            return counts.Count == 0 ? null : (KeyValuePair<int, int>?)counts.Aggregate((l, r) => l.Value > r.Value ? l : r);
        }
    }
}