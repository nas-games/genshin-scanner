using Accord.Imaging;
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using static GenshinScanner.Artifact;

namespace GenshinScanner
{
    internal class ArtifactScraper : InventoryScraper
	{
		private static readonly NLog.Logger Logger = NLog.LogManager.GetCurrentClassLogger();
		private string activeSortMethod;

		public ArtifactScraper() 
		{
			inventoryPage = InventoryPage.Artifacts;
            SortByLevel = Properties.Settings.Default.MinimumArtifactLevel > 0;
        }

        public void ScanArtifacts(int count = 0)
		{
			// Get Max artifacts from screen
			int artifactCount = count == 0 ? ScanItemCount() : count;
			int page = 1;
			var (rectangles, cols, rows) = GetPageOfItems(page);
			int fullPage = cols * rows;
			int totalRows = (int)Math.Ceiling(artifactCount / (decimal)cols);
			int cardsQueued = 0;
			int rowsQueued = 0;
			int bottomRefY = (rows > 0 && cols > 0 && rectangles.Count >= rows * cols)
				? rectangles[(rows - 1) * cols].Y
				: 1153;
			double rowPitchPx = (rows > 1 && rectangles.Count >= rows * cols)
				? (rectangles[(rows - 1) * cols].Y - rectangles[0].Y) / (double)(rows - 1)
				: 233.0;
			UserInterface.SetArtifact_Max(artifactCount);

			StopScanning = false;

			Logger.Info("Found {0} for artifact count.", artifactCount);

			ClearFilters();
			activeSortMethod = CurrentSortingMethod();
			Logger.Info("Detected artifact sorting method: {0}", activeSortMethod ?? "unknown");

			//if (SortByLevel)
			//{
			//	Logger.Debug("Sorting by level to optimize total scan time");
			//	// Check if sorted by level
			//	// If not, sort by level
			//	if (CurrentSortingMethod() != "level")
			//	{
			//		Logger.Debug("Not already sorting by level...");
			//		Navigation.SetCursor(
			//			X: (int)(230 / 1280.0 * Navigation.GetWidth()),
			//			Y: (int)(680 / 720.0 * Navigation.GetHeight()));
			//		Navigation.Click();
			//		Navigation.Wait();
			//		Navigation.SetCursor(
			//			X: (int)(250 / 1280.0 * Navigation.GetWidth()),
			//			Y: (int)(615 / 720.0 * Navigation.GetHeight()));
			//		Navigation.Click();
			//		Navigation.Wait();
			//	}
			//	Logger.Debug("Inventory is sorted by level.");
			//}
			//else
			//{
			//	Logger.Debug("Sorting by quality to scan all artifacts matching quality filter.");
			//	// Check if sorted by quality
			//	if (CurrentSortingMethod() != "quality")
			//	{
			//		Logger.Debug("Not already sorting by quality...");
			//		// If not, sort by quality
			//		Navigation.SetCursor(
			//			X: (int)(230 / 1280.0 * Navigation.GetWidth()),
			//			Y: (int)(680 / 720.0 * Navigation.GetHeight()));
			//		Navigation.Click();
			//		Navigation.Wait();
			//		Navigation.SetCursor(
			//			X: (int)(250 / 1280.0 * Navigation.GetWidth()),
			//			Y: (int)(645 / 720.0 * Navigation.GetHeight()));
			//		Navigation.Click();
			//		Navigation.Wait();
			//	}
			//	Logger.Debug("Inventory is sorted by quality");
			//}

			// Go through artifact list
			while (cardsQueued < artifactCount)
			{
				Logger.Debug("Scanning artifact page {0}", page);
				Logger.Debug("Located {0} possible item locations on page.", rectangles.Count);
				if (rows > 0 && cols > 0 && rectangles.Count >= rows * cols)
				{
					Logger.Debug("Artifact page {0} row Ys: [{1}]", page,
						string.Join(", ", Enumerable.Range(0, rows).Select(r => rectangles[r * cols].Y)));
				}

				int cardsRemaining = artifactCount - cardsQueued;
				// Go through each "page" of items and queue. In the event that not a full page of
				// items are scrolled to, offset the index of rectangle to start clicking from
				int startIdx = cardsRemaining < fullPage ? ( rows - ( totalRows - rowsQueued ) ) * cols : 0;
				startIdx = Math.Max(0, Math.Min(startIdx, rectangles.Count));
				if (rectangles.Count == 0 || startIdx >= rectangles.Count)
				{
					Logger.Warn("No clickable artifact rectangles on page {0} (count={1}, startIdx={2}); stopping artifact scan.", page, rectangles.Count, startIdx);
					return;
				}
				for (int i = startIdx; i < rectangles.Count; i++)
				{
					Rectangle item = rectangles[i];
					ClickItemAndWaitForCard(item);

					// Queue card for scanning
					QueueScan(cardsQueued);
					cardsQueued++;
					if (cardsQueued >= artifactCount || StopScanning)
					{
						if (StopScanning) Logger.Info("Stopping artifact scan based on filtering");
						else Logger.Info("Stopping artifact scan based on scans queued ({0} of {1})", cardsQueued, artifactCount);
						return;
					}
				}

				Logger.Debug("Finished queuing page of artifacts. Scrolling...");

				rowsQueued += rows;

				// Page done, now scroll
				// If the number of remaining scans is shorter than a full page then
				// only scroll a few rows
				if (totalRows - rowsQueued <= rows)
				{
					int scrollCount = (int)Math.Round(9.80 * (totalRows - rowsQueued));
					for (int i = 0; i < scrollCount; i++)
					{
						Navigation.sim.Mouse.VerticalScroll(-1);
						Navigation.Wait(8);
					}
					Navigation.SystemWait(Navigation.Speed.Fast);
					++page;
					(rectangles, cols, rows) = GetPageOfItems(page, acceptLess: artifactCount - cardsQueued <= fullPage);
				}
				else
				{
					// Capture thumbnails of bottom row (cols 0 & 1) before scroll to guard against 1-row underscroll
					int prevW = cols >= 2 && rectangles.Count >= cols * rows ? Math.Max(36, (int)(rectangles[0].Width * 0.72)) : 0;
					int prevH = cols >= 2 && rectangles.Count >= cols * rows ? Math.Max(48, (int)(rectangles[0].Height * 0.72)) : 0;
					int innerW = Math.Max(20, prevW - 24);
					int innerH = Math.Max(24, prevH - 48);
					Bitmap prevLastRowCol0 = null;
					Bitmap prevLastRowCol1 = null;
					if (prevW > 0 && rows >= 1 && cols >= 2 && rectangles.Count >= (rows - 1) * cols + 2)
					{
						Rectangle r0 = rectangles[(rows - 1) * cols];
						Rectangle r1 = rectangles[(rows - 1) * cols + 1];
						prevLastRowCol0 = Navigation.CaptureRegion(r0.Center().X - prevW / 2, r0.Center().Y - prevH / 2, prevW, prevH);
						prevLastRowCol1 = Navigation.CaptureRegion(r1.Center().X - prevW / 2, r1.Center().Y - prevH / 2, prevW, prevH);
					}

					// Closed-loop 5-row pitch (~9.80 notches/row = 49 notches/page), tracking unclipped bottom row
					double pxPerNotch = rowPitchPx / 9.80;
					int curBottomY = (rows > 0 && cols > 0 && rectangles.Count >= rows * cols)
						? rectangles[(rows - 1) * cols].Y
						: bottomRefY;
					int driftNotches = pxPerNotch > 1 ? Math.Max(-1, Math.Min(1, (int)Math.Round((curBottomY - bottomRefY) / pxPerNotch))) : 0;
					int scrollCount = (int)Math.Round(rowsQueued * 9.80) - (int)Math.Round((rowsQueued - rows) * 9.80) + driftNotches;
					Logger.Debug("Artifact page {0} scrolling {1} notches (curBottomY={2}, refBottomY={3}, drift={4})", page, scrollCount, curBottomY, bottomRefY, driftNotches);
					for (int i = 0; i < scrollCount; i++)
					{
						Navigation.sim.Mouse.VerticalScroll(-1);
						Navigation.Wait(8);
					}
					Navigation.SystemWait(Navigation.Speed.Fast);
					++page;
					(rectangles, cols, rows) = GetPageOfItems(page, acceptLess: artifactCount - cardsQueued <= fullPage);

					if (prevLastRowCol0 != null && prevLastRowCol1 != null && cols >= 2 && rectangles.Count >= 2)
					{
						using (Bitmap newRowCol0 = Navigation.CaptureRegion(rectangles[0].Center().X - innerW / 2, rectangles[0].Center().Y - innerH / 2, innerW, innerH))
						using (Bitmap newRowCol1 = Navigation.CaptureRegion(rectangles[1].Center().X - innerW / 2, rectangles[1].Center().Y - innerH / 2, innerW, innerH))
						{
							double sim0 = BestShiftedMatch(prevLastRowCol0, newRowCol0);
							double sim1 = BestShiftedMatch(prevLastRowCol1, newRowCol1);
							Logger.Debug("Artifact page {0} repeat-row check: col0={1:P1}, col1={2:P1}", page, sim0, sim1);
							if (sim0 >= 0.85 && sim1 >= 0.85)
							{
								Logger.Warn("Detected repeated bottom row after scroll on artifact page {0} ({1:P1}/{2:P1}); scrolling 1 extra row", page, sim0, sim1);
								for (int i = 0; i < 10; i++)
								{
									Navigation.sim.Mouse.VerticalScroll(-1);
									Navigation.Wait(8);
								}
								Navigation.SystemWait(Navigation.Speed.Fast);
								(rectangles, cols, rows) = GetPageOfItems(page, acceptLess: artifactCount - cardsQueued <= fullPage);
							}
						}
					}
					prevLastRowCol0?.Dispose();
					prevLastRowCol1?.Dispose();
				}
			}
		}

