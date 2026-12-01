/**
 * Names for each nation's Luminaries, ladies and gentlemen, so that a rival of
 * the Dragon Throne is not called Colonel Blackwood. Some borrow from the
 * period's own fiction: Bulwer-Lytton's Vril-ya, the drowned city of Ys in
 * Breton legend, Wells's Martians and Lovecraft's Innsmouth.
 */
import type { RaceId } from './races';

export const LUMINARY_NAMES: Record<RaceId, { f: string[]; m: string[] }> = {
  albion: { f: ['Lady Evelyn Ashgrove', 'Dame Honoria Pell'], m: ['Lord Ashcombe', 'Sir Ambrose Hale'] },
  electorate: { f: ['Baroness von Steinhardt', 'Gräfin Adelheid von Ketteler'], m: ['Archduke Konrad Eisen', 'Margrave von Ketteler'] },
  republic: { f: ['Madame Hélène Vautrin', 'Countess Valérie Moreau'], m: ['Citizen-Consul Vautrin', 'General Lucien Arnaud'] },
  tsardom: { f: ['Grand Duchess Irina', 'Princess Natalya Orlova'], m: ['Prince Mikhail Vorontsov', 'Count Dmitri Kurakin'] },
  dragon: { f: ['Lady Yehenara Suyin', 'Princess Aisin Gioro Huixian'], m: ['Viceroy Li of the North', 'Grand Councillor Zeng Wenzhao'] },
  khem: { f: ['Queen Meritamen', 'Princess Tiaa'], m: ['Neferkara', 'Prince Khaemwaset'] },
  agartha: { f: ['The Gy-ei Zee', 'Archon Ana-Lin'], m: ['The Vril-Ya Archon', 'Aph-Lin'] },
  undermere: { f: ['Lady Mayoress Ottoline Gaunt', 'Mrs Prudence Lamb'], m: ['Lord Mayor Gaunt', 'Alderman Silas Crook'] },
  brine: { f: ['Queen Dahut', 'Princess Morgane of Ys'], m: ['King Gradlon the Drowned', 'Lord Guénolé of Ys'] },
  sidereal: { f: ['Chairwoman Honoria Ashdown', 'Mrs Cornelia Vandermeer'], m: ['Chairman Ashdown', 'Director Josiah Starling'] },
  morlock: { f: ['Engineer Mercy Thorne', 'Mother Delve'], m: ['The Chief Engineer Below', 'Overseer Abel Thorne'] },
  wisdom: { f: ['Asenath Waite', 'Madame Ithaqua Vale'], m: ['The Hierophant', 'Ephraim Marsh'] },
  mars: { f: ['Miss Phoebe Ogilvy', 'Mrs Elphinstone'], m: ['Mr Ogilvy, the Voice of Mars', 'Professor Mortimer Crane'] },
};

const LADY = /^(the\s+)?(lady|mrs\.?|miss|madame|mme\.?|mademoiselle|mlle\.?|countess|baroness|princess|duchess|grand duchess|dame|frau|fräulein|gräfin|fürstin|queen|empress|tsarina|tsaritsa|consort|chairwoman|mother|sister|signora|donna|engineer mercy|gy-ei|lady mayoress)\b/i;
const GENTLEMAN = /^(the\s+)?(lord|sir|mr\.?|monsieur|herr|graf|count|baron|prince|duke|grand duke|king|emperor|tsar|margrave|archduke|viceroy|chairman|citizen-consul|general|colonel|captain|major|alderman|overseer|director|father|brother|signor|don|pharaoh|grand councillor|lord mayor|chief engineer)\b/i;

/** A lady's or gentleman's name, by its title (null if the name does not say). */
export function sexOfName(name: string): 'm' | 'f' | null {
  const n = name.trim();
  if (LADY.test(n)) return 'f';
  if (GENTLEMAN.test(n)) return 'm';
  for (const [race, set] of Object.entries(LUMINARY_NAMES)) {
    void race;
    if (set.f.includes(n)) return 'f';
    if (set.m.includes(n)) return 'm';
  }
  return null;
}
