using Accord;
using Accord.Imaging;
using Accord.Imaging.Filters;
using Newtonsoft.Json.Linq;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using Tesseract;

namespace GenshinScanner
{
    public static class GenshinProcesor
	{
		private static readonly NLog.Logger Logger = NLog.LogManager.GetCurrentClassLogger();

		private const int numEngines = 8;

		private static readonly string tesseractDatapath = $".\\tessdata";
		private static readonly string tesseractLanguage = "genshin_fast_09_04_21";

		internal static Dictionary<string, string> Stats = new Dictionary<string, string>
		{
			["hp"] = "hp",
			["hp%"] = "hp_",
			["atk"] = "atk",
			["atk%"] = "atk_",
			["def"] = "def",
			["def%"] = "def_",
			["energyrecharge"] = "enerRech_",
			["elementalmastery"] = "eleMas",
			["healingbonus"] = "heal_",
			["critrate"] = "critRate_",
			["critdmg"] = "critDMG_",
			["physicaldmgbonus"] = "physical_dmg_",
		};

		internal static readonly List<string> gearSlots = new List<string>
		{
			"flower",
			"plume",
			"sands",
			"goblet",
			"circlet",
		};

		private static readonly List<string> elements = new List<string>
		{
			"pyro",
			"hydro",
			"dendro",
			"electro",
			"anemo",
			"cryo",
			"geo",
		};

		internal static readonly HashSet<string> enhancementMaterials = new HashSet<string>
		{
			"enhancementore",
			"fineenhancementore",
			"mysticenhancementore",
			"sanctifyingunction",
			"sanctifyingessence",
		};

		internal static readonly List<string> customNames = new List<string>
		{
			"Traveler",
			"Wanderer"
		};

		internal static ConcurrentBag<TesseractEngine> engines;

		internal static Dictionary<string, string> Weapons, DevItems, Materials, Elements, Foods;

		internal static Dictionary<string, JObject> Characters, Artifacts;

		static GenshinProcesor()
        {
            InitEngines();

			ReloadData();

			Elements = new Dictionary<string, string>();
			foreach (var element in elements)
			{
				Stats.Add($"{element.ToLower()}dmgbonus", $"{element.ToLower()}_dmg_");  // ["anemodmgbonus"] = "anemo_dmg_"
				Elements.Add(element, char.ToUpper(element[0]) + element.Substring(1));
			}

			Logger.Info("Scraper initialized");
        }

		internal static void ReloadData()
        {
			var listManager = new DatabaseManager();

			Characters = listManager.LoadCharacters();
			Artifacts = listManager.LoadArtifacts();
			Weapons = listManager.LoadWeapons();
			DevItems = listManager.LoadDevItems();
			Materials = listManager.LoadMaterials();
			Foods = listManager.LoadFoods();

		}

		internal static void UpdateCharacterName(string target, string name)
        {
			target = target.ConvertToGood().ToLower();
			name = name.ConvertToGood().ToLower();

			if (target == name) return;

			if (Characters.TryGetValue(name, out _))
			{
				Logger.Error("{0} already exists as a character in the game. " +
					"This may wind up confusing Genshin Scanner when connecting items for {1}.", name, target);
			}

            if (Characters.TryGetValue(target, out _))
			{
				Characters[target]["CustomName"] = name;
				Logger.Info("Internally set {0} custom name to {1}", target, Characters[target]["CustomName"]);
			}
			else throw new KeyNotFoundException($"Could not find '{target}' entry in characters.json");
		}

		internal static void AssignTravelerName(string name)
		{
			name = string.IsNullOrWhiteSpace(name) ? CharacterScraper.ScanMainCharacterName() : name.ToLower();
			if (!string.IsNullOrWhiteSpace(name))
			{
				UpdateCharacterName("traveler", name);
				UserInterface.SetMainCharacterName(name);
			}
			else
			{
				UserInterface.AddError("Could not parse Traveler's username");
			}
		}

		#region OCR

		private static void InitEngines()
		{
			engines = new ConcurrentBag<TesseractEngine>();
			try
			{
				for (int i = 0; i < numEngines; i++)
				{
					engines.Add(new TesseractEngine(tesseractDatapath, tesseractLanguage, EngineMode.LstmOnly));
				}
			}
			catch (Exception ex)
			{
				Logger.Error(ex, "Failed to initialize Tesseract engines.");
				throw;
			}
		}

		internal static void RestartEngines()
		{
			
			if (engines is null) engines = new ConcurrentBag<TesseractEngine>();
			lock (engines)
			{
				while (!engines.IsEmpty)
				{
					if (engines.TryTake(out TesseractEngine e))
						e.Dispose();
				}

				for (int i = 0; i < numEngines; i++)
				{
					engines.Add(new TesseractEngine(tesseractDatapath, tesseractLanguage, EngineMode.LstmOnly));
				}
			}
			Logger.Debug("{numEngines} Engines restarted", numEngines);
		}

