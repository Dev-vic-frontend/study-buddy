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
