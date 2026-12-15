using Accord.Imaging;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;

namespace GenshinScanner
{
    public static class CharacterScraper
	{
		private static NLog.Logger Logger = NLog.LogManager.GetCurrentClassLogger();

		internal static List<string> RawTargetCharacters { get; set; }

		internal static bool PartyOnly { get; set; }

		internal static bool HasTargetFilter => (RawTargetCharacters != null && RawTargetCharacters.Count > 0) || PartyOnly;

		private static HashSet<string> ResolveTargetCharacterKeys()
		{
			var keys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
			if (RawTargetCharacters == null) return keys;

			foreach (string raw in RawTargetCharacters)
			{
				if (string.IsNullOrWhiteSpace(raw)) continue;
				string normalized = Regex.Replace(raw.Trim(), @"[\W]", string.Empty).ToLowerInvariant();
				if (string.IsNullOrWhiteSpace(normalized)) continue;

				if (normalized == "traveler" || normalized.StartsWith("traveler"))
				{
					keys.Add("Traveler");
					continue;
				}

				string resolved = GenshinProcesor.FindClosestCharacterName(normalized);
				keys.Add(!string.IsNullOrWhiteSpace(resolved) ? resolved : raw.Trim());
			}
			return keys;
		}

		private static bool IsTargetedCharacter(string goodName, HashSet<string> targetKeys)
		{
			if (string.IsNullOrWhiteSpace(goodName) || targetKeys == null || targetKeys.Count == 0)
				return true;
			if (targetKeys.Contains(goodName))
				return true;
			return targetKeys.Contains("Traveler") && goodName.StartsWith("Traveler", StringComparison.OrdinalIgnoreCase);
		}

