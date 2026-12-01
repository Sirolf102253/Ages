/**
 * Dispatches: the news of the day, as each Power's own paper prints it, and
 * the choice it puts before the Luminary. A strike at the mills, a stranger
 * with a box, a comet, a beast on the moor, deserters at the gates, the
 * Brass Embassy's terms. Every dispatch ends with a choice that costs
 * nothing (and is taken if the paper goes unread).
 */
import type { RaceId } from './races';

/** What a choice does. Gold, aether and the rest are added (or taken); `mood` is unrest in the dispatch's city for some seasons. */
export interface Fx {
  gold?: number;
  aether?: number;
  /** Research points. */
  lore?: number;
  /** [unrest, seasons] in the city the dispatch concerns. */
  mood?: [number, number];
  /** Population (thousands) of that city. */
  pop?: number;
  /** Production stored in that city. */
  stored?: number;
  /** Troops raised at that city: 'tier1'…'tier4' of your own nation, or 'rival:tierN' of the rival's. */
  units?: string[];
  /** Experience for the Luminary. */
  xp?: number;
  /** A relic of at most this rarity for the strongroom. */
  item?: 1 | 2 | 3 | 4;
  reputation?: number;
  /** The rival's goodwill towards you. */
  goodwill?: number;
  /** A lair of this level appears near the city. */
  monsters?: number;
  /** A stretch of the map this many hexes across becomes known. */
  reveal?: number;
}

export interface DispatchChoice {
  label: string;
  fx: Fx;
  /** A gamble on top: with `chance`, `win` happens as well; otherwise `lose`. */
  gamble?: { chance: number; win: Fx; lose?: Fx; winText: string; loseText?: string };
  /** What the paper prints afterwards. */
  result: string;
}

/** What a dispatch needs to happen. */
export type Need = 'city' | 'coastal' | 'capital' | 'rival' | 'war' | 'luminary' | 'spells' | 'otherWorlds' | 'big';

export interface DispatchDef {
  id: string;
  headline: string;
  text: string[];
  needs: Need[];
  /** Only for these nations. */
  only?: RaceId[];
  weight?: number;
  choices: DispatchChoice[];
}

/** Each nation's paper. */
export const PAPERS: Record<RaceId, string> = {
  albion: 'The Morning Chronicle',
  electorate: 'Kreuzzeitung',
  tsardom: 'Novoye Vremya',
  agartha: 'The Vril Tablet',
  khem: 'The Herald of the Ennead',
  wisdom: 'The Sign and Witness',
  brine: 'The Tidings of Ys',
  undermere: 'The Undermere Gazette',
  sidereal: 'The Company Circular',
  republic: 'Le Petit Journal',
  morlock: 'The Shift Bulletin',
  mars: 'The Martian Communiqué',
  dragon: 'The Peking Gazette',
};

const D = (d: DispatchDef) => d;