		/// <summary> Use Tesseract OCR to find words on picture to string </summary>
		internal static string AnalyzeText(Bitmap bitmap, PageSegMode pageMode = PageSegMode.SingleLine, bool numbersOnly = false)
		{
			string text = "";
			TesseractEngine e;
			while (!engines.TryTake(out e)) { Thread.Sleep(10); }

			if (numbersOnly) e.SetVariable("tessedit_char_whitelist", "0123456789");
			try
			{
				using (var page = e.Process(bitmap, pageMode))
				{
					using (var iter = page.GetIterator())
					{
						iter.Begin();
						do
						{
							text += iter.GetText(PageIteratorLevel.TextLine);
						}
						while (iter.Next(PageIteratorLevel.TextLine));
					}
				}
			}
			finally
			{
				if (numbersOnly) e.SetVariable("tessedit_char_whitelist", "");
				engines.Add(e);
			}

			return text;
		}

		#endregion OCR

		#region Check valid parameters

		internal static bool IsValidSetName(string setName)
		{
			if (Artifacts.TryGetValue(setName, out var _) || Artifacts.TryGetValue(setName.ToLower(), out var _)) return true;
			foreach (var artifactSet in Artifacts.Values)
				foreach (var field in artifactSet)
					if (field.ToString() == setName) return true;
                
			return false;
		}

		internal static bool IsValidMaterial(string name)
		{
			return Materials.ContainsValue(name) || Materials.ContainsKey(name.ToLower());
		}

		internal static bool IsValidStat(string stat)
		{
			return Stats.ContainsValue(stat);
		}

		internal static bool IsValidSlot(string gearSlot)
		{
			return gearSlots.Contains(gearSlot);
		}

		internal static bool IsValidCharacter(string character)
		{
			return character.Contains("Traveler") || character == "Wanderer" || Characters.ContainsKey(character.ToLower());
		}

		internal static bool IsValidElement(string element)
		{
			return Elements.ContainsValue(element) || Elements.ContainsKey(element.ToLower());
		}

		internal static bool IsEnhancementMaterial(string material)
		{
			return enhancementMaterials.Contains(material.ToLower()) || Materials.ContainsValue(material) || Materials.ContainsKey(material.ToLower());
		}

		internal static bool IsValidWeapon(string weapon)
		{
			return Weapons.ContainsValue(weapon) || Weapons.ContainsKey(weapon.ToLower());
		}

		#endregion Check valid parameters

		#region Element Searching

		internal static string FindClosestGearSlot(string input)
		{
			foreach (var slot in gearSlots)
			{
				if (input.Contains(slot))
				{
					return slot;
				}
			}
			return input;
		}

		internal static string FindClosestStat(string stat, int minConfidence = 90)
		{
			return FindClosestInDict(source: stat, targets: Stats, minConfidence: minConfidence);
		}

		internal static string FindElementByName(string name, int minConfidence = 90)
		{
			return FindClosestInDict(source: name, targets: Elements, minConfidence: minConfidence);
		}

		internal static string FindClosestWeapon(string name, int maxEdits = 90)
		{
			return FindClosestInDict(source: name, targets: Weapons, minConfidence: maxEdits);
		}

		internal static string FindClosestFood(string name, int minConfidence = 78)
		{
			if (Foods == null || Foods.Count == 0 || string.IsNullOrWhiteSpace(name))
				return "";
			string normalized = name.ToLowerInvariant();
			if (Foods.TryGetValue(normalized, out string exact))
				return exact;
			string matched = FindClosestInDict(source: normalized, targets: Foods, minConfidence: minConfidence);
			return !string.IsNullOrWhiteSpace(matched) && Foods.ContainsValue(matched) ? matched : "";
		}

		internal static string FindClosestSetName(string name, int minConfidence = 90)
		{
			return FindClosestInDict(source: name, targets: Artifacts, minConfidence: minConfidence);
		}
		
