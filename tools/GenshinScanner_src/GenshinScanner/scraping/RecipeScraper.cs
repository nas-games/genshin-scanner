using NLog;
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Tesseract;

namespace GenshinScanner
{
    public class ScannedRecipe
    {
        [Newtonsoft.Json.JsonProperty("key")]
        public string Key { get; set; }

        [Newtonsoft.Json.JsonProperty("proficiency")]
        public int? Proficiency { get; set; }

        [Newtonsoft.Json.JsonProperty("max_proficiency")]
        public int? MaxProficiency { get; set; }

        [Newtonsoft.Json.JsonProperty("mastered")]
        public bool Mastered { get; set; }
    }

    internal class RecipeScraper : InventoryScraper
    {
        private static readonly Logger Logger = LogManager.GetCurrentClassLogger();
        private const int MaxPages = 30;

        public RecipeScraper()
        {
            inventoryPage = InventoryPage.Food;
        }

        public List<ScannedRecipe> ScanRecipes()
        {
            EnsureCookScreenOpen();

            // Click the Cook sub-tab (spoon & fork icon) rather than Process (chili icon)
            Navigation.SetCursor(
                (int)(0.474 * Navigation.GetWidth()),
                (int)(0.041 * Navigation.GetHeight()));
            Navigation.Click();
            Navigation.SystemWait(Navigation.Speed.UI);

            var scanned = new List<ScannedRecipe>();
            var seenKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            int page = 0;
            int rowsScrolled = 0;
            int cardsRead = 0;

            while (page < MaxPages)
            {
                var (rectangles, cols, rows) = GetPageOfItems(page, acceptLess: true);
                if (rectangles == null || rectangles.Count == 0)
                {
                    Logger.Info("No recipe cards located on page {0}; stopping recipe scan.", page);
                    break;
                }

                var pageTasks = new List<Task<ScannedRecipe>>(rectangles.Count);
                foreach (Rectangle item in rectangles)
                {
                    Navigation.SetCursor(item.Left + (item.Width / 2), item.Top + (item.Height / 2));
                    Navigation.Click();
                    Navigation.SystemWait(Navigation.Speed.SelectNextInventoryItem);

                    using (Bitmap card = GetItemCard())
                    {
                        Bitmap nameBitmap = GetItemNameBitmap(card);
                        Bitmap profBitmap = GetProficiencyBitmap(card);
                        int cardIndex = cardsRead++;
                        pageTasks.Add(Task.Run(() => ParseRecipeCard(nameBitmap, profBitmap, cardIndex)));
                    }
                }

                Task.WaitAll(pageTasks.ToArray());

                int newOnPage = 0;
                foreach (var task in pageTasks)
                {
                    ScannedRecipe recipe = task.Result;
                    if (recipe != null && !string.IsNullOrWhiteSpace(recipe.Key) && seenKeys.Add(recipe.Key))
                    {
                        scanned.Add(recipe);
                        newOnPage++;
                    }
                }

                Logger.Info(
                    "Recipe page {0}: {1} slots inspected, {2} new recipes ({3} total unique).",
                    page, rectangles.Count, newOnPage, scanned.Count);

                if (newOnPage == 0 || rectangles.Count < 40)
                {
                    break;
                }

                rowsScrolled += rows;
                int scrollCount = (int)Math.Floor(9.67 * rows) + (rowsScrolled % 15 == 0 ? 1 : 0);
                for (int i = 0; i < scrollCount; i++)
                {
                    Navigation.sim.Mouse.VerticalScroll(-1);
                    Navigation.Wait(8);
                }
                Navigation.SystemWait(Navigation.Speed.Fast);
                page++;
            }

            return scanned;
        }