		private static double BestShiftedMatch(Bitmap haystack, Bitmap needle)
		{
			if (haystack == null || needle == null || haystack.Width < needle.Width || haystack.Height < needle.Height)
				return 0.0;

			int maxDx = haystack.Width - needle.Width;
			int maxDy = haystack.Height - needle.Height;
			double best = 0.0;
			for (int dy = 0; dy <= maxDy; dy += 4)
			{
				for (int dx = 0; dx <= maxDx; dx += 4)
				{
					int total = 0;
					int matched = 0;
					for (int y = 0; y < needle.Height; y += 5)
					{
						for (int x = 0; x < needle.Width; x += 5)
						{
							Color ca = haystack.GetPixel(dx + x, dy + y);
							Color cb = needle.GetPixel(x, y);
							total++;
							if (Math.Abs(ca.R - cb.R) <= 18 && Math.Abs(ca.G - cb.G) <= 18 && Math.Abs(ca.B - cb.B) <= 18)
								matched++;
						}
					}
					if (total > 0)
					{
						double ratio = (double)matched / total;
						if (ratio > best) best = ratio;
					}
				}
			}
			return best;
		}

        private void ClearFilters()
        {

            using (var x = Navigation.CaptureRegion(
                x: (int)(0.0757 * Navigation.GetWidth()),
                y: (int)(0.8678 * Navigation.GetHeight()),
                width: (int)(0.2236 * Navigation.GetWidth()),
                height: (int)(0.0367 * Navigation.GetHeight())))
            {
                //Navigation.DisplayBitmap(x);
				var t = GenshinProcesor.AnalyzeText(x).Trim().ToLower();
				if (t != null && t.Contains("filter"))
				{
					Navigation.ClearArtifactFilters();
				}
            }
        }

