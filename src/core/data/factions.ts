/**
 * What sets each faction apart beyond its roster: three traits apiece that
 * reach into the economy, the map and the battlefield, and the temperament
 * of its AI. The rules ask `factionHas(race, trait)` where a trait applies.
 */
import type { RaceId } from './races';
import type { UnitDef } from './units';
import type { Thread } from './spells';

export type TraitId =
  | 'thin_red_line' | 'rule_the_waves' | 'lombard_street'
  | 'foundries' | 'krupp_steel' | 'kriegsschule'
  | 'endless_host' | 'general_winter' | 'cossack_hosts'
  | 'vril_mastery' | 'lifeforce' | 'saurian_breeders'
  | 'reassembly' | 'deathless_labour' | 'sun_barques'
  | 'whispers' | 'dreams_of_rlyeh' | 'sign_ascendant'
  | 'sea_born' | 'deep_terror' | 'sea_tithe'
  | 'lamplight' | 'brass_embassy' | 'two_worlds_port'
  | 'company_time' | 'dividends' | 'star_coal'
  | 'liberte' | 'elan' | 'ville_lumiere'
  | 'tunnellers' | 'light_blind' | 'engines_turn'
  | 'red_weed' | 'heat_ray' | 'elder_brain'
  | 'self_strengthening' | 'talismans' | 'great_wall';

export interface FactionTrait {
  id: TraitId;
  name: string;
  desc: string;
}

export const FACTION_TRAITS: Record<RaceId, FactionTrait[]> = {
  albion: [
    { id: 'thin_red_line', name: 'The Thin Red Line', desc: 'Albionic foot soldiers fight at +1 defence while shoulder to shoulder with another.' },
    { id: 'rule_the_waves', name: 'Rule, Britannia', desc: 'Warships and troopships cost a quarter less and sail 2 hexes further.' },
    { id: 'lombard_street', name: 'Lombard Street', desc: '+15% gold in every city.' },
  ],
  electorate: [
    { id: 'foundries', name: 'Foundries That Never Sleep', desc: '+15% production in every city.' },
    { id: 'krupp_steel', name: 'Krupp Steel', desc: 'Guns, machine-gun teams and land-cruisers: +1 ranged attack and +2 HP.' },
    { id: 'kriegsschule', name: 'Kriegsschule', desc: 'Every new unit leaves the depot as a Veteran.' },
  ],
  tsardom: [
    { id: 'endless_host', name: 'The Endless Host', desc: 'Troops cost 15% less to raise.' },
    { id: 'general_winter', name: 'General Winter', desc: 'Enemy armies within the Tsardom’s lands lose 2 HP every season.' },
    { id: 'cossack_hosts', name: 'Cossack Hosts', desc: 'Cavalry gains +3 movement on the map.' },
  ],
  agartha: [
    { id: 'vril_mastery', name: 'Mastery of Vril', desc: '+25% aether; vril weapons strike at +1 attack.' },
    { id: 'lifeforce', name: 'The Long Life', desc: 'Agarthan units heal 3 more HP every season.' },
    { id: 'saurian_breeders', name: 'Saurian Breeders', desc: 'Beasts and saurians cost a fifth less.' },
  ],
  khem: [
    { id: 'reassembly', name: 'Reassembly', desc: 'After a victory, each fallen undead of Khem has an even chance to rise again with 1 HP.' },
    { id: 'deathless_labour', name: 'Deathless Labour', desc: 'Undead troops cost half their gold upkeep.' },
    { id: 'sun_barques', name: 'Solar Barques', desc: 'Armies move 3 further in the Aether.' },
  ],
  wisdom: [
    { id: 'whispers', name: 'Whispers in the Dark', desc: 'Melee hits leave the enemy Shaken.' },
    { id: 'dreams_of_rlyeh', name: 'Dreams of R’lyeh', desc: '+2 sight for every army.' },
    { id: 'sign_ascendant', name: 'The Sign Ascendant', desc: 'Battle rituals cost a fifth less; +5 casting skill.' },
  ],
  brine: [
    { id: 'sea_born', name: 'Sea-Born', desc: 'Ships and the beasts of the deep cost 30% less.' },
    { id: 'deep_terror', name: 'Terror of the Deep', desc: 'Every ship of the Court strikes Terror: adjacent enemies fight at −1 attack.' },
    { id: 'sea_tithe', name: 'Tithe of the Sea', desc: '+3 gold in every coastal city.' },
  ],
  undermere: [
    { id: 'lamplight', name: 'City of Lamps', desc: 'Every soldier of Undermere carries a lamp: no penalty for darkness below, and +1 sight on the map.' },
    { id: 'brass_embassy', name: 'The Brass Embassy', desc: 'Devils’ contractors: buildings cost a fifth less. (Read the terms.)' },
    { id: 'two_worlds_port', name: 'Port of Two Worlds', desc: '+2 gold in every coastal city, and ships cost 15% less.' },
  ],
  sidereal: [
    { id: 'company_time', name: 'Company Time', desc: 'The trains run on time: every army moves 2 further.' },
    { id: 'dividends', name: 'Dividends', desc: '+10% gold in every city.' },
    { id: 'star_coal', name: 'Star-Coal', desc: 'Locomotives and airships of the Company: +1 ranged attack and +2 HP.' },
  ],
  republic: [
    { id: 'liberte', name: 'Liberty, Equality, Fraternity', desc: '−10% unrest in every city.' },
    { id: 'elan', name: 'Élan', desc: 'Charging troops of the Republic strike at +1 attack more.' },
    { id: 'ville_lumiere', name: 'Ville Lumière', desc: 'Electric light in every street: +10% gold, and +1 sight on the map.' },
  ],
  morlock: [
    { id: 'tunnellers', name: 'Tunnellers', desc: 'Morlocks go through hills, mountains and broken ground as easily as Mountaineers.' },
    { id: 'light_blind', name: 'Light-Blind', desc: 'In the dark of the Hollow Earth Morlocks fight at +1 attack and +1 defence; under the open sky, at −1 attack.' },
    { id: 'engines_turn', name: 'The Engines Turn', desc: '+2 production in every city.' },
  ],
  dragon: [
    { id: 'self_strengthening', name: 'Self-Strengthening', desc: 'Workshops, academies, naval yards and railway stations cost a quarter less.' },
    { id: 'talismans', name: 'Talismans of the Bureau of Rites', desc: 'Every soldier of the Throne carries a talisman: +2 resistance.' },
    { id: 'great_wall', name: 'The Great Wall', desc: 'Earthworks and bastions cost half, and defenders behind them fight at +1 defence more.' },
  ],
  mars: [
    { id: 'red_weed', name: 'The Red Weed', desc: 'Martian cities grow a quarter faster.' },
    { id: 'heat_ray', name: 'The Heat-Ray', desc: 'Fire weapons strike at +1 ranged attack and +1 damage.' },
    { id: 'elder_brain', name: 'Minds Vast and Cool', desc: '+20% research.' },
  ],
};