		public static void ScanCharacters(ref List<Character> Characters)
		{
			int viewed = 0;
			int partySlotsVisited = 0;
			int minCharLevel = (int)Properties.Settings.Default.MinimumCharacterLevel;
			HashSet<string> targetKeys = ResolveTargetCharacterKeys();
			bool hasTargets = targetKeys.Count > 0;
			HashSet<string> matchedTargets = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
			string first = null;
			HashSet<string> scanned = new HashSet<string>();
			var slotIndices = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

			if (PartyOnly)
			{
				Logger.Info("Party-only character scan active (top 4 slots)");
			}
			if (hasTargets)
			{
				Logger.Info("Targeted character scan active for: {0}", string.Join(", ", targetKeys));
			}

			UserInterface.ResetCharacterDisplay();

			while (true)
			{
				var character = ScanCharacter(first, minCharLevel, targetKeys, viewed, out bool skipped, out bool belowMinLevel, out bool notTargeted);
				if (skipped)
				{
					++partySlotsVisited;
					if (PartyOnly && partySlotsVisited >= 4)
					{
						Logger.Info("Checked top 4 active party slots; stopping early.");
						break;
					}
					Navigation.SelectNextCharacter();
					UserInterface.ResetCharacterDisplay();
					if (++viewed > 3 && Characters.Count < 1 && first == null) break;
					continue;
				}
				if (first != null && character.NameGOOD == first) break;
				if (first == null && !string.IsNullOrWhiteSpace(character.NameGOOD))
				{
					first = character.NameGOOD;
				}
				if (belowMinLevel)
				{
					// Top 4 slots may hold out-of-order party members; once past slot 4, list is level-descending
					if (viewed >= 4)
					{
						Logger.Info("Stopping character scan at {0} (level {1} < minimum {2})", character.NameGOOD, character.Level, minCharLevel);
						break;
					}
					Logger.Info("Skipping {0} (level {1} < minimum {2})", character.NameGOOD, character.Level, minCharLevel);
					++partySlotsVisited;
					if (PartyOnly && partySlotsVisited >= 4)
					{
						Logger.Info("Checked top 4 active party slots; stopping early.");
						break;
					}
					Navigation.SelectNextCharacter();
					UserInterface.ResetCharacterDisplay();
					++viewed;
					continue;
				}
				if (notTargeted)
				{
					++partySlotsVisited;
					if (PartyOnly && partySlotsVisited >= 4)
					{
						Logger.Info("Checked top 4 active party slots; stopping early.");
						break;
					}
					Navigation.SelectNextCharacter();
					UserInterface.ResetCharacterDisplay();
					++viewed;
					continue;
				}
				if (character.IsValid())
				{
                    if (!scanned.Contains(character.NameGOOD))
					{
						scanned.Add(character.NameGOOD);
						slotIndices[character.NameGOOD] = viewed;
						Characters.Add(character);
						UserInterface.IncrementCharacterCount();
						Logger.Info("Scanned {0} successfully", character.NameGOOD);
						if (hasTargets)
						{
							string matchedKey = character.NameGOOD.StartsWith("Traveler", StringComparison.OrdinalIgnoreCase) && targetKeys.Contains("Traveler")
								? "Traveler"
								: character.NameGOOD;
							matchedTargets.Add(matchedKey);
							if (matchedTargets.Count >= targetKeys.Count)
							{
								Logger.Info("All {0} targeted character(s) scanned; stopping early.", matchedTargets.Count);
								break;
							}
						}
					}
					else
                    {
						Logger.Info("Prevented {0} duplicate scan", character.NameGOOD);
                    }
				}
                else
				{
					string error = "";
					if (!character.HasValidName()) error += "Invalid character name\n";
					if (!character.HasValidLevel()) error += "Invalid level\n";
					if (!character.HasValidElement()) error += "Invalid element\n";
					if (!character.HasValidConstellation()) error += "Invalid constellation\n";
					if (!character.HasValidTalents()) error += "Invalid talents\n";
					UserInterface.AddError($"Failed to scan character {character.NameGOOD ?? "unknown"}: {error.Trim()}");
					UserInterface.AddFailedItem("character", character.NameGOOD ?? "unknown", error.Trim(), Path.GetFullPath("./logging/characters/"));
					Logger.Error("Failed to scan character\n" + error + character);
				}

				++partySlotsVisited;
				if (PartyOnly && partySlotsVisited >= 4)
				{
					Logger.Info("Checked top 4 active party slots; stopping early.");
					break;
				}

				Navigation.SelectNextCharacter();
				UserInterface.ResetCharacterDisplay();

				if (++viewed > 3 && Characters.Count < 1) break;
			}

			// Childe passive buff fix (safe for partial / targeted scans with fewer than 4 characters)
			Character tartaglia = Characters.FirstOrDefault(c => string.Equals(c.NameGOOD, "Tartaglia", StringComparison.OrdinalIgnoreCase));
			if (tartaglia != null && tartaglia.Ascension >= 4 && slotIndices.TryGetValue(tartaglia.NameGOOD, out int childeSlot))
			{
				Logger.Info("Ascension 4+ Tartaglia found at slot {0}.", childeSlot);
				if (childeSlot < 4)
				{
					foreach (Character c in Characters)
					{
						if (slotIndices.TryGetValue(c.NameGOOD, out int slot) && slot < 4 && c.Talents != null && c.Talents.ContainsKey("auto"))
						{
							c.Talents["auto"] = Math.Max(1, c.Talents["auto"] - 1);
							Logger.Info("Applied Tartaglia auto attack fix to {0} at slot {1}.", c.NameGOOD, slot);
						}
					}
				}
				else if (tartaglia.Talents != null && tartaglia.Talents.ContainsKey("auto"))
				{
					tartaglia.Talents["auto"] = Math.Max(1, tartaglia.Talents["auto"] - 1);
					Logger.Info("Applied Tartaglia auto attack fix to self only.");
				}
			}
		}