		internal static string FindClosestArtifactSetFromArtifactName(string name, int minConfidence = 90)
		{
			if (string.IsNullOrWhiteSpace(name)) return "";
			string closestMatch = null;
			double highestConfidence = 0;


            foreach (var artifactSet in Artifacts)
            {
                string currentSet = artifactSet.Value["GOOD"].ToString();

                foreach (var slot in artifactSet.Value["artifacts"].Values())
                {
                    string artifactName = slot["normalizedName"].ToString();
                    if (artifactName == name) return currentSet;

					double artifactSimilarity = StringSimilarity(name, artifactName);

					if ( artifactSimilarity > minConfidence && artifactSimilarity > highestConfidence)
					{
						highestConfidence = artifactSimilarity;
						closestMatch = currentSet;
					}
				}
			}

			if (!string.IsNullOrWhiteSpace(closestMatch))
			{
				if (highestConfidence < 93.0)
					Logger.Warn("Low-confidence artifact set match: '{0}' -> {1} ({2:F1}%)", name, closestMatch, highestConfidence);
				else
					Logger.Debug("Matched artifact set '{0}' -> {1} ({2:F1}%)", name, closestMatch, highestConfidence);
			}
            return closestMatch;
		}

		internal static string FindClosestCharacterName(string name, int minConfidence = 90)
		{
			var temp = new Dictionary<string, JObject>();
			foreach (var character in Characters)
			{
				if (character.Value.TryGetValue("CustomName", out var CustomName)) temp.Add(((string)CustomName), character.Value);
				else temp.Add(character.Key, character.Value);
			}
			var n = FindClosestInDict(source: name, targets: temp, minConfidence: minConfidence);

            return n;
		}

		internal static string FindClosestDevelopmentName(string name, int minConfidence = 90)
		{
			string value = FindClosestInDict(source: name, targets: DevItems, minConfidence: minConfidence);
			return !string.IsNullOrWhiteSpace(value) ? value : FindClosestInDict(source: name, targets: Materials, minConfidence: minConfidence);
		}

		internal static string FindClosestMaterialName(string name, int minConfidence = 90)
		{
			string value = FindClosestInDict(source: name, targets: Materials, minConfidence: minConfidence);
			return !string.IsNullOrWhiteSpace(value) ? value : FindClosestInDict(source: name, targets: Materials, minConfidence: minConfidence);
		}

		private static string FindClosestInDict(string source, Dictionary<string, string> targets, int minConfidence)
		{
			if (string.IsNullOrWhiteSpace(source)) return "";
			if (targets.TryGetValue(source, out string value)) return value;

			HashSet<string> keys = new HashSet<string>(targets.Keys);

			if (keys.Where(key => key.Contains(source)).Count() == 1) return targets[keys.First(key => key.Contains(source))];

			source = FindClosestInList(source, keys, minConfidence);

			return targets.TryGetValue(source, out value) ? value : source;
		}

		private static string FindClosestInDict(string source, Dictionary<string, JObject> targets, int minConfidence)
		{
			if (string.IsNullOrWhiteSpace(source)) return "";
			if (targets.TryGetValue(source, out JObject value)) return (string)value["GOOD"];

			HashSet<string> keys = new HashSet<string>(targets.Keys);

			if (keys.Where(key => key.Contains(source)).Count() == 1) return (string)targets[keys.First(key => key.Contains(source))]["GOOD"];

			source = FindClosestInList(source, keys, minConfidence);

			return targets.TryGetValue(source, out value) ? (string)value["GOOD"] : source;
		}

		private static string FindClosestInList(string source, HashSet<string> targets, double minConfidence)
		{
			if (targets.Contains(source)) return source;
			if (string.IsNullOrWhiteSpace(source)) return null;

			string mostSimilarString = "";
			double mostSimilarValue = 0;

			foreach (var target in targets)
			{
                double similarityValue = StringSimilarity(source, target);

				if (similarityValue > minConfidence && similarityValue > mostSimilarValue)
				{
					mostSimilarValue = similarityValue;
					mostSimilarString = target;
				}
			}

			if (!string.IsNullOrWhiteSpace(mostSimilarString))
			{
				if (mostSimilarValue < 93.0)
					Logger.Warn("Low-confidence OCR match: '{0}' -> '{1}' ({2:F1}%)", source, mostSimilarString, mostSimilarValue);
				else if (!targets.Contains("critrate"))
					Logger.Debug("Most similar string found for {0} as {1} ({2:F1}%)", source, mostSimilarString, mostSimilarValue);
			}

			return mostSimilarString;
		}