export function factionHas(race: RaceId | string | undefined, trait: TraitId): boolean {
  return !!race && (FACTION_TRAITS as Record<string, FactionTrait[]>)[race]?.some((t) => t.id === trait) === true;
}

const BEASTS = new Set(['beast', 'sauropod', 'theropod', 'drake', 'spider']);

/** Production cost of a unit for a Power of this faction. */
export function unitCostFor(def: UnitDef, race: RaceId | undefined): number {
  let f = 1;
  const naval = def.abilities.includes('naval');
  if (naval && factionHas(race, 'sea_born')) f -= 0.3;
  if (naval && factionHas(race, 'two_worlds_port')) f -= 0.15;
  if (def.race === 'navy' && factionHas(race, 'rule_the_waves')) f -= 0.25;
  if (factionHas(race, 'endless_host') && def.race !== 'navy') f -= 0.15;
  if ((BEASTS.has(def.model.arch) || (def.race === 'agartha' && def.model.arch === 'cavalry')) && factionHas(race, 'saurian_breeders')) f -= 0.2;
  return Math.max(1, Math.round(def.cost * f));
}

/** Krupp steel: the Electorate's machines; star-coal: the Company's engines. */
export function isElectoralMachine(def: UnitDef): boolean {
  return (def.race === 'electorate' && ['artillery', 'gunteam', 'landship'].includes(def.model.arch)) || (def.race === 'sidereal' && ['landship', 'airship'].includes(def.model.arch));
}

/** How the AI of each faction plays. */
export interface FactionTemperament {
  /** Multiplies the AI's aggression. */
  aggression: number;
  /** Buildings it reaches for first. */
  favour: string[];
  /** How keen it is to found new cities (target city count multiplier). */
  expansion: number;
}

export const TEMPERAMENT: Record<RaceId, FactionTemperament> = {
  albion: { aggression: 0.9, favour: ['market', 'navalyard', 'library'], expansion: 1.2 },
  electorate: { aggression: 1.25, favour: ['workshop', 'barracks', 'walls'], expansion: 1 },
  tsardom: { aggression: 1.05, favour: ['granary', 'stables', 'temple'], expansion: 1.4 },
  agartha: { aggression: 0.75, favour: ['walls', 'spire', 'library'], expansion: 0.9 },
  khem: { aggression: 0.9, favour: ['temple', 'shrine', 'walls'], expansion: 1 },
  wisdom: { aggression: 1.2, favour: ['spire', 'shrine', 'academy'], expansion: 1 },
  brine: { aggression: 1.1, favour: ['navalyard', 'barracks', 'temple'], expansion: 1 },
  undermere: { aggression: 0.85, favour: ['market', 'navalyard', 'library'], expansion: 1.1 },
  republic: { aggression: 1, favour: ['library', 'market', 'stables'], expansion: 1.1 },
  morlock: { aggression: 1.15, favour: ['workshop', 'barracks', 'academy'], expansion: 1.2 },
  mars: { aggression: 1.3, favour: ['academy', 'archery', 'walls'], expansion: 0.9 },
  dragon: { aggression: 0.9, favour: ['walls', 'library', 'workshop'], expansion: 1.35 },
  sidereal: { aggression: 1, favour: ['market', 'station', 'academy'], expansion: 1.25 },
};

/** Schools of the Arcana each faction's Luminary studies (in campaigns and Empire scenarios). */
export const FACTION_THREADS: Record<RaceId, Partial<Record<Thread, number>>> = {
  albion: { alchemy: 2, galvanism: 2, druidry: 1 },
  electorate: { galvanism: 3, geomancy: 2 },
  tsardom: { necromancy: 2, mesmerism: 2, druidry: 1 },
  agartha: { geomancy: 3, alchemy: 2 },
  khem: { necromancy: 3, alchemy: 2 },
  wisdom: { mesmerism: 3, necromancy: 2 },
  brine: { necromancy: 2, druidry: 2, mesmerism: 1 },
  undermere: { alchemy: 2, mesmerism: 2, galvanism: 1 },
  republic: { galvanism: 2, mesmerism: 2, alchemy: 1 },
  morlock: { geomancy: 3, necromancy: 2 },
  mars: { mesmerism: 3, galvanism: 2 },
  dragon: { geomancy: 2, necromancy: 2, alchemy: 1 },
  sidereal: { galvanism: 3, geomancy: 2 },
};
