// Where the student probably is, from the device's time zone (no location permission, nothing sent anywhere).
// Used only to pick a sensible first choice on the Exam prep and CGPA pages; students can always change it.

const ZONES = [
  [/^Africa\/Lagos$/, "ng"], [/^Africa\/Accra$/, "gh"], [/^Africa\/(Freetown|Monrovia|Banjul)$/, "wa"],
  [/^Africa\/Nairobi$/, "ke"], [/^Africa\/Kampala$/, "ug"], [/^Africa\/Dar_es_Salaam$/, "tz"], [/^Africa\/Kigali$/, "rw"],
  [/^Africa\/Addis_Ababa$/, "et"], [/^Africa\/Johannesburg$/, "za"], [/^Africa\/Harare$/, "zw"], [/^Africa\/Lusaka$/, "zm"],
  [/^Africa\/Douala$/, "cm"], [/^Africa\/Cairo$/, "eg"],
  [/^Europe\/(London|Belfast)$/, "uk"], [/^Europe\/Dublin$/, "ie"],
  [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|Regina|St_Johns|Montreal|Moncton)$/, "ca"],
  [/^America\/(Jamaica|Port_of_Spain|Barbados|Guyana|Nassau|Grenada|St_Lucia|Antigua|Dominica|St_Vincent|St_Kitts)$/, "jm"],
  [/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Indiana\/.*|Kentucky\/.*)|Pacific\/Honolulu)$/, "us"],
  [/^Asia\/(Kolkata|Calcutta)$/, "in"], [/^Asia\/Karachi$/, "pk"],
  [/^Australia\//, "au"], [/^Pacific\/Auckland$/, "nz"], [/^Asia\/Kuala_Lumpur$/, "my"], [/^Asia\/Dubai$/, "ae"],
];

/** A country code like "ng", "uk" or "us" ("" when unknown). zone is for the tests. */
export function guessCountry(zone) {
  try { zone ||= Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { zone = ""; }
  return ZONES.find(([re]) => re.test(zone))?.[1] || "";
}

/**
 * The years of study at a university in this country, as [[value, label]]: "100 level" in Nigeria,
 * Freshman to Senior in the US and Canada, Year 1 and up elsewhere; then postgraduate.
 */
export function levelsFor(country = "ng") {
  const post = [["masters", "Master's"], ["phd", "PhD"]];
  if (country === "ng") return [...["100", "200", "300", "400", "500", "600"].map((l) => [l, `${l} level`]), ...post];
  if (country === "us" || country === "ca") {
    return [["y1", "Freshman (Year 1)"], ["y2", "Sophomore (Year 2)"], ["y3", "Junior (Year 3)"], ["y4", "Senior (Year 4)"], ["y5", "Year 5"], ...post];
  }
  return [...[1, 2, 3, 4, 5, 6].map((n) => [`y${n}`, `Year ${n}`]), ...post];
}
/** The label for a level value ("100" → "100 level", "y2" → "Year 2"). */
export function levelName(value, country = "ng") {
  return levelsFor(country).find(([v]) => v === value)?.[1] || (/^\d{3}$/.test(value) ? `${value} level` : String(value || ""));
}

/** Common courses of study, to pick from when a country has no course list of its own (any other can be typed). */
export const PROGRAMMES = ["Accounting", "Agriculture", "Anatomy", "Architecture", "Biochemistry", "Biology", "Business Administration",
  "Chemical Engineering", "Chemistry", "Civil Engineering", "Computer Engineering", "Computer Science", "Dentistry", "Economics", "Education",
  "Electrical Engineering", "English", "Environmental Science", "Finance", "Geography", "Geology", "History", "Information Technology", "Law",
  "Marketing", "Mass Communication", "Mathematics", "Mechanical Engineering", "Medicine and Surgery", "Microbiology", "Nursing", "Pharmacy",
  "Philosophy", "Physics", "Physiology", "Political Science", "Psychology", "Public Health", "Sociology", "Statistics", "Veterinary Medicine"];