		private static Character ScanCharacter(string firstCharacter, int minCharacterLevel, HashSet<string> targetKeys, int viewedSlot, out bool skipped, out bool belowMinLevel, out bool notTargeted)
		{
			skipped = false;
			belowMinLevel = false;
			notTargeted = false;
			var character = new Character();
			Navigation.SelectCharacterAttributes();
			string name = null;
			string element = null;

			// Scan the Name and element of Character. Attempt 75 times max.
			ScanNameAndElement(ref name, ref element, out skipped);

			if (skipped)
			{
				return character;
			}

			if (string.IsNullOrWhiteSpace(name))
			{
				if (string.IsNullOrWhiteSpace(name)) UserInterface.AddError("Could not determine character's name");
				if (string.IsNullOrWhiteSpace(element)) UserInterface.AddError("Could not determine character's element");
				return character;
			}

			character.NameGOOD = name;
			character.Element = element;

			// Check if character was first scanned
			if (character.NameGOOD != firstCharacter)
			{
				bool hasTargets = targetKeys != null && targetKeys.Count > 0;
				bool isTarget = !hasTargets || IsTargetedCharacter(character.NameGOOD, targetKeys);

				// In active party slots (< 4), belowMinLevel does not stop the scan, so skip level OCR for non-targeted characters
				if (!isTarget && viewedSlot < 4)
				{
					notTargeted = true;
					return character;
				}

				bool ascended = false;
				// Scan Level and ascension
				int level = ScanLevel(ref ascended);
				if (level == -1)
				{
					UserInterface.AddError($"Could not determine {character.NameGOOD}'s level. Setting to 1.");
					level = 1;
					ascended = false;
				}
				character.Level = level;
				character.Ascended = ascended;

				Logger.Info("{0} Level: {1}", character.NameGOOD, character.Level);
				Logger.Info("{0} Ascended: {1}", character.NameGOOD, character.Ascended);

				if (character.Level < minCharacterLevel)
				{
					belowMinLevel = true;
					return character;
				}

				if (!isTarget)
				{
					notTargeted = true;
					return character;
				}

				// Scan Experience
				//experience = ScanExperience();
				//Navigation.SystemRandomWait(Navigation.Speed.Normal);

				// Scan Constellation
				Navigation.SelectCharacterConstellation();
				character.Constellation = ScanConstellations(character);
				Logger.Info("{0} Constellation: {1}", character.NameGOOD, character.Constellation);
				Navigation.SystemWait(Navigation.Speed.Normal);

				// Scan Talents
				Navigation.SelectCharacterTalents();
				character.Talents = ScanTalents(character);
				Logger.Info("{0} Talents: {1}", character.NameGOOD, "{" + string.Join(", ", character.Talents.Select(kv => kv.Key + "=" + kv.Value).ToArray()) + "}");
				Navigation.SystemWait(Navigation.Speed.Normal);

				// Scale down talents due to constellations (supports auto, skill, and burst in ConstellationOrder)
				if (character.Constellation >= 3)
				{
					if (GenshinProcesor.Characters.ContainsKey(name.ToLower()))
					{
						var constOrder = character.NameGOOD.Contains("Traveler")
							? GenshinProcesor.Characters[name.ToLower()]["ConstellationOrder"][character.Element.ToLower()]
							: GenshinProcesor.Characters[name.ToLower()]["ConstellationOrder"];

						string talentAtConst3 = (string)constOrder[0];
						string talentAtConst5 = (string)constOrder[1];

						if (!string.IsNullOrWhiteSpace(talentAtConst3) && character.Talents.ContainsKey(talentAtConst3))
						{
							Logger.Info("{0} constellation 3+, adjusting scanned {1} level", character.NameGOOD, talentAtConst3);
							character.Talents[talentAtConst3] -= 3;
						}

						if (character.Constellation >= 5 && !string.IsNullOrWhiteSpace(talentAtConst5) && character.Talents.ContainsKey(talentAtConst5))
						{
							Logger.Info("{0} constellation 5+, adjusting scanned {1} level", character.NameGOOD, talentAtConst5);
							character.Talents[talentAtConst5] -= 3;
						}
					}
					else
						return character;
				}


				return character;
			}
			Logger.Info("Repeat character {0} detected. Finishing character scan...", name);
			return character;
		}

		public static string ScanMainCharacterName()
		{
			var xReference = 1280.0;
			var yReference = 800.0;

			RECT region = new RECT(
				Left:   (int)(185 / xReference * Navigation.GetWidth()),
				Top:    (int)(26  / yReference * Navigation.GetHeight()),
				Right:  (int)(460 / xReference * Navigation.GetWidth()),
				Bottom: (int)(60  / yReference * Navigation.GetHeight()));

			using (Bitmap rawName = Navigation.CaptureRegion(region))
			using (Bitmap nameBitmap = GenshinProcesor.WithGamma(rawName, 0.2, 0.2, 0.2))
			using (Bitmap inverted = (Bitmap)nameBitmap.Clone())
			{
				GenshinProcesor.SetInvert(inverted);
				using (Bitmap n = GenshinProcesor.ConvertToGrayscale(inverted))
				{
					UserInterface.SetNavigation_Image(nameBitmap);

					string text = GenshinProcesor.AnalyzeText(n).Trim();
					if (text != "")
					{
						// Only keep a-Z and 0-9
						text = Regex.Replace(text, @"[\W_]", string.Empty).ToLower();

						// Only keep text up until first space
						text = Regex.Replace(text, @"\s+\w*", string.Empty);
					}
					else
					{
						UserInterface.AddError(text);
					}
					return text;
				}
			}
		}

