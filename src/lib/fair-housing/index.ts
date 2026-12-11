// Fair-housing guard for public listing copy (PRD 6.8). Blocks preferences or exclusions based on religion,
// community, caste, diet, marital status, gender and similar personal traits. Client-safe, no dependencies.

export interface FairHousingIssue {
  /** The matched text as it appears in the input. */
  match: string;
  category: 'religion' | 'community' | 'caste' | 'diet' | 'marital' | 'gender' | 'nationality';
  message: string;
}

interface Rule {
  re: RegExp;
  category: FairHousingIssue['category'];
}

// Words that, next to a preference or exclusion verb, make the sentence discriminatory.
const RELIGION = 'hindus?|muslims?|christians?|jains?|sikhs?|parsis?|buddhists?|jews?|jewish|islamic|mohammedans?|hindu|muslim|christian|jain|sikh|parsi';
const COMMUNITY = 'gujaratis?|marwaris?|maharashtrians?|marathis?|punjabis?|sindhis?|bengalis?|south\\s?indians?|north\\s?indians?|biharis?|madrasis?|kutchis?|bohras?|khojas?|memons?';
const CASTE = 'brahmins?|brahmans?|caste|dalits?|sc\\/st|upper\\s?caste|lower\\s?caste';
const DIET = 'veg(?:etarians?)?|vegetarian|pure\\s?veg|jain\\s?food|non[-\\s]?veg(?:etarians?)?|eggetarians?|shakahari|non[-\\s]?shakahari|no\\s?meat|no\\s?non[-\\s]?veg';
const MARITAL = 'bachelors?|spinsters?|unmarried|married\\s?couples?|singles?|divorcees?|widows?';
const GENDER = 'ladies|gents|females?|males?|women|men|boys|girls';
const NATION = 'foreigners?|africans?|nigerians?|nris?\\s?not';

const PREF = '(?:only|preferred|prefer(?:red)?|allowed|not\\s?allowed|strictly|no|chahiye|nahi|nahin|mana\\s?hai|sirf|keval|wale|walo|log)';

// A trait word used as part of a place name is a landmark, not a preference ("near Jain temple", "Christian school").
const LANDMARK = '(?!\\W+(?:temples?|mandir|derasar|church|mosque|masjid|gurudwara|dargah|agiary|synagogue|schools?|college|hospital|road|marg|nagar|colony|gymkhana|cent(?:er|re)|hall|wadi|baug|bagh|lane|chowk|restaurants?|hotels?|market))';

function near(words: string): RegExp {
  // "<pref> ... <word>" or "<word> ... <pref>" within a few words, case-insensitive, word boundaries.
  const w = `(?:${words})${LANDMARK}`;
  return new RegExp(`\\b(?:${PREF}\\W+(?:\\w+\\W+){0,3}?${w}|${w}\\W+(?:\\w+\\W+){0,3}?${PREF})\\b`, 'i');
}

const RULES: Rule[] = [
  { re: near(RELIGION), category: 'religion' },
  { re: near(COMMUNITY), category: 'community' },
  { re: near(CASTE), category: 'caste' },
  { re: new RegExp(`\\b(?:${CASTE})\\b`, 'i'), category: 'caste' },
  { re: near(DIET), category: 'diet' },
  { re: /\b(?:pure\s?veg(?:etarian)?\s+(?:society|building|family|families|only|tenants?))\b/i, category: 'diet' },
  { re: near(MARITAL), category: 'marital' },
  { re: near(GENDER), category: 'gender' },
  { re: near(NATION), category: 'nationality' },
];

const MESSAGES: Record<FairHousingIssue['category'], string> = {
  religion: 'Remove religion based preferences. Listings must be open to everyone.',
  community: 'Remove community or region based preferences. Listings must be open to everyone.',
  caste: 'Remove caste references. Listings must be open to everyone.',
  diet: 'Remove food or diet based preferences from public copy. Keep house rules in internal notes.',
  marital: 'Remove marital status preferences. Use the neutral tenant type field instead (family, working professionals).',
  gender: 'Remove gender based preferences from public copy.',
  nationality: 'Remove nationality based preferences from public copy.',
};

/** Returns every issue found in the text. Empty array means the copy is fine. */
export function checkFairHousing(text: string | null | undefined): FairHousingIssue[] {
  if (!text) return [];
  const issues: FairHousingIssue[] = [];
  const seen = new Set<string>();
  for (const r of RULES) {
    const m = r.re.exec(text);
    if (m && !seen.has(r.category)) {
      seen.add(r.category);
      issues.push({ match: m[0], category: r.category, message: MESSAGES[r.category] });
    }
  }
  return issues;
}

/** First issue message, for inline field errors. */
export function fairHousingError(text: string | null | undefined): string | null {
  const [first] = checkFairHousing(text);
  return first ? `${first.message} (found "${first.match.trim()}")` : null;
}
