using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text.RegularExpressions;

namespace GenshinScanner
{
    public class GOOD
    {
        [JsonProperty("format")]
        public string Format { get; private set; }

        [JsonProperty("version")]
        public int Version { get; private set; }

        [JsonProperty("kamera_version")]
        public string AppVersion { get; private set; }

        [JsonProperty("source")]
        public string Source { get; private set; }

        [JsonProperty("weapons", DefaultValueHandling = DefaultValueHandling.Ignore)]
        public List<Weapon> Weapons { get; private set; }

        [JsonProperty("artifacts", DefaultValueHandling = DefaultValueHandling.Ignore)]
        public List<Artifact> Artifacts { get; private set; }

        [JsonProperty("characters", DefaultValueHandling = DefaultValueHandling.Ignore)]
        public List<Character> Characters { get; private set; }

        [JsonProperty("materials", DefaultValueHandling = DefaultValueHandling.Ignore)]
        public Dictionary<string, int> Materials { get; private set; }

        public GOOD()
        {
            Format = "EMPTY";
            Version = 0;
            Source = "NOT FILLED";
        }

        public GOOD(ScannerEngine genshinData) : this()
        {
            // Get rid of VS warning since we are converting this class to JSON
            Format = "GOOD";
            Version = 3;
            AppVersion = Assembly.GetExecutingAssembly().GetName().Version.ToString(3);
            Source = "GenshinScanner";

            // Assign Characters
            if (genshinData.Characters.Count > 0)
            {
                Characters = new List<Character>(genshinData.Characters);

                if (!Properties.Settings.Default.EquipWeapons)
                {
                    foreach (Character character in Characters) character.Weapon = null;
                }
            }



            HashSet<string> characterKeys = Properties.Settings.Default.ScanCharacters && !CharacterScraper.HasTargetFilter && Characters != null
                ? new HashSet<string>(Characters.Select(c => c.NameGOOD))
                : null;

            string travelerKey = Characters?.FirstOrDefault(c => c.NameGOOD != null && c.NameGOOD.StartsWith("Traveler"))?.NameGOOD;

            // Assign Weapons
            if (genshinData.Inventory.Weapons.Count > 0)
            {
                Weapons = new List<Weapon>(genshinData.Inventory.Weapons);

                foreach (Weapon weapon in Weapons)
                {
                    if (!Properties.Settings.Default.EquipWeapons)
                    {
                        weapon.EquippedCharacter = "";
                    }
                    else
                    {
                        if (weapon.EquippedCharacter == "Traveler" && !string.IsNullOrEmpty(travelerKey))
                            weapon.EquippedCharacter = travelerKey;
                        if (characterKeys != null && !string.IsNullOrEmpty(weapon.EquippedCharacter) && !characterKeys.Contains(weapon.EquippedCharacter))
                            weapon.EquippedCharacter = "";
                    }
                }
            }

            // Assign Artifacts
            if (genshinData.Inventory.Artifacts.Count > 0)
            {
                Artifacts = new List<Artifact>(genshinData.Inventory.Artifacts);

                foreach (Artifact artifact in Artifacts)
                {
                    if (!Properties.Settings.Default.EquipArtifacts)
                    {
                        artifact.EquippedCharacter = "";
                    }
                    else
                    {
                        if (artifact.EquippedCharacter == "Traveler" && !string.IsNullOrEmpty(travelerKey))
                            artifact.EquippedCharacter = travelerKey;
                        if (characterKeys != null && !string.IsNullOrEmpty(artifact.EquippedCharacter) && !characterKeys.Contains(artifact.EquippedCharacter))
                            artifact.EquippedCharacter = "";
                    }
                }
            }

            // Assign materials
            if (genshinData.Inventory.AllMaterials.Count > 0) Materials = new Dictionary<string, int>();
            genshinData.Inventory.AllMaterials.ToList().ForEach(material => Materials.Add(material.name, material.count));
        }

        internal string WriteToJSON(string outputDirectory)
        {
            // Creates directory if doesn't exist
            Directory.CreateDirectory(outputDirectory);

            // Create file with timestamp in name
            string fileName = $"genshinData_GOOD_{DateTime.Now.ToString("yyyy_MM_dd_HH_mm")}.json";
            string outputFile = Path.Combine(outputDirectory, fileName);

            // Write file
            WriteToJson(outputFile);

            if (!File.Exists(outputFile)) // did not make file
            {
                UserInterface.AddError($"Failed to output at : {outputDirectory}");
            }

            return outputFile;
        }

        internal void WriteToFile(string outputFile)
        {
            string dir = Path.GetDirectoryName(Path.GetFullPath(outputFile));
            if (!string.IsNullOrEmpty(dir))
            {
                Directory.CreateDirectory(dir);
            }
            WriteToJson(outputFile);
            if (!File.Exists(outputFile))
            {
                UserInterface.AddError($"Failed to output at : {outputFile}");
            }
        }

        private void WriteToJson(string outputFile)
        {
            using (var streamWriter = new StreamWriter(outputFile))
            {
                streamWriter.WriteLine(ToString());
            }
        }

        public override string ToString()
        {
            return JsonConvert.SerializeObject(this).ToString();
        }
    }
}