		// Adapted from https://stackoverflow.com/a/9454016/13205651
		private static int CalcDistance_1(string text, string setName, int maxEdits)
		{
			int length1 = text.Length;
			int length2 = setName.Length;

			// Return trivial case - difference in string lengths exceeds threshhold
			if (Math.Abs(length1 - length2) > maxEdits) { return int.MaxValue; }

			// Ensure arrays [i] / length1 use shorter length
			if (length1 > length2)
			{
				Swap(ref setName, ref text);
				Swap(ref length1, ref length2);
			}

			int maxi = length1;
			int maxj = length2;

			int[] dCurrent = new int[maxi + 1];
			int[] dMinus1 = new int[maxi + 1];
			int[] dMinus2 = new int[maxi + 1];
			int[] dSwap;

			for (int i = 0; i <= maxi; i++) { dCurrent[i] = i; }

			int jm1 = 0, im1 = 0, im2 = -1;

			for (int j = 1; j <= maxj; j++)
			{
				// Rotate
				dSwap = dMinus2;
				dMinus2 = dMinus1;
				dMinus1 = dCurrent;
				dCurrent = dSwap;

				// Initialize
				int minDistance = int.MaxValue;
				dCurrent[0] = j;
				im1 = 0;
				im2 = -1;

				for (int i = 1; i <= maxi; i++)
				{
					int cost = text[im1] == setName[jm1] ? 0 : 1;

					int del = dCurrent[im1] + 1;
					int ins = dMinus1[i] + 1;
					int sub = dMinus1[im1] + cost;

					//Fastest execution for min value of 3 integers
					int min = (del > ins) ? (ins > sub ? sub : ins) : (del > sub ? sub : del);

					if (i > 1 && j > 1 && text[im2] == setName[jm1] && text[im1] == setName[j - 2])
						min = Math.Min(min, dMinus2[im2] + cost);

					dCurrent[i] = min;
					if (min < minDistance) { minDistance = min; }
					im1++;
					im2++;
				}
				jm1++;
				if (minDistance > maxEdits) { return int.MaxValue; }
			}

			int result = dCurrent[maxi];
			return ( result > maxEdits ) ? int.MaxValue : result;

			void Swap<T>(ref T arg1, ref T arg2)
			{
                (arg2, arg1) = (arg1, arg2);
            }
        }

		private static int LevenshteinDistance(string s1, string s2)
		{
            int m = s1.Length;
            int n = s2.Length;
            int[,] dp = new int[m + 1, n + 1];

            for (int i = 0; i <= m; i++)
            {
                for (int j = 0; j <= n; j++)
                {
                    if (i == 0)
                    {
                        dp[i, j] = j;
                    }
                    else if (j == 0)
                    {
                        dp[i, j] = i;
                    }
                    else if (s1[i - 1] == s2[j - 1])
                    {
                        dp[i, j] = dp[i - 1, j - 1];
                    }
                    else
                    {
                        dp[i, j] = 1 + Math.Min(Math.Min(dp[i - 1, j], dp[i, j - 1]), dp[i - 1, j - 1]);
                    }
                }
            }

            return dp[m, n];
        }

        private static double StringSimilarity(string s1, string s2)
        {
            int distance = LevenshteinDistance(s1, s2);
            int maxLength = Math.Max(s1.Length, s2.Length);
            double similarity = 1.0 - (distance / (double)maxLength);
            return similarity * 100.0;
        }

        #endregion Element Searching


        internal static void FindDelay(List<Rectangle> rectangles)
		{
			Navigation.SetDelay(180);
			int delayOffset = 20;
			bool bStoppedOnce = false;
			Bitmap card1; Bitmap card2; Bitmap card3;
			Rectangle item1 = rectangles[0];

			RECT reference = new RECT(new Rectangle(862, 80, 327, 640));
			int width = Navigation.GetWidth();
			int height = Navigation.GetHeight();

			int left = (int)Math.Round(reference.Left / 1280.0 * width, MidpointRounding.AwayFromZero);
			int top = (int)Math.Round(reference.Top / 800.0 * height, MidpointRounding.AwayFromZero);
			int right = (int)Math.Round(reference.Right / 1280.0 * width, MidpointRounding.AwayFromZero);
			int bottom = (int)Math.Round(reference.Bottom / 800.0 * height, MidpointRounding.AwayFromZero);

			card1 = Navigation.CaptureRegion(new RECT(left, top, right, bottom));

			do
			{
				if (bStoppedOnce)
					delayOffset = 10;

				// Do mouse movement to first and second UI element in Inventory
				Navigation.SetCursor(item1.Center().X, item1.Center().Y);
				Navigation.Click();
				Navigation.Wait(((int)Navigation.GetDelay()) - delayOffset);

				Rectangle item2 = rectangles[1];
				Navigation.SetCursor(item2.Center().X, item2.Center().Y);
				Navigation.Click();
				Navigation.Wait(((int)Navigation.GetDelay()) - delayOffset);

				// Take image after second click
				card2 = Navigation.CaptureRegion(new RECT(left, top, right, bottom));

				Rectangle item3 = rectangles[2];
				Navigation.SetCursor(item3.Center().X, item3.Center().Y);
				Navigation.Click();
				Navigation.Wait(((int)Navigation.GetDelay()) - delayOffset);

				// Take image after third click
				card3 = Navigation.CaptureRegion(new RECT(left, top, right, bottom));

				// logic for continuing to run
				if (!CompareBitmapsFast(card1, card2) && !CompareBitmapsFast(card2, card3))
				{
					Navigation.SetDelay(Navigation.GetDelay() - delayOffset);
					//Navigation.SystemRandomWait();

					Navigation.SetCursor(item1.Center().X, item1.Center().Y);
					Navigation.Click();
					//Navigation.SystemRandomWait();
				}
				else
				{
					if (bStoppedOnce)
					{
                    }
                    bStoppedOnce = true;
				}
			} while (!bStoppedOnce && ( Navigation.GetDelay() - delayOffset > 0 ));

			// delay of compare function
			Navigation.SetDelay(Navigation.GetDelay() + 7);
			Debug.WriteLine($"Delay found:  {Navigation.GetDelay()}");
			card1.Dispose(); card2.Dispose();

			// set back to first element
			Navigation.SystemWait(Navigation.Speed.Slowest);
			Navigation.SetCursor(item1.Center().X, item1.Center().Y);
			Navigation.Click();
			Navigation.SystemWait(Navigation.Speed.Slower);
		}

