const LANGUAGE_NAMES: Record<string, string> = {
  // ISO 639-1
  ar: 'Arabic', bg: 'Bulgarian', bn: 'Bengali', cs: 'Czech', da: 'Danish',
  de: 'German', el: 'Greek', en: 'English', es: 'Spanish', et: 'Estonian',
  fa: 'Persian', fi: 'Finnish', fil: 'Filipino', fr: 'French', he: 'Hebrew',
  hi: 'Hindi', hr: 'Croatian', hu: 'Hungarian', id: 'Indonesian', it: 'Italian',
  ja: 'Japanese', ko: 'Korean', lt: 'Lithuanian', lv: 'Latvian', ms: 'Malay',
  nl: 'Dutch', no: 'Norwegian', pl: 'Polish', pt: 'Portuguese', ro: 'Romanian',
  ru: 'Russian', sk: 'Slovak', sl: 'Slovenian', sr: 'Serbian', sv: 'Swedish',
  ta: 'Tamil', te: 'Telugu', th: 'Thai', tr: 'Turkish', uk: 'Ukrainian',
  ur: 'Urdu', vi: 'Vietnamese', zh: 'Chinese',
  // Common ISO 639-2 (3-letter) container codes
  ara: 'Arabic', ben: 'Bengali', bul: 'Bulgarian', ces: 'Czech', cze: 'Czech',
  chi: 'Chinese', zho: 'Chinese', dan: 'Danish', deu: 'German', ger: 'German',
  dut: 'Dutch', nld: 'Dutch', ell: 'Greek', gre: 'Greek', eng: 'English',
  est: 'Estonian', fas: 'Persian', per: 'Persian', fin: 'Finnish', fra: 'French',
  fre: 'French', heb: 'Hebrew', hin: 'Hindi', hrv: 'Croatian', hun: 'Hungarian',
  ind: 'Indonesian', ita: 'Italian', jpn: 'Japanese', kor: 'Korean', lav: 'Latvian',
  lit: 'Lithuanian', may: 'Malay', msa: 'Malay', nor: 'Norwegian', nob: 'Norwegian',
  nno: 'Norwegian', pol: 'Polish', por: 'Portuguese', ron: 'Romanian', rum: 'Romanian',
  rus: 'Russian', slk: 'Slovak', slo: 'Slovak', slv: 'Slovenian', spa: 'Spanish',
  srp: 'Serbian', swe: 'Swedish', tam: 'Tamil', tel: 'Telugu', tha: 'Thai',
  tur: 'Turkish', ukr: 'Ukrainian', urd: 'Urdu', vie: 'Vietnamese',
};

let displayNames: Intl.DisplayNames | null | undefined;
function intlLanguageName(code: string): string {
  if (displayNames === undefined) {
    try {
      displayNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl
        ? new Intl.DisplayNames(['en'], { type: 'language' })
        : null;
    } catch {
      displayNames = null;
    }
  }
  if (!displayNames) return '';
  try {
    const resolved = displayNames.of(code);
    return resolved && resolved.toLowerCase() !== code.toLowerCase() ? resolved : '';
  } catch {
    return '';
  }
}

export function cleanMetadataText(value?: string | null): string {
  const text = value?.trim();
  if (!text || /^(und|unknown|null|undefined|n\/a)$/i.test(text)) return '';
  return text;
}

export function languageName(code?: string | null): string {
  const cleaned = cleanMetadataText(code);
  if (!cleaned) return '';
  const base = cleaned.split(/[-_]/)[0].toLowerCase();
  return LANGUAGE_NAMES[base] || intlLanguageName(base) || base.toUpperCase();
}