		private static void ScanNameAndElement(ref string name, ref string element, out bool skipped)
		{
			skipped = false;
			int attempts = 0;
			int maxAttempts = 75;
			int unmappedReads = 0;
			double yRef = 800.0;
			Rectangle region = new RECT(
				Left:   (int)( 85  / 1280.0 * Navigation.GetWidth() ),
				Top:    (int)( 10  / yRef   * Navigation.GetHeight() ),
				Right:  (int)( 305 / 1280.0 * Navigation.GetWidth() ),
				Bottom: (int)( 55  / yRef   * Navigation.GetHeight() ));

			do
			{
				Navigation.SystemWait(Navigation.Speed.Fast);
				using (Bitmap bm = Navigation.CaptureRegion(region))
				using (Bitmap preprocessed = (attempts % 2 == 0)
					? ExtractGoldTextMask(bm)
					: ConvertThresholdInverted(bm, 110))
				using (Bitmap n = GenshinProcesor.ResizeImage(preprocessed, preprocessed.Width * 2, preprocessed.Height * 2))
				{
					string block = GenshinProcesor.AnalyzeText(n, Tesseract.PageSegMode.Auto).ToLower().Trim();
					string line = GenshinProcesor.AnalyzeText(n, Tesseract.PageSegMode.SingleLine).ToLower().Trim();

					// Characters with wrapped names will not have a slash
					string nameAndElement = line.Contains("/") ? line : block;

					if (nameAndElement.Contains("/"))
					{
						var split = nameAndElement.Split('/');

						// Search for element and character name in block

						// Long name characters might look like
						// <Element>   <First Name>
						// /           <Last Name>
						element = !split[0].Contains(" ") ? GenshinProcesor.FindElementByName(split[0].Trim()) : GenshinProcesor.FindElementByName(split[0].Split(' ')[0].Trim());

						// Find character based on string after /
						// Long name characters might search by their last name only but it'll still work.
						string rawName = Regex.Replace(split[1], @"[\W]", string.Empty);
						name = GenshinProcesor.FindClosestCharacterName(rawName);

						if (!string.IsNullOrWhiteSpace(element) && string.IsNullOrWhiteSpace(name))
						{
							unmappedReads++;
							if (unmappedReads >= 8)
							{
								Logger.Info("Skipping unrecognized character '{0}' ({1})", split[1].Trim(), element);
								name = null;
								element = null;
								skipped = true;
								return;
							}
						}
						else
						{
							unmappedReads = 0;
						}

						if (!GenshinProcesor.CharacterMatchesElement(name, element)) { name = ""; element = ""; }
                    }

					if (!string.IsNullOrWhiteSpace(name) && !string.IsNullOrWhiteSpace(element))
					{
						Logger.Debug("Scanned character name as {0} with element {1}", name, element);
                        UserInterface.SetCharacter_NameAndElement(bm, name, element);
						return;
					}
					else
                    {
                        Logger.Debug("Could not parse character name/element (Atempt {0}/{1}). Retrying...", attempts+1, maxAttempts);
                        if (Properties.Settings.Default.LogScreenshots)
                        {
                            bm.Save($"./logging/characters/{bm.GetHashCode()}.png");
                        }
                    }
				}
				attempts++;
				Navigation.SystemWait(Navigation.Speed.Fast);
			} while ( attempts < maxAttempts );
			name = null;
			element = null;
		}

		private static Bitmap ExtractGoldTextMask(Bitmap bm)
		{
			Bitmap mask = new Bitmap(bm.Width, bm.Height, System.Drawing.Imaging.PixelFormat.Format24bppRgb);
			for (int y = 0; y < bm.Height; y++)
			{
				for (int x = 0; x < bm.Width; x++)
				{
					Color c = bm.GetPixel(x, y);
					bool isGoldText = c.R >= 150 && c.G >= 130 && (c.R - c.B) >= 20;
					mask.SetPixel(x, y, isGoldText ? Color.Black : Color.White);
				}
			}
			return mask;
		}

		private static Bitmap ConvertThresholdInverted(Bitmap bm, int threshold)
		{
			Bitmap n = GenshinProcesor.ConvertToGrayscale(bm);
			GenshinProcesor.SetThreshold(threshold, ref n);
			GenshinProcesor.SetInvert(ref n);
			return n;
		}