        #region Image Operations

        internal static Bitmap ResizeImage(System.Drawing.Image image, int width, int height)
		{
			var destRect = new Rectangle(0, 0, width, height);
			var destImage = new Bitmap(width, height);

			destImage.SetResolution(image.HorizontalResolution, image.VerticalResolution);

			using (var graphics = Graphics.FromImage(destImage))
			{
				graphics.CompositingMode = CompositingMode.SourceCopy;
				graphics.CompositingQuality = CompositingQuality.HighQuality;
				graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
				graphics.SmoothingMode = SmoothingMode.HighQuality;
				graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;

				using (var wrapMode = new ImageAttributes())
				{
					wrapMode.SetWrapMode(WrapMode.TileFlipXY);
					graphics.DrawImage(image, destRect, 0, 0, image.Width, image.Height, GraphicsUnit.Pixel, wrapMode);
				}
			}

			return destImage;
		}

		internal static Bitmap ResizeImage(Bitmap image, Size tSize)
		{
			int targetWidth = (int)Math.Round((double)image.Width * (tSize.Height / tSize.Width));
			int targetHeight = (int)Math.Round((double)image.Height * (tSize.Height / tSize.Width));
			using (var reSized = new Bitmap(targetWidth, targetHeight))
			using (var g = Graphics.FromImage(reSized))
			{
				g.DrawImage(image, 0,0, targetWidth, targetHeight);
				return (Bitmap)reSized.Clone();
			}
		}

		internal static Bitmap ScaleImage(System.Drawing.Image image, double factor)
		{
			return ResizeImage(image, (int)( image.Width * factor ), (int)( image.Height * factor ));
		}

		internal static bool CompareColors(Color a, Color b)
		{
			int[] diff = new int[3];
			diff[0] = Math.Abs(a.R - b.R);
			diff[1] = Math.Abs(a.G - b.G);
			diff[2] = Math.Abs(a.B - b.B);

			return diff[0] < 10 && diff[1] < 10 && diff[2] < 10;
		}

		/// <summary>
		/// Detects the locked padlock button robustly across resolutions (dark slate rounded square + coral/red padlock),
		/// avoiding single-pixel corner checks that miss on rounded borders or slight weapon/artifact layout shifts.
		/// </summary>
		internal static bool IsLockIconActive(Bitmap lockCrop, Bitmap card = null)
		{
			if (lockCrop != null && lockCrop.Width >= 8 && lockCrop.Height >= 8)
			{
				int mx = Math.Max(1, (int)(lockCrop.Width * 0.12));
				int my = Math.Max(1, (int)(lockCrop.Height * 0.12));
				int total = 0;
				int darkSlate = 0;
				int redGlyph = 0;
				for (int y = my; y < lockCrop.Height - my; y++)
				{
					for (int x = mx; x < lockCrop.Width - mx; x++)
					{
						Color c = lockCrop.GetPixel(x, y);
						total++;
						bool isDarkSlate = Math.Abs(c.R - 70) <= 28 && Math.Abs(c.G - 80) <= 28 && Math.Abs(c.B - 100) <= 30;
						bool isRedPadlock = c.R >= 150 && (c.R - c.G) >= 35 && (c.R - c.B) >= 35;
						if (isDarkSlate) darkSlate++;
						else if (isRedPadlock) redGlyph++;
					}
				}
				if (total > 0)
				{
					if (darkSlate >= total * 0.18) return true;
					if (redGlyph >= 12 && darkSlate >= total * 0.06) return true;
				}
			}

			// Fallback: scan the weapon/artifact lock-button row on the full card in case the button shifted horizontally.
			if (card != null && card.Width >= 100 && card.Height >= 100)
			{
				int x0 = (int)(card.Width * 0.72);
				int x1 = Math.Min(card.Width - 1, (int)(card.Width * 0.96));
				int y0 = (int)(card.Height * 0.300);
				int y1 = Math.Min(card.Height - 1, (int)(card.Height * 0.370));
				int step = card.Width >= 500 ? 2 : 1;
				int darkSlate = 0;
				int redGlyph = 0;
				for (int y = y0; y <= y1; y += step)
				{
					for (int x = x0; x <= x1; x += step)
					{
						Color c = card.GetPixel(x, y);
						if (Math.Abs(c.R - 70) <= 28 && Math.Abs(c.G - 80) <= 28 && Math.Abs(c.B - 100) <= 30)
						{
							darkSlate++;
						}
						else if (c.R >= 150 && (c.R - c.G) >= 35 && (c.R - c.B) >= 35)
						{
							redGlyph++;
						}
					}
				}
				int minDark = step == 2 ? 40 : 120;
				int minRed = step == 2 ? 6 : 20;
				if (darkSlate >= minDark && redGlyph >= minRed) return true;
			}

			return false;
		}

