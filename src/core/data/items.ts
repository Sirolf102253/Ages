/**
 * Hero equipment, after Warlords Battlecry: eight slots, items of four
 * rarities, and sets whose pieces grant more when worn together. Items are
 * found in ruins and taken from beaten monsters; they wait in the Power's
 * strongroom until a hero puts them on.
 */
import type { Bonus } from './heroes';

export type Slot = 'head' | 'body' | 'weapon' | 'offhand' | 'feet' | 'neck' | 'ring' | 'trinket';
/** Where items go on a hero; the ring slot appears twice. */
export type EquipSlot = 'head' | 'body' | 'weapon' | 'offhand' | 'feet' | 'neck' | 'ring1' | 'ring2' | 'trinket';
export const EQUIP_SLOTS: readonly EquipSlot[] = ['head', 'neck', 'body', 'weapon', 'offhand', 'ring1', 'ring2', 'feet', 'trinket'];
export const SLOT_NAMES: Record<EquipSlot, string> = { head: 'Head', neck: 'Neck', body: 'Body', weapon: 'Weapon', offhand: 'Off hand', ring1: 'Ring', ring2: 'Ring', feet: 'Feet', trinket: 'Curio' };

export function slotOf(e: EquipSlot): Slot {
  return e === 'ring1' || e === 'ring2' ? 'ring' : e;
}

export type Rarity = 1 | 2 | 3 | 4;
export const RARITY: Record<Rarity, { name: string; color: string }> = {
  1: { name: 'Common', color: '#c8c0b0' },
  2: { name: 'Fine', color: '#7fc06a' },
  3: { name: 'Rare', color: '#6aa8e8' },
  4: { name: 'Legendary', color: '#e8a64a' },
};

export type SetId = 'iron_duke' | 'royal_society' | 'explorer' | 'undying' | 'starry' | 'clockwork';

export interface ItemDef {
  id: string;
  name: string;
  slot: Slot;
  rarity: Rarity;
  bonus: Bonus;
  set?: SetId;
  desc: string;
}

export interface SetDef {
  id: SetId;
  name: string;
  /** Bonus with 2 pieces worn, and the extra with all 3. */
  two: Bonus;
  three: Bonus;
  twoDesc: string;
  threeDesc: string;
}

export const SETS: Record<SetId, SetDef> = {
  iron_duke: { id: 'iron_duke', name: 'Panoply of the Iron Duke', two: { auras: ['drill'] }, three: { abilities: ['leader'], actives: ['rally'], attrs: { cha: 2 } }, twoDesc: 'Allies within 2 hexes +1 defence.', threeDesc: 'Leader, Rally and +2 Charisma.' },
  royal_society: { id: 'royal_society', name: 'Regalia of the Royal Aetheric Society', two: { casting: 6 }, three: { abilities: ['astral'], resistance: 3, spellDiscount: 15 }, twoDesc: '+6 casting skill.', threeDesc: 'Aetheric, +3 resistance and rituals 15% cheaper.' },
  explorer: { id: 'explorer', name: 'Kit of the Intrepid Explorer', two: { abilities: ['forester', 'mountaineer'] }, three: { vision: 2, moves: 3, abilities: ['scout'] }, twoDesc: 'Forester and Mountaineer.', threeDesc: '+2 sight, +3 movement, Scout.' },
  undying: { id: 'undying', name: 'Vestments of the Undying', two: { abilities: ['lifesteal'] }, three: { abilities: ['regenerate'], resistance: 3 }, twoDesc: 'Life Drain.', threeDesc: 'Regeneration and +3 resistance.' },
  starry: { id: 'starry', name: 'Relics of the Starry Wisdom', two: { abilities: ['fear'] }, three: { actives: ['terror'], rangedAttack: 2, attack: 2 }, twoDesc: 'Terror.', threeDesc: 'Dreadful Visage, +2 attack and ranged attack.' },
  clockwork: { id: 'clockwork', name: 'Clockwork Harness of the Electorate', two: { defense: 2 }, three: { hp: 6, speed: 1, abilities: ['siege'] }, twoDesc: '+2 defence.', threeDesc: '+6 HP, +1 speed and Siege Engine.' },
};