		private static int ScanLevel(ref bool ascended)
		{
            int attempt = 0;

            var xRef = 1280.0;
			var yRef = 800.0;

			Rectangle region =  new RECT(
				Left:   (int)( 960  / xRef * Navigation.GetWidth() ),
				Top:    (int)( 135  / yRef * Navigation.GetHeight() ),
				Right:  (int)( 1125 / xRef * Navigation.GetWidth() ),
				Bottom: (int)( 163  / yRef * Navigation.GetHeight() ));

			do
			{
				using (Bitmap rawBm = Navigation.CaptureRegion(region))
				using (Bitmap bm = GenshinProcesor.ResizeImage(rawBm, rawBm.Width * 2, rawBm.Height * 2))
				using (Bitmap n = GenshinProcesor.ConvertToGrayscale(bm))
				{
					GenshinProcesor.SetInvert(n);
					if (attempt % 2 == 1)
					{
						GenshinProcesor.SetContrast(50.0, n);
					}
					else if (attempt % 3 == 2)
					{
						GenshinProcesor.SetThreshold(140, n);
					}

					string rawText = GenshinProcesor.AnalyzeText(n).Trim();
					Logger.Debug("Scanned character level as {0}", rawText);

					int lvlIdx = rawText.IndexOf("level", StringComparison.OrdinalIgnoreCase);
					string text = lvlIdx >= 0 ? rawText.Substring(lvlIdx) : rawText;
					text = Regex.Replace(text, @"(?![0-9/]).", string.Empty);
					Logger.Debug("Filtered scanned text to {0}", text);
					if (text.Contains("/"))
					{
						var values = text.Split('/');
						if (int.TryParse(values[0], out int level) && int.TryParse(values[1], out int maxLevel))
						{
							if (maxLevel < 20 && attempt < 15)
							{
								Logger.Debug("Parsed truncated maxLevel {0} from {1}, retrying", maxLevel, text);
							}
							else if (level < 1 || level > 100 || (maxLevel >= 20 && level > maxLevel))
							{
								Logger.Debug("Parsed out-of-range level {0}/{1} from {2}, retrying", level, maxLevel, text);
							}
							else
							{
								if (maxLevel < 20) maxLevel *= 10;
								maxLevel = (int)Math.Round(maxLevel / 10.0, MidpointRounding.AwayFromZero) * 10;
								ascended = 20 <= level && level < maxLevel;
								UserInterface.SetCharacter_Level(bm, level, maxLevel);
								Logger.Debug("Parsed character level as {0}", level);
								return level;
							}
						}
					}
					if (attempt >= 10 && lvlIdx >= 0 && (text == "90" || text == "90/"))
					{
						ascended = false;
						UserInterface.SetCharacter_Level(bm, 90, 90);
						Logger.Debug("Parsed level 90 fallback from {0}", text);
						return 90;
					}
					Logger.Debug("Failed to parse character level and ascension from {0} (text), retrying", text);
				}

				attempt++;
				Navigation.SystemWait(Navigation.Speed.Fast);
			} while (attempt < 50);

			return -1;
		}

		private static int ScanExperience()
		{
			int experience = 0;

			int xOffset = 1117;
			int yOffset = 151;
			Bitmap bm = new Bitmap(90, 10);
			Graphics g = Graphics.FromImage(bm);
			int screenLocation_X = Navigation.GetPosition().Left + xOffset;
			int screenLocation_Y = Navigation.GetPosition().Top + yOffset;
			g.CopyFromScreen(screenLocation_X, screenLocation_Y, 0, 0, bm.Size);

			//Image Operations
			bm = GenshinProcesor.ResizeImage(bm, bm.Width * 6, bm.Height * 6);
			//Scraper.ConvertToGrayscale(ref bm);
			//Scraper.SetInvert(ref bm);
			GenshinProcesor.SetContrast(30.0, ref bm);

			string text = GenshinProcesor.AnalyzeText(bm);
			text = text.Trim();
			text = Regex.Replace(text, @"(?![0-9\s/]).", string.Empty);

			if (Regex.IsMatch(text, "/"))
			{
				string[] temp = text.Split('/');
				experience = Convert.ToInt32(temp[0]);
			}
			else
			{
				Debug.Print("Error: Found " + experience + " instead of experience");
				UserInterface.AddError("Found " + experience + " instead of experience");
			}

			return experience;
		}