		internal static bool IsEquippedBanner(Bitmap equippedCrop)
		{
			Color equippedColor = Color.FromArgb(255, 255, 231, 187);
			int[] sampleX = { 15, 25, 45 };
			int y = Math.Min(5, equippedCrop.Height - 1);
			foreach (int sx in sampleX)
			{
				if (sx >= equippedCrop.Width) continue;
				Color c = equippedCrop.GetPixel(sx, y);
				if (Math.Abs(equippedColor.R - c.R) < 22
					&& Math.Abs(equippedColor.G - c.G) < 22
					&& Math.Abs(equippedColor.B - c.B) < 22)
				{
					return true;
				}
			}
			return false;
		}

		/// <summary>
		/// Extracts the equipped character name from a weapon or artifact's Equipped banner crop.
		/// Crops outer margins and applies thresholding so border noise does not hallucinate trailing tokens.
		/// </summary>
		internal static string ScanEquippedCharacterBanner(Bitmap bm)
		{
			if (bm == null) return null;

			Bitmap source = bm;
			Bitmap cropped = null;
			if (bm.Width > 24 && bm.Height > 24)
			{
				cropped = bm.Clone(new Rectangle(8, 8, bm.Width - 16, bm.Height - 16), bm.PixelFormat);
				source = cropped;
			}

			string extractedString;
			Bitmap gray = ConvertToGrayscale(source);
			try
			{
				SetThreshold(150, ref gray);
				extractedString = AnalyzeText(gray).ToLower().Trim();
			}
			finally
			{
				gray?.Dispose();
				cropped?.Dispose();
			}

			if (!string.IsNullOrWhiteSpace(extractedString) && extractedString.Contains("equipped"))
			{
				string rawName = extractedString.Contains(":")
					? extractedString.Split(new[] { ':' }, 2)[1]
					: extractedString.Substring(extractedString.IndexOf("equipped", StringComparison.Ordinal) + "equipped".Length);

				string normalized = Regex.Replace(rawName, @"[\W]", string.Empty);
				return FindClosestCharacterName(normalized);
			}
			return null;
		}

		internal static Color ClosestColor(List<Color> colors, ImageStatistics color)
		{
			var c2 = Color.FromArgb((int)color.Red.Mean, (int)color.Green.Mean, (int)color.Blue.Mean);
			var diff = colors.Select(x => new { Value = x, Diff = GetColorDifference(x, c2) }).ToList();

			foreach (var c in colors)
            {
                if (CompareColors(c, c2)) return c;
            }

            return diff.Find(x=> x.Diff == diff.Min(y=>y.Diff)).Value;
		}

        private static int GetColorDifference(Color c, Color c2)
        {
			int r = c.R - c2.R, g = c.G - c2.G, b = c.B - c2.B;
			return r*r + g*g + b*b;
		}

        internal static Bitmap ConvertToGrayscale(Bitmap bitmap)
		{
			return new Grayscale(0.2125, 0.7154, 0.0721).Apply(bitmap);
		}

		internal static void SetContrast(double contrast, ref Bitmap bitmap)
		{
			SetContrast(contrast, bitmap);
		}

		internal static void SetContrast(double contrast, Bitmap bitmap)
		{
			new ContrastCorrection((int)contrast).ApplyInPlace(bitmap);
		}