        public async void QueueScan(int id)
		{
			var card = GetItemCard();
            Bitmap name, gearSlot, mainStat, subStats, level, equipped, locked;
			bool hasElixirBanner = DetectElixirBanner(card, out int yOffset);

			name = GetItemNameBitmap(card);
			locked = yOffset > 0 ? GetShiftedLockedBitmap(card, yOffset) : GetLockedBitmap(card);
			equipped = GetEquippedBitmap(card);
			gearSlot = GetGearSlotBitmap(card);
			mainStat = GetMainStatBitmap(card);
			level = GetLevelBitmap(card, yOffset);
			subStats = GetSubstatsBitmap(card, yOffset);


			//Navigation.DisplayBitmap(name);
			//Navigation.DisplayBitmap(locked);
			//Navigation.DisplayBitmap(equipped);
			//Navigation.DisplayBitmap(mainStat);
			//Navigation.DisplayBitmap(subStats);
			//Navigation.DisplayBitmap(level);

			// Separate to all pieces of artifact and add to pics
			List<Bitmap> artifactImages = new List<Bitmap>
			{
				name, //0
				gearSlot,
				mainStat,
				level,
				subStats,
				equipped, //5
				locked, 
				card
			};

            bool canStopByLevel = string.Equals(activeSortMethod, "level", StringComparison.OrdinalIgnoreCase);
            bool canStopByQuality = string.Equals(activeSortMethod, "quality", StringComparison.OrdinalIgnoreCase);
            int scannedRarity = GetRarity(name);
            int scannedLevel = ScanArtifactLevel(level);
            if (scannedLevel == -1 && IsEnhancementMaterial(card))
            {
                Logger.Info("Stopping artifact scan at item {0}: reached enhancement material.", id);
                StopScanning = true;
                artifactImages.ForEach(i => i.Dispose());
                return;
            }
            bool belowRarity = scannedRarity >= 1 && scannedRarity < Properties.Settings.Default.MinimumArtifactRarity;
            bool belowLevel = scannedLevel < Properties.Settings.Default.MinimumArtifactLevel;
            StopScanning = (SortByLevel && canStopByLevel && belowLevel) || (canStopByQuality && belowRarity);

			if (StopScanning || belowRarity || belowLevel)
            {
				Logger.Debug("Skipping artifact {0}: rarity={1} (min={2}), level={3} (min={4}), elixirBanner={5}, stop={6}",
					id, scannedRarity, Properties.Settings.Default.MinimumArtifactRarity,
					scannedLevel, Properties.Settings.Default.MinimumArtifactLevel, hasElixirBanner, StopScanning);
				artifactImages.ForEach(i => i.Dispose());
				return;
            }
            // Send images to Worker Queue
            ScannerEngine.workerQueue.Enqueue(new OCRImageCollection(artifactImages, "artifact", id));
        }

