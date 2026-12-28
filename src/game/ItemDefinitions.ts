import { EntityId, GuidanceTip, ItemDefinition, ItemType } from '../types/game';

export const ITEM_DEFINITIONS: Record<ItemType, ItemDefinition> = {
  key: {
    type: 'key',
    name: 'Brass Key',
    description: 'Unlocks the chamber door it was found for.',
    maxCharge: 1,
    consumable: true,
  },
  lighter: {
    type: 'lighter',
    name: 'Lighter',
    description: 'Warm pocket flame for dark rooms. Burns fuel slowly.',
    maxCharge: 100,
    preRunCostKnobs: 50,
    shopCostGold: 50,
  },
  flashlight: {
    type: 'flashlight',
    name: 'Flashlight',
    description: 'Strong focused beam. Recharge with batteries found in drawers.',
    maxCharge: 100,
    preRunCostKnobs: 100,
    shopCostGold: 150,
  },
  candle: {
    type: 'candle',
    name: 'Wax Candle',
    description: 'Soft ambient glow. Snuffs itself out when danger is close!',
    maxCharge: 100,
    shopCostGold: 100,
  },
  lockpick: {
    type: 'lockpick',
    name: 'Lockpick',
    description: 'Instantly unlocks a locked chamber door.',
    maxCharge: 2,
    preRunCostKnobs: 50,
    shopCostGold: 80,
    consumable: true,
  },
  vitamins: {
    type: 'vitamins',
    name: 'Stimulant Tonic',
    description: 'A surge of speed and a little healing for hard chases.',
    maxCharge: 3,
    preRunCostKnobs: 75,
    shopCostGold: 100,
    consumable: true,
  },
  bandage: {
    type: 'bandage',
    name: 'Bandage Pack',
    description: 'Restores 35 HP when applied.',
    maxCharge: 1,
    shopCostGold: 60,
    consumable: true,
  },
  battery: {
    type: 'battery',
    name: 'Battery',
    description: 'Automatically recharges your Flashlight (+45%).',
    maxCharge: 1,
    consumable: true,
  },
  crucifix: {
    type: 'crucifix',
    name: 'Ward Charm',
    description: 'Hold it when a monster strikes to shatter the blow in blue light.',
    maxCharge: 1,
    shopCostGold: 250,
    consumable: true,
  },
};

export const GUIDANCE: Record<EntityId | 'general', GuidanceTip> = {
  gale: {
    entity: 'gale',
    title: 'The Gale caught you...',
    lines: [
      'When the lights flicker, a howling gust is racing down the corridor toward you.',
      'Duck into any wardrobe and stay still until it tears past and shatters the bulbs.',
      'In the Conservatory there are no lights to warn you. Listen for the rising wind.',
    ],
  },
  tollwraith: {
    entity: 'tollwraith',
    title: 'The Tollwraith rang you out...',
    lines: [
      'It does not leave after one pass. It rebounds two to four times.',
      'Hide between bounces. Step out briefly when it reverses, then hide again.',
    ],
  },
  whisperling: {
    entity: 'whisperling',
    title: 'The Whisperling got behind you...',
    lines: [
      'In dark rooms, a sharp "psst!" means something is right behind you.',
      'Spin around and look straight at it within a couple of seconds to send it back.',
    ],
  },
  gazers: {
    entity: 'gazers',
    title: 'The Gazers drank you in...',
    lines: [
      'Never stare at the violet cluster. Walk past watching the floor or the side walls.',
      'Its chime changes when it notices you. Keep your view turned away.',
    ],
  },
  hush: {
    entity: 'hush',
    title: 'Hush pushed you out...',
    lines: [
      'You stayed in a wardrobe too long. Your screen pulses red when it is about to happen.',
      'Leave before the whispers reach their peak, and re-hide only when danger returns.',
    ],
  },
  inkbound: {
    entity: 'inkbound',
    title: 'The Inkbound swallowed you...',
    lines: [
      'Sprint, stay ahead of the black ooze, and crouch under fallen beams.',
      'Follow the cyan Lantern Beacon doors. They open for you as you approach.',
    ],
  },
  warden: {
    entity: 'warden',
    title: 'The Warden found you...',
    lines: [
      'The Warden is blind, but its hearing is razor sharp. Crouch to stay silent.',
      'When hiding near it, match the Q / E heartbeat prompts or it will pull you out.',
    ],
  },
  stillwalker: {
    entity: 'stillwalker',
    title: 'The Stillwalker turned you around...',
    lines: [
      'When the corridor frosts cyan, obey the flashing order immediately.',
      'Face the direction it tells you. Walking the wrong way is lethal.',
    ],
  },
  thornbind: {
    entity: 'thornbind',
    title: 'Thornbind held you fast...',
    lines: [
      'Dark thorny moss hides in the Conservatory. Use a light to spot it.',
      'Stepping onto it pins you in place for a few seconds.',
    ],
  },
  pip: {
    entity: 'pip',
    title: 'Pip got you...',
    lines: ['A tiny spider leaps from drawers. It bites lightly, but low HP makes that deadly.'],
  },
  mimic: {
    entity: 'mimic',
    title: 'The Mimic Door fooled you...',
    lines: [
      'Two plaques sit side by side. Only one of them carries the number after the room you are in.',
      'If one plaque is scratched and growls, it is the mimic. Leave it alone.',
    ],
  },
  general: {
    entity: 'general',
    title: 'Hollowmere claimed you...',
    lines: [
      'Watch the lights, listen for audio cues, and work with your party. Good luck, guest.',
    ],
  },
};