/** In the text: {city}, {capital}, {rival}, {luminary}. */
export const DISPATCHES: DispatchDef[] = [
  D({
    id: 'strike', headline: 'STRIKE AT THE {CITY} MILLS', needs: ['city'],
    text: ['The mill-hands of {city} have downed tools, demanding a shilling more a week and Sundays off. The owners demand the cavalry. Both sides have written to this paper, at length, and both letters have been printed in full.'],
    choices: [
      { label: 'Meet the strikers’ demands', fx: { gold: -50, mood: [-10, 6] }, result: 'The mills of {city} reopen to cheering, and a shilling more a week.' },
      { label: 'Send in the troops', fx: { stored: 20, mood: [15, 6], reputation: -2 }, result: 'The mills of {city} reopen at bayonet-point. The work resumes; the grumbling does not stop.' },
      { label: 'Let it run its course', fx: { stored: -30, mood: [6, 3] }, result: 'After a hungry month the strike in {city} collapses, and nobody is pleased.' },
    ],
  }),
  D({
    id: 'influenza', headline: 'INFLUENZA IN {CITY}', needs: ['big'],
    text: ['A fever has broken out in the lower town of {city}. The physicians recommend quarantine, the clergy recommend prayer, and the undertakers recommend nothing at all, being busy.'],
    choices: [
      { label: 'Quarantine, and send physicians', fx: { gold: -60 }, result: 'The fever burns itself out behind the cordon round {city}.' },
      { label: 'Trust in Providence', fx: { pop: -1, mood: [10, 4] }, result: 'The bells of {city} toll all winter.' },
    ],
  }),
  D({
    id: 'harvest', headline: 'A HARVEST TO REMEMBER', needs: ['city'],
    text: ['The fields about {city} have given the best harvest in living memory. The granaries are full, the barns are full, and the price of bread has fallen so far that the bakers are petitioning for relief.'],
    choices: [
      { label: 'Keep it: fill the granaries', fx: { pop: 1 }, result: 'Bread is cheap in {city}, and the town grows fat on it.' },
      { label: 'Sell the surplus abroad', fx: { gold: 80 }, result: 'The grain of {city} goes abroad, and the treasury is the better for it.' },
    ],
  }),
  D({
    id: 'stranger', headline: 'A STRANGER WITH A BOX', needs: ['capital'],
    text: ['A gentleman in a travelling cloak, who gave his name as Mr Smith in a tone that invited no questions, has called at {capital} with a box he will open only for cash. He smells faintly of the sea, and of something that is not the sea.'],
    choices: [
      { label: 'Buy it, sight unseen (120 gold)', fx: { gold: -120, item: 2 }, gamble: { chance: 0.25, win: { item: 3 }, winText: 'There was a second, smaller box inside the first.' }, result: 'Mr Smith takes the money and is gone before the box is opened.' },
      { label: 'Show him the door', fx: {}, result: 'Mr Smith bows, and takes his box elsewhere. One wonders where.' },
    ],
  }),
  D({
    id: 'comet', headline: 'COMET OVER {CAPITAL}', needs: ['capital'],
    text: ['A comet has appeared low in the western sky over {capital}, with a tail like a lady’s scarf. The astronomers are delighted; the street-preachers are delighted for different reasons.'],
    choices: [
      { label: 'Fund the observatories (40 gold)', fx: { gold: -40, lore: 40 }, result: 'The observatories of {capital} publish their findings, at length, in Latin.' },
      { label: 'Proclaim it an omen of victory', fx: { mood: [-8, 4] }, result: 'Flags are hung from every window in {capital}, and the comet is cheered nightly.' },
    ],
  }),
  D({
    id: 'deserters', headline: 'DESERTERS AT THE GATES OF {CITY}', needs: ['city', 'war'],
    text: ['A company of {rival}’s soldiers, unpaid since the spring and unimpressed by their officers, has turned up at {city} asking for work. They have brought their rifles, and their appetites.'],
    choices: [
      { label: 'Enlist them', fx: { units: ['rival:tier1', 'rival:tier1'], reputation: -1 }, result: 'Two companies in foreign coats now drill at {city}, under a sergeant who speaks their language, more or less.' },
      { label: 'Hand them back to {rival}', fx: { goodwill: 10, reputation: -2 }, result: 'The deserters are returned to {rival}. Nobody asks what became of them.' },
      { label: 'Send them on their way', fx: { reputation: 2 }, result: 'The deserters are fed, and sent on their way with a week’s bread.' },
    ],
  }),
  D({
    id: 'seance', headline: 'THE SÉANCE CRAZE', needs: ['capital', 'spells'],
    text: ['Table-rapping has become the rage in {capital}. Every drawing room has its medium and every medium has her spirit guide, most of them Red Indian chiefs or Egyptian princesses. One or two may be genuine, which is worse.'],
    choices: [
      { label: 'License the mediums, and tax them', fx: { gold: 50 }, result: 'The mediums of {capital} pay their licence fees without complaint; the spirits had warned them.' },
      { label: 'Recruit the gifted ones', fx: { aether: 30, mood: [5, 4] }, result: 'Three mediums in {capital} turn out to be quite genuine. They are not happy about their new employment.' },
      { label: 'Ignore it', fx: {}, result: 'The craze in {capital} passes, as crazes do.' },
    ],
  }),
  D({
    id: 'envoy', headline: 'AN ENVOY BEARING GIFTS', needs: ['capital', 'rival'],
    text: ['{rival}’s ambassador has arrived at {capital} with a carriage of gifts, three secretaries and a great many questions. The gifts are very fine. The questions are very pointed.'],
    choices: [
      { label: 'Accept graciously', fx: { gold: 60, goodwill: 8 }, result: 'The gifts are accepted, the questions answered, and {rival} is pleased.' },
      { label: 'Accept the gifts, and answer nothing', fx: { gold: 60, goodwill: -6 }, result: 'The ambassador leaves {capital} lighter by a carriage and none the wiser.' },
      { label: 'Refuse them politely', fx: { reputation: 2 }, result: 'The gifts go back to {rival} with a very civil letter.' },
    ],
  }),
  D({
    id: 'expedition', headline: 'AN EXPEDITION TO THE INTERIOR', needs: ['capital'],
    text: ['A Major Fawcett (retired) proposes to lead an expedition into the unmapped country, with eight bearers, a theodolite and a great deal of confidence. He requires funds. He has always required funds.'],
    choices: [
      { label: 'Sponsor him (80 gold)', fx: { gold: -80, reveal: 7 }, gamble: { chance: 0.35, win: { item: 2 }, winText: 'He came back with more than maps.' }, result: 'The Major returns, thinner, with a sheaf of maps.' },
      { label: 'Decline', fx: {}, result: 'The Major goes to another patron, and is not heard of again.' },
    ],
  }),
  D({
    id: 'scandal', headline: 'SCANDAL! {LUMINARY} IN THE SOCIETY PAGES', needs: ['luminary'],
    text: ['A scurrilous rag has printed a story concerning {luminary}, a duchess, a hot-air balloon and a quantity of champagne. The story is denied in every particular, except the champagne.'],
    choices: [
      { label: 'Pay off the editor (60 gold)', fx: { gold: -60 }, result: 'The story is withdrawn, and the editor buys a house in the country.' },
      { label: 'Sue for libel', fx: {}, gamble: { chance: 0.5, win: { gold: 80, reputation: 2 }, lose: { gold: -80, reputation: -4 }, winText: 'The jury finds for {luminary}, with damages.', loseText: 'The jury finds for the defence. The balloon is produced in evidence.' }, result: 'The case is heard before a packed court.' },
      { label: 'Laugh it off', fx: { reputation: -2 }, result: '{luminary} is seen laughing at the opera. Society is not sure what to make of it.' },
    ],
  }),
  D({
    id: 'beast', headline: 'BEAST SIGHTED NEAR {CITY}', needs: ['city', 'luminary'],
    text: ['Something large has been taking sheep on the moor near {city}. The constable will not go out after dark, and he is the brave one. A reward has been offered; nobody has claimed it.'],
    choices: [
      { label: '{luminary} will hunt it personally', fx: { xp: 40 }, gamble: { chance: 0.3, win: { item: 2 }, winText: 'It had been guarding something.' }, result: '{luminary} comes back from the moor at dawn, and the sheep are safe.' },
      { label: 'Pay the hunters (50 gold)', fx: { gold: -50 }, result: 'The hunters of {city} bring in a hide, and their bill.' },
      { label: 'It is only a dog', fx: { monsters: 2, mood: [6, 4] }, result: 'It was not a dog. A lair has been found two miles from {city}.' },
    ],
  }),
  D({
    id: 'inventor', headline: 'AN INVENTOR SEEKS A PATRON', needs: ['city'],
    text: ['A Mr Tesla, or possibly a Mr Testa, has set up a laboratory in a disused gasworks at {city}, and asks for funds. The neighbours report lightning, indoors, and a smell of ozone and burnt hair.'],
    choices: [
      { label: 'Fund his laboratory (70 gold)', fx: { gold: -70, lore: 55 }, result: 'Mr Testa’s papers are read before the learned societies, who do not understand them.' },
      { label: 'Put him to work in the foundries', fx: { stored: 40 }, result: 'Mr Testa’s improvements double the output of the {city} foundries, and singe the foreman.' },
      { label: 'He is clearly mad', fx: {}, result: 'Mr Testa leaves {city} for the Americas.' },
    ],
  }),
  D({
    id: 'seam', headline: 'RICH SEAM STRUCK NEAR {CITY}', needs: ['city'],
    text: ['Miners at {city} have broken into a seam the like of which the oldest of them has never seen. The question is whether it goes to the Treasury or the forges, and the Treasury and the forges have both sent men.'],
    choices: [
      { label: 'Work it for the Treasury', fx: { gold: 90 }, result: 'The seam at {city} goes to the Treasury, and the Treasury is grateful.' },
      { label: 'Work it for the forges', fx: { stored: 60 }, result: 'The forges of {city} roar day and night.' },
    ],
  }),
  D({
    id: 'anarchists', headline: 'BOMB OUTRAGE IN {CITY}', needs: ['city'],
    text: ['A bomb has gone off outside the Exchange at {city}, killing a horse and badly frightening a bishop. A pamphlet found nearby denounces property, the state and, for some reason, the bishop.'],
    choices: [
      { label: 'Round up the usual suspects', fx: { mood: [-8, 3], reputation: -3 }, result: 'Forty arrests in {city}. Three of them may even have been anarchists.' },
      { label: 'A Royal Commission (50 gold)', fx: { gold: -50, mood: [-12, 6] }, result: 'The Commission sits in {city} for a year and recommends better street lighting.' },
      { label: 'Carry on as usual', fx: { mood: [8, 4] }, result: 'The Exchange at {city} reopens, behind sandbags.' },
    ],
  }),
  D({
    id: 'exhibition', headline: 'A GRAND EXHIBITION PROPOSED', needs: ['capital'],
    text: ['It is proposed to hold a Grand Exhibition of the Arts and Industries of All Nations at {capital}, in a palace of glass and iron to be built for the purpose. The architects have already been paid, which is never a good sign.'],
    choices: [
      { label: 'Hold it (100 gold)', fx: { gold: -100, reputation: 5, mood: [-10, 8] }, result: 'The Exhibition at {capital} is opened by a choir of a thousand voices, and the whole world comes to look.' },
      { label: 'The Treasury cannot spare it', fx: {}, result: 'The palace of glass is not built. The architects keep the money.' },
    ],
  }),
  D({
    id: 'ghost_ship', headline: 'A SHIP WITH NO CREW', needs: ['coastal'],
    text: ['A barque has drifted into the harbour at {city} with all sail set and not a soul aboard. The table in the captain’s cabin was laid for dinner. The dinner was still warm.'],
    choices: [
      { label: 'Salvage her', fx: { gold: 50 }, gamble: { chance: 0.45, win: { item: 2 }, lose: { monsters: 1 }, winText: 'Her captain’s strongbox was still aboard.', loseText: 'Her crew was aboard after all, in a manner of speaking.' }, result: 'The salvage crews go aboard at first light.' },
      { label: 'Burn her at her moorings', fx: { mood: [-5, 3] }, result: 'The barque burns all night in the harbour at {city}. No one goes near enough to hear the singing.' },
    ],
  }),
  D({
    id: 'ley_flare', headline: 'THE LEY-LINES FLARE', needs: ['city', 'spells'],
    text: ['The old straight tracks about {city} are glowing at night, and the standing stones hum. Cats will not cross the high street. The town’s one practising witch has left in a hurry.'],
    choices: [
      { label: 'Drink it in', fx: { aether: 40, mood: [6, 3] }, result: 'The glow fades as the aether is drawn off; the cats of {city} remain unconvinced.' },
      { label: 'Study it', fx: { lore: 30 }, result: 'The surveyors chart the flare at {city} and publish a map nobody can read.' },
    ],
  }),
  D({
    id: 'refugees', headline: 'REFUGEES FROM THE WAR', needs: ['city', 'war'],
    text: ['Columns of refugees from the lands of {rival} are coming down the roads to {city} with their carts, their children and their grandmothers. They ask for nothing but a roof, which is a great deal to ask.'],
    choices: [
      { label: 'Take them in', fx: { pop: 1, mood: [8, 6], reputation: 3 }, result: 'The refugees are housed in {city}, crowded and grateful.' },
      { label: 'Turn them away', fx: { reputation: -3 }, result: 'The road to {city} is closed. The refugees turn back.' },
    ],
  }),
  D({
    id: 'fire', headline: 'FIRE IN {CITY}', needs: ['city'],
    text: ['Fire broke out last night in the warehouses by the river at {city}, and by morning had taken three streets. The fire brigades, of which there are four, rival and mutually hostile, are demanding payment before they turn out.'],
    choices: [
      { label: 'Pay the fire brigades (40 gold)', fx: { gold: -40 }, result: 'The four brigades of {city} put out the fire together, and then fight each other.' },
      { label: 'Let it burn out', fx: { stored: -40, pop: -0.5 }, result: 'The fire at {city} burns out on its own, three days later.' },
    ],
  }),
  D({
    id: 'aether_quake', headline: 'AETHER-QUAKE SHAKES {CITY}', needs: ['city', 'otherWorlds'],
    text: ['The ground at {city} heaved for a full minute last night, and for that minute the sky above it was the wrong colour. Chimneys are down all over the town. The Rift-watchers say it will happen again.'],
    choices: [
      { label: 'Shore up the town (60 gold)', fx: { gold: -60 }, result: '{city} is shored up with timber and iron, and waits.' },
      { label: 'Study the tremors', fx: { lore: 35, pop: -0.5, mood: [6, 3] }, result: 'The tremors at {city} are recorded with great precision, as the houses fall.' },
    ],
  }),
  // ── the nations' own ──
  D({
    id: 'lamp_oil', headline: 'LAMP-OIL AT TEN SHILLINGS', needs: ['capital'], only: ['undermere'], weight: 2,
    text: ['The price of lamp-oil at the Spindle Wharf exchange has reached ten shillings the pint. The poorer streets are going dark one by one, and in Undermere the dark is not empty.'],
    choices: [
      { label: 'Subsidise the lamps (70 gold)', fx: { gold: -70, mood: [-6, 4] }, result: 'The lamps burn on in every street of {capital}, at public expense.' },
      { label: 'Ask the Brass Embassy', fx: { mood: [-10, 6], reputation: -4, aether: 15 }, result: 'The Embassy obliges at once. The terms will follow.' },
      { label: 'Ration the light', fx: { mood: [12, 6] }, result: 'The lamps of {capital} burn three hours a night. Things are heard in the streets.' },
    ],
  }),
  D({
    id: 'bells_of_ys', headline: 'THE BELLS OF YS ARE RINGING', needs: ['coastal'], only: ['brine'], weight: 2,
    text: ['The drowned bells of Ys have rung beneath the harbour of {city} for three nights running. When the bells ring, the drowned come up out of the sea to see who has called them.'],
    choices: [
      { label: 'Answer the bells', fx: { units: ['tier2'] }, result: 'They came up out of the harbour at {city} at the turn of the tide, and they have stayed.' },
      { label: 'Feast the drowned (50 gold)', fx: { gold: -50, mood: [-10, 6] }, result: 'A feast is laid on the shore at {city}, and in the morning the plates are clean.' },
      { label: 'Let them ring', fx: { mood: [5, 3] }, result: 'The bells of {city} fall silent at last.' },
    ],
  }),
  D({
    id: 'tomb_robbers', headline: 'ROBBERS IN THE NECROPOLIS', needs: ['city', 'luminary'], only: ['khem'], weight: 2,
    text: ['Robbers have broken into the necropolis at {city} and carried off the grave-goods of a minor prince of the Fifth Dynasty, who is not pleased, and has said so.'],
    choices: [
      { label: '{luminary} will hunt them down', fx: { xp: 25 }, gamble: { chance: 0.5, win: { item: 2 }, winText: 'The prince’s grave-goods are recovered, and some that were never his.' }, result: 'The robbers are found, and made an example of.' },
      { label: 'Let the curse do its work', fx: { mood: [-6, 4], reputation: -1 }, result: 'The robbers of {city} die one by one, in the manner prescribed.' },
    ],
  }),
  D({
    id: 'agm', headline: 'THE ANNUAL GENERAL MEETING', needs: ['capital'], only: ['sidereal'], weight: 2,
    text: ['The proprietors of the Sidereal Company meet at {capital} for the annual general meeting, in a mood that the Chairman describes as robust. The question before the meeting is the dividend.'],
    choices: [
      { label: 'Declare a dividend (100 gold)', fx: { gold: -100, reputation: 3, mood: [-12, 8] }, result: 'The dividend is declared, and the proprietors of {capital} sing the Company song.' },
      { label: 'Retain the earnings', fx: { gold: 60, mood: [8, 6] }, result: 'The earnings are retained. The proprietors of {capital} retain their opinions.' },
    ],
  }),
  D({
    id: 'mammoths', headline: 'THE MAMMOTHS ARE MOVING', needs: ['city'], only: ['tsardom'], weight: 2,
    text: ['The great herds are moving south past {city}, as they do once in a generation. The ground shakes for three days, and every man in the district has taken down his rifle.'],
    choices: [
      { label: 'Hunt them', fx: { gold: 60, pop: 0.5 }, result: 'Ivory and meat for all of {city}; there will be feasting until spring.' },
      { label: 'Let them pass in peace', fx: { mood: [-6, 4], aether: 10 }, result: 'The herds pass {city} untroubled, and the old women say it is lucky.' },
    ],
  }),
  D({
    id: 'gunworks', headline: 'STRIKE AT THE GUN-WORKS', needs: ['city'], only: ['electorate'], weight: 2,
    text: ['The workers of the great gun-works at {city} have struck for the eight-hour day. The directors point out that guns do not make themselves. The workers point out that, at present, neither do they.'],
    choices: [
      { label: 'Concede the eight hours', fx: { gold: -60, mood: [-8, 6] }, result: 'The furnaces at {city} are lit again, for eight hours a day.' },
      { label: 'The State will not be dictated to', fx: { stored: -40, mood: [12, 4] }, result: 'The strike at {city} is broken. The guns are late.' },
    ],
  }),
  D({
    id: 'royal_commission', headline: 'ROYAL COMMISSION ON THE RENDING REPORTS', needs: ['capital', 'spells'], only: ['albion'], weight: 2,
    text: ['After ten years and forty volumes, the Royal Commission into the Rending has reported. Its conclusions are alarming, its recommendations expensive, and its appendices, it is said, have driven two clerks mad.'],
    choices: [
      { label: 'Publish it in full', fx: { lore: 60, mood: [6, 4] }, result: 'The report is published. The appendices sell surprisingly well.' },
      { label: 'Bury it, and keep the appendices', fx: { aether: 25, reputation: -2 }, result: 'The report is not published. The appendices are kept in a locked room in {capital}.' },
    ],
  }),
  D({
    id: 'dreaming', headline: 'THE DREAMING SPREADS', needs: ['city'], only: ['wisdom'], weight: 2,
    text: ['Half of {city} now dreams the same dream each night, of a city under the sea with angles that are wrong. The other half lies awake listening to them.'],
    choices: [
      { label: 'Sedate the city (40 gold)', fx: { gold: -40 }, result: 'Laudanum is issued in {city}, and the dreams fade, mostly.' },
      { label: 'Encourage the dreamers', fx: { aether: 35, mood: [10, 6] }, result: 'The dreamers of {city} sleep longer every night, and wake less.' },
    ],
  }),
  D({
    id: 'surface_men', headline: 'SURFACE-DWELLERS IN THE GALLERIES', needs: ['city'], only: ['agartha'], weight: 2,
    text: ['A party of surface explorers, Norwegians by their beards, has blundered into the galleries near {city} with lanterns, a sledge and a gramophone. They are very cold, and very lost.'],
    choices: [
      { label: 'Study them', fx: { lore: 50, reputation: -3 }, result: 'The Norwegians are studied at length at {city}. Their gramophone is studied at greater length.' },
      { label: 'Guide them home', fx: { reputation: 4 }, result: 'The Norwegians are led back to the surface, where nobody believes them.' },
      { label: 'Recruit them', fx: { units: ['tier1'] }, result: 'The Norwegians settle in {city}, and grow beards of extraordinary length.' },
    ],
  }),
];

export function dispatchDef(id: string): DispatchDef | undefined {
  return DISPATCHES.find((d) => d.id === id);
}