        private static Bitmap GetShiftedLockedBitmap(Bitmap card, int yOffset)
        {
            int y = Math.Min(Math.Max(0, (int)(card.Height * 0.309) + yOffset), card.Height - 1);
            int h = Math.Min((int)(card.Height * 0.0495), card.Height - y);
            return GenshinProcesor.CopyBitmap(card, new Rectangle(
                x: (int)(card.Width * 0.75),
                y: y,
                width: (int)(card.Width * 0.0955),
                height: h));
        }

        private Bitmap GetSubstatsBitmap(Bitmap card, int yOffset = 0)
        {
            int y = Math.Min(Math.Max(0, (int)(card.Height * 0.3682) + yOffset), card.Height - 1);
            int h = Math.Min((int)(card.Height * 0.1573), card.Height - y);
            return GenshinProcesor.CopyBitmap(card, new Rectangle(
				x:(int)(card.Width * 0.0911),
				y:y,
				width:(int)(card.Width * 0.8097),
				height:h));
        }

        private Bitmap GetMainStatBitmap(Bitmap card)
        {
			return GenshinProcesor.CopyBitmap(card, new Rectangle(
				x: (int)(card.Width * 0.0405),
				y: (int)(card.Height * 0.1477),
				width: (int)(card.Width * 0.4555),
				height: (int)(card.Height * 0.0416)));
        }

        private Bitmap GetLevelBitmap(Bitmap card, int yOffset = 0)
        {
            int y = Math.Min(Math.Max(0, (int)(card.Height * 0.3197) + yOffset), card.Height - 1);
            int h = Math.Min((int)(card.Height * 0.0347), card.Height - y);
            return GenshinProcesor.CopyBitmap(card, new Rectangle(
                x: (int)(card.Width * 0.0506),
                y: y,
                width: (int)(card.Width * 0.1417),
                height: h));
        }

        private Bitmap GetGearSlotBitmap(Bitmap card)
        {
            return GenshinProcesor.CopyBitmap(card, new Rectangle(
                x: (int)(card.Width * 0.0405),
                y: (int)(card.Height * 0.0663),
                width: (int)(card.Width * 0.4757),
                height: (int)(card.Height * 0.0809)));
        }