		internal static void SetGamma(double red, double green, double blue, ref Bitmap bitmap)
		{
			bitmap = WithGamma(bitmap, red, green, blue);
		}

		internal static Bitmap WithGamma(Bitmap source, double red, double green, double blue)
		{
			byte[] redGamma = CreateGammaArray(red);
			byte[] greenGamma = CreateGammaArray(green);
			byte[] blueGamma = CreateGammaArray(blue);
			return ApplyRgbLut(source, redGamma, greenGamma, blueGamma);
		}

		private static byte[] CreateGammaArray(double color)
		{
			byte[] gammaArray = new byte[256];
			for (int i = 0; i < 256; ++i)
			{
				gammaArray[i] = (byte)Math.Min(255,
		(int)( ( 255.0 * Math.Pow(i / 255.0, 1.0 / color) ) + 0.5 ));
			}
			return gammaArray;
		}

		internal static void SetInvert(ref Bitmap bitmap)
		{
			SetInvert(bitmap);
		}

		internal static void SetInvert(Bitmap bitmap)
		{
			new Invert().ApplyInPlace(bitmap);
		}

		internal static void SetColor(string colorFilterType, ref Bitmap bitmap)
		{
			Bitmap temp = bitmap;
			Bitmap bmap = (Bitmap)temp.Clone();
			Color c;
			for (int i = 0; i < bmap.Width; i++)
			{
				for (int j = 0; j < bmap.Height; j++)
				{
					c = bmap.GetPixel(i, j);
					int nPixelR = 0;
					int nPixelG = 0;
					int nPixelB = 0;
					if (colorFilterType == "red")
					{
						nPixelR = c.R;
						nPixelG = c.G - 255;
						nPixelB = c.B - 255;
					}
					else if (colorFilterType == "green")
					{
						nPixelR = c.R - 255;
						nPixelG = c.G;
						nPixelB = c.B - 255;
					}
					else if (colorFilterType == "blue")
					{
						nPixelR = c.R - 255;
						nPixelG = c.G - 255;
						nPixelB = c.B;
					}
					nPixelR = Math.Max(nPixelR, 0);
					nPixelR = Math.Min(255, nPixelR);

					nPixelG = Math.Max(nPixelG, 0);
					nPixelG = Math.Min(255, nPixelG);

					nPixelB = Math.Max(nPixelB, 0);
					nPixelB = Math.Min(255, nPixelB);

					bmap.SetPixel(i, j, Color.FromArgb((byte)nPixelR,
					  (byte)nPixelG, (byte)nPixelB));
				}
			}
			bitmap = (Bitmap)bmap.Clone();
		}

		internal static void SetBrightness(int brightness, ref Bitmap bitmap)
		{
			bitmap = WithBrightness(bitmap, brightness);
		}

		internal static Bitmap WithBrightness(Bitmap source, int brightness)
		{
			if (brightness < -255) brightness = -255;
			if (brightness > 255) brightness = 255;

			byte[] lut = new byte[256];
			for (int i = 0; i < 256; i++)
			{
				int v = i + brightness;
				if (v < 0) v = 1;
				else if (v > 255) v = 255;
				lut[i] = (byte)v;
			}
			return ApplyRgbLut(source, lut, lut, lut);
		}

		private static Bitmap ApplyRgbLut(Bitmap source, byte[] redLut, byte[] greenLut, byte[] blueLut)
		{
			var rect = new Rectangle(0, 0, source.Width, source.Height);
			PixelFormat targetFormat = source.PixelFormat == PixelFormat.Format32bppArgb || source.PixelFormat == PixelFormat.Format32bppRgb
				? source.PixelFormat
				: PixelFormat.Format24bppRgb;

			Bitmap dest = new Bitmap(source.Width, source.Height, targetFormat);
			if (source.PixelFormat != targetFormat)
			{
				using (Graphics g = Graphics.FromImage(dest))
				{
					g.DrawImage(source, rect);
				}
			}
			else
			{
				BitmapData srcData = source.LockBits(rect, ImageLockMode.ReadOnly, targetFormat);
				BitmapData dstData = dest.LockBits(rect, ImageLockMode.WriteOnly, targetFormat);
				try
				{
					int bytes = Math.Abs(srcData.Stride) * source.Height;
					byte[] buffer = new byte[bytes];
					Marshal.Copy(srcData.Scan0, buffer, 0, bytes);
					Marshal.Copy(buffer, 0, dstData.Scan0, bytes);
				}
				finally
				{
					source.UnlockBits(srcData);
					dest.UnlockBits(dstData);
				}
			}

			int bpp = System.Drawing.Image.GetPixelFormatSize(targetFormat) / 8;
			BitmapData data = dest.LockBits(rect, ImageLockMode.ReadWrite, targetFormat);
			try
			{
				int stride = Math.Abs(data.Stride);
				int bytes = stride * dest.Height;
				byte[] buffer = new byte[bytes];
				Marshal.Copy(data.Scan0, buffer, 0, bytes);

				for (int y = 0; y < dest.Height; y++)
				{
					int rowOffset = y * stride;
					for (int x = 0; x < dest.Width; x++)
					{
						int idx = rowOffset + x * bpp;
						buffer[idx] = blueLut[buffer[idx]];
						buffer[idx + 1] = greenLut[buffer[idx + 1]];
						buffer[idx + 2] = redLut[buffer[idx + 2]];
					}
				}

				Marshal.Copy(buffer, 0, data.Scan0, bytes);
			}
			finally
			{
				dest.UnlockBits(data);
			}
			return dest;
		}