export interface BestiaryEntry {
  id: EntityId;
  name: string;
  threat: 'Lethal' | 'Boss' | 'Hazard' | 'Annoyance';
  cue: string;
  counterplay: string;
}

export const BESTIARY: BestiaryEntry[] = [
  {
    id: 'gale',
    name: 'The Gale',
    threat: 'Lethal',
    cue: 'Lights flicker, then a howling gust rises down the corridor.',
    counterplay: 'Hide in a wardrobe until it tears past and shatters the bulbs.',
  },
  {
    id: 'tollwraith',
    name: 'Tollwraith',
    threat: 'Lethal',
    cue: 'A hollow bell-toll repeats from behind you.',
    counterplay: 'Hide, step out between rebounds to reset it, then hide again.',
  },
  {
    id: 'whisperling',
    name: 'Whisperling',
    threat: 'Lethal',
    cue: 'A sharp whispered "psst!" in dark rooms.',
    counterplay: 'Turn and look straight at it within a couple of seconds.',
  },
  {
    id: 'gazers',
    name: 'The Gazers',
    threat: 'Lethal',
    cue: 'A violet glow and shimmering hum inside a room.',
    counterplay: 'Do not look at them. Walk past watching the floor.',
  },
  {
    id: 'hush',
    name: 'Hush',
    threat: 'Hazard',
    cue: 'Red pulse and whispers inside a wardrobe.',
    counterplay: 'Leave the wardrobe before Hush pushes you out.',
  },
  {
    id: 'inkbound',
    name: 'The Inkbound',
    threat: 'Boss',
    cue: 'Black ooze floods the corridor and a wet pounding chases you.',
    counterplay: 'Sprint, crouch under beams, and follow the cyan Lantern Beacon.',
  },
  {
    id: 'warden',
    name: 'The Warden',
    threat: 'Boss',
    cue: 'Heavy footsteps and wet breathing in the Archive and Dynamo Room.',
    counterplay: 'Crouch to stay silent. Match the Q / E beats if it checks your wardrobe.',
  },
  {
    id: 'stillwalker',
    name: 'Stillwalker',
    threat: 'Lethal',
    cue: 'The corridor frosts cyan and flashes TURN AROUND or RUN FORWARD.',
    counterplay: 'Obey the flashing order every time it changes.',
  },
  {
    id: 'thornbind',
    name: 'Thornbind',
    threat: 'Hazard',
    cue: 'Dark thorny moss patches across Conservatory floors.',
    counterplay: 'Light the floor ahead and step around the thorns.',
  },
  {
    id: 'pip',
    name: 'Pip',
    threat: 'Annoyance',
    cue: 'A tiny spider leaps out of a drawer.',
    counterplay: 'Costs 5 HP. Keep bandages handy when you are low.',
  },
  {
    id: 'mimic',
    name: 'Mimic Door',
    threat: 'Hazard',
    cue: 'Two door plaques side by side; one is scratched and growls.',
    counterplay: 'Open only the plaque showing the next number.',
  },
];