        public static async Task<Artifact> CatalogueFromBitmapsAsync(List<Bitmap> bm, int id)
		{
			// Init Variables
			string gearSlot = null;
			string mainStat = null;
			string setName = null;
			string equippedCharacter = null;
			List<SubStat> subStats = new List<SubStat>();
			int rarity = 0;
			int level = 0;
			bool _lock = false;
			bool astralMark = false;
			bool elixirCrafted = false;

			if (bm.Count >= 6)
			{
				int a_name = 0; int a_gearSlot = 1; int a_mainStat = 2; int a_level = 3; int a_subStats = 4; int a_equippedCharacter = 5; int a_lock = 6; int a_card = 7;
				// Get Rarity
				rarity = GetRarity(bm[a_name]);

				// Check for equipped color
				bool b_equipped = GenshinProcesor.IsEquippedBanner(bm[a_equippedCharacter]);

				// Check for lock color
				Color lockedColor = Color.FromArgb(255, 70, 80, 100); // Dark area around red lock
				Color lockStatus = bm[a_lock].GetPixel(10, 10);
				_lock = GenshinProcesor.CompareColors(lockedColor, lockStatus);

				// Check GOOD v3 card badges (Astral Mark star & Sanctifying Elixir banner/icon)
				if (bm.Count > a_card && bm[a_card] != null)
				{
					bool hasElixirBanner = DetectElixirBanner(bm[a_card], out int yOffset);
					astralMark = ScanAstralMark(bm[a_card], yOffset);
					elixirCrafted = hasElixirBanner || ScanElixirCrafted(bm[a_card]);
				}

				// Improved Scanning using multi threading
				List<Task> tasks = new List<Task>();

				var taskGear  = Task.Run(() => gearSlot = ScanArtifactGearSlot(bm[a_gearSlot]));
				var taskMain  = taskGear.ContinueWith( (antecedent) => mainStat = ScanArtifactMainStat(bm[a_mainStat], antecedent.Result));
				var taskLevel = Task.Run(() => level = ScanArtifactLevel(bm[a_level]));
				bool elixirFromText = false;
				var taskSubs  = taskLevel.ContinueWith((antecedent) =>
				{
					var (subs, hasElixirText) = ScanArtifactSubStats(bm[a_subStats], antecedent.Result);
					elixirFromText = hasElixirText;
					return subs;
				});
				var taskName = Task.Run(() => setName = ScanArtifactSet(bm[a_name]));

				tasks.Add(taskGear);
				tasks.Add(taskMain);
				tasks.Add(taskLevel);
				tasks.Add(taskSubs);
				tasks.Add(taskName);
				if (b_equipped)
				{
					tasks.Add(Task.Run(() => equippedCharacter = ScanArtifactEquippedCharacter(bm[a_equippedCharacter])));
				}

				await Task.WhenAll(tasks.ToArray());
				subStats = taskSubs.Result;
				elixirCrafted |= elixirFromText;
			}
			return new Artifact(setName, rarity, level, gearSlot, mainStat, subStats, equippedCharacter, id, _lock, astralMark, elixirCrafted);
		}

		private static int GetRarity(Bitmap bm)
		{
			var averageColor = new ImageStatistics(bm);

			Color fiveStar = Color.FromArgb(255, 188, 105, 50);
			Color fourStar = Color.FromArgb(255, 161, 86, 224);
			Color threeStar = Color.FromArgb(255, 81, 127, 203);
			Color twoStar = Color.FromArgb(255, 42, 143, 114);
			Color oneStar = Color.FromArgb(255, 114, 119, 138);

			var colors = new List<Color> { Color.Black, oneStar, twoStar, threeStar, fourStar, fiveStar };

			var c = GenshinProcesor.ClosestColor(colors, averageColor);

			return colors.IndexOf(c);
		}

		public static bool IsEnhancementMaterial(Bitmap card)
		{
			RECT reference = new RECT(new Rectangle(862, 80, 328, 640));
			using (Bitmap nameBitmap = card.Clone(new RECT(
				Left: 0,
				Top: 0,
				Right: card.Width,
				Bottom: (int)( 38.0 / reference.Height * card.Height )), card.PixelFormat))
			{
				string material = ScanEnhancementMaterialName(nameBitmap);
				if (string.IsNullOrWhiteSpace(material))
					return false;
				string lower = material.ToLower();
				return GenshinProcesor.enhancementMaterials.Contains(lower) || lower.Contains("sanctifying");
			}
		}

