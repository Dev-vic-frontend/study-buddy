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

/** Courses of study at universities worldwide, by faculty, to pick from outside Nigeria (any other can be typed). */
export const PROGRAMME_GROUPS = {
  "Arts and Humanities": ["Archaeology", "Art History", "Classics", "Creative Writing", "English Language", "English Literature", "Film Studies", "Fine Art", "French", "German", "History", "Linguistics", "Modern Languages", "Music", "Philosophy", "Religious Studies", "Spanish", "Theatre and Drama", "Theology"],
  "Business and Management": ["Accounting", "Actuarial Science", "Business Administration", "Business Analytics", "Economics", "Entrepreneurship", "Finance", "Hospitality and Tourism Management", "Human Resource Management", "International Business", "Management", "Marketing", "Public Administration", "Supply Chain Management"],
  "Computing": ["Artificial Intelligence", "Computer Science", "Cyber Security", "Data Science", "Information Systems", "Information Technology", "Software Engineering"],
  "Education": ["Early Childhood Education", "Education", "Physical Education", "Primary Education", "Secondary Education", "Special Education"],
  "Engineering": ["Aerospace Engineering", "Agricultural Engineering", "Biomedical Engineering", "Chemical Engineering", "Civil Engineering", "Computer Engineering", "Electrical and Electronic Engineering", "Environmental Engineering", "Industrial Engineering", "Materials Engineering", "Mechanical Engineering", "Mechatronics Engineering", "Mining Engineering", "Petroleum Engineering"],
  "Built Environment": ["Architecture", "Construction Management", "Interior Design", "Quantity Surveying", "Real Estate", "Urban Planning"],
  "Health and Medicine": ["Biomedical Science", "Dentistry", "Medicine", "Midwifery", "Nursing", "Nutrition and Dietetics", "Occupational Therapy", "Optometry", "Pharmacy", "Physiotherapy", "Public Health", "Radiography", "Veterinary Medicine"],
  "Law": ["Criminology", "Law"],
  "Media and Communication": ["Communication Studies", "Digital Media", "Journalism", "Media Studies", "Public Relations"],
  "Sciences": ["Agriculture", "Astronomy", "Biochemistry", "Biology", "Biotechnology", "Botany", "Chemistry", "Earth Sciences", "Environmental Science", "Food Science", "Genetics", "Geography", "Geology", "Marine Biology", "Mathematics", "Microbiology", "Neuroscience", "Physics", "Statistics", "Zoology"],
  "Social Sciences": ["Anthropology", "Development Studies", "International Relations", "Political Science", "Psychology", "Social Work", "Sociology"],
};
/** Every course of study above, in one list. */
export const PROGRAMMES = [...new Set(Object.values(PROGRAMME_GROUPS).flat())].sort();