		internal static void SetThreshold(int threshold, ref Bitmap bitmap)
		{
			SetThreshold(threshold, bitmap);
		}

		internal static void SetThreshold(int threshold, Bitmap bitmap)
		{
			new Threshold(threshold).ApplyInPlace(bitmap);
		}

		internal static void FilterColors(ref Bitmap bm, IntRange red, IntRange green, IntRange blue)
		{
			ColorFiltering colorFilter = new ColorFiltering
			{
				Red = red,
				Green = green,
				Blue = blue,
				FillColor = new RGB(255,255,255)
			};
			colorFilter.ApplyInPlace(bm);
		}

		internal static bool CompareBitmapsFast(Bitmap bmp1, Bitmap bmp2)
		{
			if (bmp1 == null || bmp2 == null)
				return false;
			if (object.Equals(bmp1, bmp2))
				return true;
			if (!bmp1.Size.Equals(bmp2.Size) || !bmp1.PixelFormat.Equals(bmp2.PixelFormat))
				return false;

			int bytes = bmp1.Width * bmp1.Height * (System.Drawing.Image.GetPixelFormatSize(bmp1.PixelFormat) / 8);

			bool result = true;
			byte[] b1bytes = new byte[bytes];
			byte[] b2bytes = new byte[bytes];

			BitmapData bitmapData1 = bmp1.LockBits(new Rectangle(0, 0, bmp1.Width, bmp1.Height), ImageLockMode.ReadOnly, bmp1.PixelFormat);
			BitmapData bitmapData2 = bmp2.LockBits(new Rectangle(0, 0, bmp2.Width, bmp2.Height), ImageLockMode.ReadOnly, bmp2.PixelFormat);

			Marshal.Copy(bitmapData1.Scan0, b1bytes, 0, bytes);
			Marshal.Copy(bitmapData2.Scan0, b2bytes, 0, bytes);

			for (int n = 0; n <= bytes - 1; n++)
			{
				if (b1bytes[n] != b2bytes[n])
				{
					result = false;
					break;
				}
			}

			bmp1.UnlockBits(bitmapData1);
			bmp2.UnlockBits(bitmapData2);

			return result;
		}

		internal static Bitmap PreProcessImage(Bitmap image)
		{
			using (var edges = new KirschEdgeDetector().Apply(image)) // Algorithm to find edges. Really good but can take ~1s
			using (var grayscale = ConvertToGrayscale(edges))
			{
				return new Threshold(70).Apply(grayscale);
			}
		}

		internal static Bitmap CopyBitmap(Bitmap source, Rectangle region)
		{
			ClipToSource(source, ref region);
            return source.Clone(region, source.PixelFormat);

			void ClipToSource(Bitmap s, ref Rectangle r)
			{
				if (r.X + r.Width > source.Width) { r.Width = s.Width - r.X; }
				if (r.Y + r.Height > source.Height) { r.Height = s.Height - r.Y; }
			}
        }

		#endregion Image Operations

		internal static string ConvertToGood(this string text)
		{
            text = text.ToLower();
            var pascal = CultureInfo.GetCultureInfo("en-US").TextInfo.ToTitleCase(text);
            return Regex.Replace(pascal, @"[\W]", string.Empty);
        }

        internal static bool CharacterMatchesElement(string name, string element)
        {
            return !string.IsNullOrWhiteSpace(name.ToLower()) && GetCharactersElements(name.ToLower()).Contains(element.ToLower());
        }

        internal static List<string> GetCharactersElements(string name)
		{
            if (string.IsNullOrWhiteSpace(name.ToLower()))
            {
                return new List<string>();
            }
            else
            {
                if (Characters.TryGetValue(name.ToLower(), out var data))
                {
                    return data["Element"].ToObject<List<string>>();
                }
                else
                {
                    return null;
                }
            }
        }
    }
}