		private static string ScanEnhancementMaterialName(Bitmap bm)
		{
			using (Bitmap gamma = GenshinProcesor.WithGamma(bm, 0.2, 0.2, 0.2))
			using (Bitmap n = GenshinProcesor.ConvertToGrayscale(gamma))
			{
				GenshinProcesor.SetInvert(n);

				// Analyze
				string name = Regex.Replace(GenshinProcesor.AnalyzeText(n).ToLower(), @"[\W]", string.Empty);
				if (GenshinProcesor.enhancementMaterials.Contains(name) || name.Contains("sanctifying"))
					return name;
				return GenshinProcesor.FindClosestMaterialName(name);
			}
		}

		#region Task Methods

		private static string ScanArtifactGearSlot(Bitmap bm)
		{
			// Process Img
			Bitmap n = GenshinProcesor.ConvertToGrayscale(bm);
			GenshinProcesor.SetContrast(80.0, ref n);
			GenshinProcesor.SetInvert(ref n);

			string gearSlot = GenshinProcesor.AnalyzeText(n).Trim().ToLower();
			gearSlot = Regex.Replace(gearSlot, @"[\W_]", string.Empty);
			gearSlot = GenshinProcesor.FindClosestGearSlot(gearSlot);
			n.Dispose();
			return gearSlot;
		}

		private static string ScanArtifactMainStat(Bitmap bm, string gearSlot)
		{
			switch (gearSlot)
			{
				// Flower of Life. Flat HP
				case "flower":
					return GenshinProcesor.Stats["hp"];

				// Plume of Death. Flat ATK
				case "plume":
					return GenshinProcesor.Stats["atk"];

				// Otherwise it's either sands, goblet or circlet.
				default:
					Bitmap copy = (Bitmap)bm.Clone();
					GenshinProcesor.SetContrast(100.0, ref copy);
					Bitmap n = GenshinProcesor.ConvertToGrayscale(copy);
					
					GenshinProcesor.SetThreshold(135, ref n);
					GenshinProcesor.SetInvert(ref n);

					// Get Main Stat
					string mainStat = GenshinProcesor.AnalyzeText(n).ToLower().Trim();
					

					// Remove anything not a-z as well as removes spaces/underscores
					mainStat = Regex.Replace(mainStat, @"[\W_0-9]", string.Empty);

					mainStat = GenshinProcesor.FindClosestStat(mainStat, 80);

					if (mainStat == "def" || mainStat == "atk" || mainStat == "hp")
					{
						mainStat += "_";
					}
					n.Dispose();
					copy.Dispose();
					return mainStat;
			}
		}

		private static int ScanArtifactLevel(Bitmap bm)
		{
			// Process Img
			Bitmap n = GenshinProcesor.ConvertToGrayscale(bm);
			GenshinProcesor.SetContrast(80.0, ref n);
			GenshinProcesor.SetInvert(ref n);

			// numbersOnly = true => seems to interpret the '+' as a '4'
			string text = GenshinProcesor.AnalyzeText(n, Tesseract.PageSegMode.SingleWord).Trim().ToLower();
			n.Dispose();

			// Get rid of all non digits
			text = Regex.Replace(text, @"[\D]", string.Empty);

			return int.TryParse(text, out int level) ? level : -1;
		}

		private static bool DetectElixirBanner(Bitmap card, out int yOffset)
		{
			// Elixir-crafted cards render a lavender "Sanctifying Elixir Definition" banner below the header,
			// shifting the level badge, lock/star icons, and substats block down by ~3.6% of card height.
			yOffset = 0;
			int startY = (int)(card.Height * 0.28);
			int endY = Math.Min(card.Height, (int)(card.Height * 0.36));
			int[] probeXs = { (int)(card.Width * 0.35), (int)(card.Width * 0.50), (int)(card.Width * 0.65) };

			int bannerRows = 0;
			int lastBannerY = -1;
			lock (card)
			{
				for (int y = startY; y < endY; y++)
				{
					int hits = 0;
					foreach (int x in probeXs)
					{
						Color c = card.GetPixel(x, y);
						if (c.B >= 220 && c.R >= 185 && c.G <= 215 && (c.B - c.G) >= 35)
							hits++;
					}
					if (hits >= 2)
					{
						bannerRows++;
						lastBannerY = y;
					}
				}
			}

			if (bannerRows >= Math.Max(8, (int)(card.Height * 0.025)))
			{
				int rawOffset = lastBannerY - (int)(card.Height * 0.299);
				int minOffset = (int)(card.Height * 0.030);
				int maxOffset = (int)(card.Height * 0.044);
				yOffset = Math.Max(minOffset, Math.Min(maxOffset, rawOffset));
				return true;
			}
			return false;
		}