const I = (d: ItemDef) => d;
export const ITEMS: Record<string, ItemDef> = Object.fromEntries(
  [
    // ── sets ──
    I({ id: 'wellington_sabre', name: 'The Iron Duke’s Sabre', slot: 'weapon', rarity: 3, set: 'iron_duke', bonus: { attack: 2, damage: 1 }, desc: 'Carried at Waterloo, they say, and never since in a losing cause.' }),
    I({ id: 'brass_gorget', name: 'Brass Gorget', slot: 'neck', rarity: 2, set: 'iron_duke', bonus: { defense: 2 }, desc: 'An officer’s gorget, dented by a musket ball.' }),
    I({ id: 'hessian_boots', name: 'Hessian Boots', slot: 'feet', rarity: 2, set: 'iron_duke', bonus: { moves: 2, speed: 1 }, desc: 'Polished to a mirror by three generations of batmen.' }),
    I({ id: 'aether_monocle', name: 'Aether-Lens Monocle', slot: 'head', rarity: 3, set: 'royal_society', bonus: { casting: 4, rangedAttack: 1 }, desc: 'Ground from a sliver of the Rift itself. Shows things best left unseen.' }),
    I({ id: 'orrery_ring', name: 'Orrery Ring', slot: 'ring', rarity: 2, set: 'royal_society', bonus: { casting: 3, attrs: { int: 1 } }, desc: 'Tiny planets turn about a pearl, keeping time with the Conjunction.' }),
    I({ id: 'society_robe', name: 'Robe of the Royal Society', slot: 'body', rarity: 2, set: 'royal_society', bonus: { resistance: 3 }, desc: 'Black silk embroidered with the Society’s unsettling seal.' }),
    I({ id: 'pith_helmet', name: 'Pith Helmet', slot: 'head', rarity: 1, set: 'explorer', bonus: { defense: 1, hp: 2 }, desc: 'Cork and canvas. Keeps off the sun and the occasional spear.' }),
    I({ id: 'elephant_gun', name: 'Holland & Holland Express', slot: 'weapon', rarity: 3, set: 'explorer', bonus: { ranged: { attack: 7, damage: 6, range: 5, ammo: 6, kind: 'bullet' } }, desc: 'A .577 double rifle. Stops anything that walks, and several things that don’t.' }),
    I({ id: 'seven_league_boots', name: 'Seven-League Boots', slot: 'feet', rarity: 3, set: 'explorer', bonus: { moves: 4 }, desc: 'Bought from a Lapp conjuror. Do not run in them indoors.' }),
    I({ id: 'ankh_of_thoth', name: 'Ankh of Thoth', slot: 'neck', rarity: 3, set: 'undying', bonus: { hp: 4, resistance: 2 }, desc: 'Cold to the touch, and warm only when someone near is dying.' }),
    I({ id: 'death_mask', name: 'Gilded Death-Mask', slot: 'head', rarity: 3, set: 'undying', bonus: { abilities: ['fear'], defense: 1 }, desc: 'The face of a priest of the Sixth Dynasty, still faintly smiling.' }),
    I({ id: 'mummy_linen', name: 'Wrappings of the Embalmers', slot: 'body', rarity: 2, set: 'undying', bonus: { hp: 6 }, desc: 'Linen soaked in natron and something that is not natron.' }),
    I({ id: 'trapezohedron', name: 'The Shining Trapezohedron', slot: 'trinket', rarity: 4, set: 'starry', bonus: { casting: 6, attrs: { int: 2 } }, desc: 'Never, ever look at it in the dark.' }),
    I({ id: 'yellow_sign', name: 'Amulet of the Yellow Sign', slot: 'neck', rarity: 3, set: 'starry', bonus: { resistance: 2, attrs: { cha: 1 } }, desc: 'You have seen it. It is too late.' }),
    I({ id: 'necronomicon_leaves', name: 'Leaves of the Al Azif', slot: 'offhand', rarity: 3, set: 'starry', bonus: { ranged: { attack: 6, damage: 5, range: 4, ammo: 99, kind: 'eldritch' } }, desc: 'Seven pages in a hand that is not human, bound in something that once was.' }),
    I({ id: 'galvanic_gauntlet', name: 'Galvanic Gauntlet', slot: 'weapon', rarity: 3, set: 'clockwork', bonus: { ranged: { attack: 6, damage: 5, range: 3, ammo: 6, kind: 'lightning' }, attack: 1 }, desc: 'A Leyden-jar fist from the workshops of Essen.' }),
    I({ id: 'clockwork_cuirass', name: 'Clockwork Cuirass', slot: 'body', rarity: 3, set: 'clockwork', bonus: { defense: 3 }, desc: 'Steel plates that shift by themselves to meet a blow.' }),
    I({ id: 'piston_greaves', name: 'Steam-Piston Greaves', slot: 'feet', rarity: 2, set: 'clockwork', bonus: { speed: 1, attack: 1 }, desc: 'Hissing, clanking, and remarkably quick.' }),
    // ── weapons ──
    I({ id: 'webley', name: 'Webley Revolver', slot: 'weapon', rarity: 1, bonus: { ranged: { attack: 5, damage: 4, range: 3, ammo: 6, kind: 'bullet' } }, desc: 'Mark IV, .455. The Empire’s argument of last resort.' }),
    I({ id: 'sword_cane', name: 'Sword-Cane', slot: 'weapon', rarity: 1, bonus: { attack: 1, damage: 1 }, desc: 'A gentleman is never unarmed.' }),
    I({ id: 'lee_metford', name: 'Lee-Metford Rifle', slot: 'weapon', rarity: 2, bonus: { ranged: { attack: 6, damage: 5, range: 5, ammo: 10, kind: 'bullet' } }, desc: 'Magazine-fed, smokeless. Ten rounds before you need think about it.' }),
    I({ id: 'shashka', name: 'Cossack Shashka', slot: 'weapon', rarity: 2, bonus: { attack: 2, abilities: ['charge'] }, desc: 'Drawn and swung in a single motion, from the saddle.' }),
    I({ id: 'mauser_c96', name: 'Mauser C96', slot: 'weapon', rarity: 2, bonus: { ranged: { attack: 6, damage: 5, range: 4, ammo: 10, kind: 'bullet' }, attack: 1 }, desc: 'The broomhandle. Its wooden holster doubles as a stock.' }),
    I({ id: 'vril_rod', name: 'Vril Rod', slot: 'weapon', rarity: 4, bonus: { ranged: { attack: 8, damage: 6, range: 5, ammo: 99, kind: 'vril' }, casting: 3 }, desc: 'Taken from a Vril-ya sentinel. It hums your name.' }),
    I({ id: 'excalibur_replica', name: 'Blade of the Round Table', slot: 'weapon', rarity: 4, bonus: { attack: 3, damage: 2, attrs: { cha: 2 } }, desc: 'Not the real one, insists the British Museum. Then why does it shine?' }),
    // ── off hand ──
    I({ id: 'buckler', name: 'Targe', slot: 'offhand', rarity: 1, bonus: { defense: 2 }, desc: 'A Highland shield, studded and stubborn.' }),
    I({ id: 'tesla_shield', name: 'Tesla Coil Buckler', slot: 'offhand', rarity: 3, bonus: { defense: 2, resistance: 3 }, desc: 'Crackles when struck, and the striker regrets it.' }),
    I({ id: 'derringer', name: 'Derringer', slot: 'offhand', rarity: 1, bonus: { rangedAttack: 1, attack: 1 }, desc: 'Two shots, up a sleeve.' }),
    I({ id: 'grimoire', name: 'Annotated Grimoire', slot: 'offhand', rarity: 2, bonus: { casting: 4, spellDiscount: 10 }, desc: 'Someone has corrected the Latin in red ink, and the rituals in blood.' }),
    // ── head / body / feet ──
    I({ id: 'top_hat', name: 'Silk Top Hat', slot: 'head', rarity: 1, bonus: { attrs: { cha: 2 } }, desc: 'Lock & Co., St James’s. Opens doors.' }),
    I({ id: 'goggles', name: 'Smoked Brass Goggles', slot: 'head', rarity: 1, bonus: { rangedAttack: 1, vision: 1 }, desc: 'For aviators, welders and those who stare into Rifts.' }),
    I({ id: 'pickelhaube', name: 'Spiked Helmet', slot: 'head', rarity: 2, bonus: { defense: 2, attack: 1 }, desc: 'Prussian pattern, with the spike sharpened.' }),
    I({ id: 'greatcoat', name: 'Officer’s Greatcoat', slot: 'body', rarity: 1, bonus: { defense: 1, hp: 3 }, desc: 'Heavy wool, astrakhan collar, mud to the knee.' }),
    I({ id: 'chainmail_vest', name: 'Mail Waistcoat', slot: 'body', rarity: 2, bonus: { defense: 2, hp: 2 }, desc: 'Fine links under a brocade waistcoat. Very discreet. Very heavy.' }),
    I({ id: 'riding_boots', name: 'Riding Boots', slot: 'feet', rarity: 1, bonus: { moves: 2 }, desc: 'Spurs included.' }),
    I({ id: 'climbing_boots', name: 'Alpine Boots', slot: 'feet', rarity: 2, bonus: { abilities: ['mountaineer'], moves: 1 }, desc: 'Hobnailed for the Matterhorn, or the Mountains of Madness.' }),
    // ── neck / rings / curios ──
    I({ id: 'locket', name: 'Locket with a Portrait', slot: 'neck', rarity: 1, bonus: { hp: 3 }, desc: 'Someone is waiting at home. Worth staying alive for.' }),
    I({ id: 'mesmeric_pendant', name: 'Mesmeric Pendant', slot: 'neck', rarity: 2, bonus: { attrs: { cha: 2 }, diplomacy: 5 }, desc: 'Swing it slowly. Watch it. Agree.' }),
    I({ id: 'signet_ring', name: 'Signet Ring', slot: 'ring', rarity: 1, bonus: { gold: 3 }, desc: 'The seal of an old banking house. Credit, everywhere.' }),
    I({ id: 'vril_ring', name: 'Ring of Vril-Glass', slot: 'ring', rarity: 2, bonus: { resistance: 2, casting: 2 }, desc: 'Faintly luminous in the dark.' }),
    I({ id: 'ring_of_iron', name: 'Iron Ring of the Engineers', slot: 'ring', rarity: 1, bonus: { defense: 1, attrs: { str: 1 } }, desc: 'Forged, they say, from a fallen bridge.' }),
    I({ id: 'ring_of_gyges', name: 'Ring of Gyges', slot: 'ring', rarity: 4, bonus: { abilities: ['elusive'], defense: 2, attrs: { dex: 2 } }, desc: 'Turn the bezel inward and you are not quite there.' }),
    I({ id: 'pocket_watch', name: 'Repeater Pocket Watch', slot: 'trinket', rarity: 1, bonus: { speed: 1 }, desc: 'Breguet. Chimes the quarters. Never late.' }),
    I({ id: 'telescope', name: 'Field Telescope', slot: 'trinket', rarity: 1, bonus: { vision: 2 }, desc: 'Dollond of London, brass and leather.' }),
    I({ id: 'laudanum_flask', name: 'Silver Laudanum Flask', slot: 'trinket', rarity: 2, bonus: { abilities: ['regenerate'] }, desc: 'Takes the edge off. Takes most things off.' }),
    I({ id: 'brandy_flask', name: 'Hip Flask of Brandy', slot: 'trinket', rarity: 1, bonus: { attack: 1, hp: 1 }, desc: 'Dutch courage, French cognac.' }),
    I({ id: 'atlas_hollow', name: 'Atlas of the Hollow Earth', slot: 'trinket', rarity: 2, bonus: { abilities: ['darksight'], moves: 2 }, desc: 'Symmes’ own copy, his notes in the margins.' }),
    I({ id: 'phial_of_aether', name: 'Phial of Liquid Aether', slot: 'trinket', rarity: 3, bonus: { casting: 5, resistance: 1 }, desc: 'It weighs less than nothing. Mind the stopper.' }),
  ].map((i) => [i.id, i]),
) as Record<string, ItemDef>;

export function itemDef(id: string): ItemDef {
  const d = ITEMS[id];
  if (!d) throw new Error(`Unknown item ${id}`);
  return d;
}

/** Gold value of an item (for shops and selling). */
export function itemValue(id: string): number {
  return [0, 40, 90, 180, 360][itemDef(id).rarity];
}

export function setPieces(set: SetId): ItemDef[] {
  return Object.values(ITEMS).filter((i) => i.set === set);
}