		private static int ScanConstellations(Character character)
		{
			double yReference = 800.0;
			int constellation;

			Rectangle constActivate =  new RECT(
				Left:   (int)( 70 / 1280.0 * Navigation.GetWidth() ),
				Top:    (int)( 745 / 800.0 * Navigation.GetHeight() ),
				Right:  (int)( 100 / 1280.0 * Navigation.GetWidth() ),
				Bottom: (int)( 775 / 800.0 * Navigation.GetHeight() ));

			for (constellation = 0; constellation < 6; constellation++)
			{
				// Select Constellation
				int yOffset = (int)( ( 225 + ( constellation * 75 ) ) / yReference * Navigation.GetHeight() );

				Navigation.SetCursor((int)( 1130 / 1280.0 * Navigation.GetWidth() ), yOffset);
				Navigation.Click();

				var pause = constellation == 0 ? 700 : 550;
				Navigation.SystemWait(pause);

				if (Properties.Settings.Default.LogScreenshots)
				{
					using (var screenshot = Navigation.CaptureWindow())
					{
						Directory.CreateDirectory($"./logging/characters/{character.NameGOOD}");
						screenshot.Save($"./logging/characters/{character.NameGOOD}/constellation_{constellation + 1}.png");
					}
				}

				// Grab Color
				using (Bitmap region = Navigation.CaptureRegion(constActivate))
				{
					// Check a small region next to the text "Activate"
					// for a mostly white backround
					ImageStatistics statistics = new ImageStatistics(region);
					if (statistics.Red.Mean >= 190 && statistics.Green.Mean >= 190 && statistics.Blue.Mean >= 190) 
						break;
					
				}
			}

			Navigation.sim.Keyboard.KeyPress(WindowsInput.Native.VirtualKeyCode.ESCAPE);
			UserInterface.SetCharacter_Constellation(constellation);
			return constellation;
		}

		private static Dictionary<string, int> ScanTalents(Character character)
		{
			var talents = new Dictionary<string, int>
			{
				{ "auto" , -1 },
				{ "skill", -1 },
				{ "burst", -1 }
			};

			int specialOffset = 0;

			// Check if character has a movement talent like
			// Mona or Ayaka
			if (character.NameGOOD.Contains("Mona") || character.NameGOOD.Contains("Ayaka")) specialOffset = 1;

			var xRef = 1280.0;
			var yRef = 800.0;

			Rectangle region =  new Rectangle(
				x:		(int)(0.0003 * Navigation.GetWidth() ),
				y:		(int)(0.1150 * Navigation.GetHeight() ),
				width:	(int)(0.2913 * Navigation.GetWidth() ),
				height:	(int)(0.0640 * Navigation.GetHeight() ));

			for (int i = 0; i < 3; i++)
			{
				string talent;
				// Change y-offset for talent clicking
				int yOffset = (int)( 110 / yRef * Navigation.GetHeight() ) + ( i + ( ( i == 2 ) ? specialOffset : 0 ) ) * (int)(60 / yRef * Navigation.GetHeight() );

				Navigation.SetCursor((int)(1130 / xRef * Navigation.GetWidth()), yOffset);
				Navigation.Click();
				int pause = i == 0 ? 700 : 550;
				Navigation.SystemWait(pause);
                switch (i)
                {
					default:
						talent = "auto";
						break;
					case 1:
						talent = "skill";
						break;
					case 2:
						talent = "burst";
						break;
                }

                int talentAttempts = 0;
                while ((talents[talent] < 1 || talents[talent] > 15) && talentAttempts < 40)
				{
					using (Bitmap rawTalent = Navigation.CaptureRegion(region))
					using (Bitmap talentLevel = GenshinProcesor.ResizeImage(rawTalent, rawTalent.Width * 2, rawTalent.Height * 2))
					using (Bitmap n = GenshinProcesor.ConvertToGrayscale(talentLevel))
					{
						GenshinProcesor.SetContrast(60, n);
						GenshinProcesor.SetInvert(n);

						var text = GenshinProcesor.AnalyzeText(n, Tesseract.PageSegMode.SingleBlock).Trim().Split('\n').ToList();

						if (int.TryParse(Regex.Replace(text.Last(), @"\D", string.Empty), out int level))
						{
							if (level >= 1 && level <= 15)
							{
								talents[talent] = level;
								UserInterface.SetCharacter_Talent(talentLevel, level.ToString(), i);
								break;
							}
						}
					}
					talentAttempts++;
					Navigation.SystemWait(Navigation.Speed.Fast);
				}
			}

			Navigation.sim.Keyboard.KeyPress(WindowsInput.Native.VirtualKeyCode.ESCAPE);
			return talents;
		}
	}
}