		private static bool ScanAstralMark(Bitmap card, int yOffset = 0)
		{
			// Star icon sits immediately to the right of the Lock button on the artifact card
			int startX = (int)(card.Width * 0.84);
			int endX = Math.Min(card.Width, (int)(card.Width * 0.96));
			int startY = Math.Min(Math.Max(0, (int)(card.Height * 0.309) + yOffset), card.Height - 1);
			int endY = Math.Min(card.Height, startY + (int)(card.Height * 0.0495));

			int goldPixels = 0;
			lock (card)
			{
				for (int y = startY; y < endY; y++)
				{
					for (int x = startX; x < endX; x++)
					{
						Color c = card.GetPixel(x, y);
						if (c.R >= 210 && c.G >= 165 && c.B <= 145 && (c.R - c.B) >= 70)
						{
							goldPixels++;
							if (goldPixels >= 12) return true;
						}
					}
				}
			}
			return false;
		}

		private static bool ScanElixirCrafted(Bitmap card)
		{
			// Sanctifying Elixir indicator renders vivid magenta/purple markers on the left margin of the substats block
			int startX = (int)(card.Width * 0.04);
			int endX = Math.Min(card.Width, (int)(card.Width * 0.16));
			int startY = (int)(card.Height * 0.35);
			int endY = Math.Min(card.Height, (int)(card.Height * 0.56));

			int elixirPixels = 0;
			lock (card)
			{
				for (int y = startY; y < endY; y++)
				{
					for (int x = startX; x < endX; x++)
					{
						Color c = card.GetPixel(x, y);
						if (c.R >= 160 && c.B >= 180 && c.G <= 145 && (c.B - c.G) >= 45 && (c.R - c.G) >= 35)
						{
							elixirPixels++;
							if (elixirPixels >= 8) return true;
						}
					}
				}
			}
			return false;
		}