        private static void EnsureCookScreenOpen()
        {
            if (IsCookScreenOpen())
            {
                Logger.Info("Cook screen is already open.");
                return;
            }

            Logger.Info("Cook screen not detected; pressing interact key (F) near stove...");
            Navigation.Interact();
            if (IsCookScreenOpen())
                return;

            Navigation.Wait(600);
            if (IsCookScreenOpen())
                return;

            throw new InvalidOperationException(
                "Cooking menu is not open. Stand near a stove ('F Cook' prompt visible) or open the Cook menu before scanning recipes.");
        }

        private static bool IsCookScreenOpen()
        {
            var region = new Rectangle(
                x: (int)(0.05 * Navigation.GetWidth()),
                y: (int)(0.015 * Navigation.GetHeight()),
                width: (int)(0.12 * Navigation.GetWidth()),
                height: (int)(0.065 * Navigation.GetHeight()));

            using (Bitmap raw = Navigation.CaptureRegion(region))
            using (Bitmap gray = GenshinProcesor.ConvertToGrayscale(raw))
            using (Bitmap gamma = GenshinProcesor.WithGamma(gray, 0.25, 0.25, 0.25))
            {
                GenshinProcesor.SetInvert(gamma);
                string text = GenshinProcesor.AnalyzeText(gamma, PageSegMode.SingleLine)
                    .Trim()
                    .ToLowerInvariant();
                Logger.Debug("Cook screen header OCR: '{0}'", text);
                return text.Contains("cook");
            }
        }

        private static Bitmap GetProficiencyBitmap(Bitmap card)
        {
            return GenshinProcesor.CopyBitmap(
                card,
                new Rectangle(
                    x: (int)(card.Width * 0.045),
                    y: (int)(card.Height * 0.312),
                    width: (int)(card.Width * 0.56),
                    height: (int)(card.Height * 0.050)));
        }

        private ScannedRecipe ParseRecipeCard(Bitmap nameBitmap, Bitmap profBitmap, int cardIndex)
        {
            try
            {
                string rawName = ScanItemName(nameBitmap);
                string foodKey = GenshinProcesor.FindClosestFood(rawName);
                if (string.IsNullOrWhiteSpace(foodKey))
                {
                    Logger.Warn("Recipe card #{0}: could not match OCR '{1}' to known food.", cardIndex, rawName);
                    if (Properties.Settings.Default.LogScreenshots)
                    {
                        DirectorySaveFailed(nameBitmap, $"unmatched_{cardIndex}_{rawName}.png");
                    }
                    return null;
                }

                int? proficiency = null;
                int? maxProficiency = null;
                bool mastered = false;

                using (Bitmap scaled = GenshinProcesor.ScaleImage(profBitmap, 1.5))
                using (Bitmap gray = GenshinProcesor.ConvertToGrayscale(scaled))
                using (Bitmap gamma = GenshinProcesor.WithGamma(gray, 0.25, 0.25, 0.25))
                {
                    GenshinProcesor.SetInvert(gamma);
                    string profText = GenshinProcesor.AnalyzeText(gamma, PageSegMode.SingleLine).Trim();
                    Match match = Regex.Match(profText, @"(\d+)\s*/\s*(\d+)");
                    if (match.Success
                        && int.TryParse(match.Groups[1].Value, out int cur)
                        && int.TryParse(match.Groups[2].Value, out int max)
                        && max > 0
                        && max <= 50
                        && cur >= 0
                        && cur <= max)
                    {
                        proficiency = cur;
                        maxProficiency = max;
                        mastered = cur >= max;
                    }
                }

                return new ScannedRecipe
                {
                    Key = foodKey,
                    Proficiency = proficiency,
                    MaxProficiency = maxProficiency,
                    Mastered = mastered,
                };
            }
            finally
            {
                nameBitmap?.Dispose();
                profBitmap?.Dispose();
            }
        }

        private static void DirectorySaveFailed(Bitmap bmp, string filename)
        {
            try
            {
                System.IO.Directory.CreateDirectory("./logging/Food");
                bmp?.Save($"./logging/Food/{filename}");
            }
            catch { }
        }
    }
}