		private static (List<SubStat> substats, bool elixirFromText) ScanArtifactSubStats(Bitmap artifactImage, int artifactLevel)
        {
            List<string> lines;
            List<SubStat> substats = new List<SubStat>();
            string text;
            using (Bitmap bm = GenshinProcesor.WithBrightness(artifactImage, -30))
            {
                GenshinProcesor.SetContrast(85, bm);
                using (var n = GenshinProcesor.ConvertToGrayscale(bm))
                {
                    text = GenshinProcesor.AnalyzeText(n, Tesseract.PageSegMode.Auto).ToLower();
                }
            }

			bool elixirFromText = text.Contains("elixir");

			// If artifact is below +4, run a gentle-contrast pass on the raw crop so faint "(unactivated)" text remains legible
			string gentleText = null;
			if (artifactLevel >= 0 && artifactLevel < 4)
			{
				using (Bitmap gentle = (Bitmap)artifactImage.Clone())
				using (var gn = GenshinProcesor.ConvertToGrayscale(gentle))
				{
					gentleText = GenshinProcesor.AnalyzeText(gn, Tesseract.PageSegMode.Auto).ToLower();
				}
			}

            lines = new List<string>(text.Split('\n'));
            lines.RemoveAll(line => string.IsNullOrWhiteSpace(line));

            var index = lines.FindIndex(line => line.Contains(":") || line.Contains("piece") || line.Contains("set") || line.Contains("2-"));
            if (index >= 0)
            {
                lines.RemoveRange(index, lines.Count - index);
            }

            for (int i = 0; i < lines.Count; i++)
            {
                bool isUnactivated = lines[i].Contains("unactiv");
                var cleanRaw = Regex.Replace(lines[i], @"\(?unactiv\w*\)?", string.Empty, RegexOptions.IgnoreCase);
                var line = Regex.Replace(cleanRaw, @"(?:^[^a-zA-Z]*)", string.Empty).Replace(" ", string.Empty);

				if (line.Any(char.IsDigit))
				{
					Logger.Debug("Parsing artifact substat: {0}", line);

					SubStat substat = new SubStat();
					Regex re = new Regex(@"^(.*?)(\d+.*)");
					var result = re.Match(line);
					var stat = Regex.Replace(result.Groups[1].Value, @"[^\w]", string.Empty);
					var value = result.Groups[2].Value;

					bool isPercent = line.Contains("%");
					string name = (isPercent && (stat == "hp" || stat == "atk" || stat == "def")) ? stat + "%" : stat;

					substat.stat = GenshinProcesor.FindClosestStat(name, 80) ?? "";
					if (isPercent && (substat.stat == "hp" || substat.stat == "atk" || substat.stat == "def"))
					{
						substat.stat += "_";
					}

					// Remove any non digits.
					value = Regex.Replace(value, @"[^0-9]", string.Empty);

					// Try to parse number
					if (!decimal.TryParse(value, out substat.value))
					{
						Logger.Debug("Failed to parse stat value from: {0}", line);
						substat.value = -1;
					}

					if (substat.value != -1 && substat.stat.Contains("_"))
					{
						substat.value /= 10;
					}

					if (!isUnactivated && artifactLevel >= 0 && artifactLevel < 4 && substats.Count == 3)
					{
						if (!string.IsNullOrEmpty(gentleText) && gentleText.Contains("unactiv"))
						{
							isUnactivated = true;
						}
						else
						{
							isUnactivated = IsFourthSubstatGreyedOut(artifactImage);
						}
					}
					substat.unactivated = isUnactivated;

					if (string.IsNullOrWhiteSpace(substat.stat) || substat.value == -1)
					{
						Logger.Debug("Failed to parse stat from: {0}", line);
					}

					substats.Insert(substats.Count, substat);
				}
            }
            return (substats, elixirFromText);
        }

		private static bool IsFourthSubstatGreyedOut(Bitmap artifactImage)
		{
			// Compare darkest ink luminance in the 1st substat row vs the 4th substat row
			int minLumaRow0 = GetBandMinLuminance(artifactImage, 0.02, 0.18);
			int minLumaRow3 = GetBandMinLuminance(artifactImage, 0.48, 0.68);
			return minLumaRow0 < 115 && minLumaRow3 > minLumaRow0 + 35 && minLumaRow3 > 125;
		}

		private static int GetBandMinLuminance(Bitmap img, double yStartFrac, double yEndFrac)
		{
			int xStart = (int)(img.Width * 0.05);
			int xEnd = Math.Min(img.Width, (int)(img.Width * 0.80));
			int yStart = Math.Max(0, (int)(img.Height * yStartFrac));
			int yEnd = Math.Min(img.Height, (int)(img.Height * yEndFrac));
			int minLuma = 255;
			for (int y = yStart; y < yEnd; y += 2)
			{
				for (int x = xStart; x < xEnd; x += 2)
				{
					Color c = img.GetPixel(x, y);
					int luma = (int)(0.299 * c.R + 0.587 * c.G + 0.114 * c.B);
					if (luma < minLuma) minLuma = luma;
				}
			}
			return minLuma;
		}

        private static string ScanArtifactEquippedCharacter(Bitmap bm)
		{
			return GenshinProcesor.ScanEquippedCharacterBanner(bm);
		}

		private static string ScanArtifactSet(Bitmap itemName)
        {
            using (Bitmap gamma = GenshinProcesor.WithGamma(itemName, 0.2, 0.2, 0.2))
            using (Bitmap grayscale = GenshinProcesor.ConvertToGrayscale(gamma))
            {
                GenshinProcesor.SetInvert(grayscale);

                var scannedText = GenshinProcesor.AnalyzeText(grayscale, Tesseract.PageSegMode.Auto).ToLower().Replace("\n", " ");
                string text = Regex.Replace(scannedText, @"[\W]", string.Empty);
                return GenshinProcesor.FindClosestArtifactSetFromArtifactName(text);
            }
        }

        #endregion Task Methods
    }
}