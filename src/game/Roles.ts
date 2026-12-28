import { PlayerRole } from '../types/game';

export interface RoleInfo {
  label: string;
  color: string;
  icon: string;
  tagline: string;
  ability: string;
  abilityDesc: string;
  cooldown: number;
}

export const ROLE_INFO: Record<PlayerRole, RoleInfo> = {
  runner: {
    label: 'Runner',
    color: '#22d3ee',
    icon: '⚡',
    tagline: 'Fast on her feet. Built to outrun trouble.',
    ability: 'Second Wind',
    abilityDesc: 'Burst of speed and full stamina for 4 seconds.',
    cooldown: 18,
  },
  medic: {
    label: 'Medic',
    color: '#4ade80',
    icon: '✚',
    tagline: 'Keeps the whole party breathing.',
    ability: 'Field Dressing',
    abilityDesc: 'Heal the nearest teammate within 3.5m for 30 HP (self: 15 HP).',
    cooldown: 20,
  },
  locksmith: {
    label: 'Locksmith',
    color: '#fbbf24',
    icon: '🔑',
    tagline: 'Knows how locks think.',
    ability: 'Pick Lock',
    abilityDesc: 'Open a locked door within 3.5m without a key.',
    cooldown: 25,
  },
  lookout: {
    label: 'Lookout',
    color: '#a78bfa',
    icon: '◉',
    tagline: 'Eyes on everything, even through walls.',
    ability: 'Sense Radar',
    abilityDesc: '7 seconds of radar showing monsters and teammates around you.',
    cooldown: 25,
  },
};

export const ROLE_ORDER: PlayerRole[] = ['runner', 'medic', 'locksmith', 'lookout'];

export const BASE_CONTROLS: { key: string; action: string }[] = [
  { key: 'T', action: 'Ping a location for the party' },
  { key: 'G', action: 'Give your selected item to the nearest teammate' },
  { key: 'Y', action: 'Emote (cycles wave / point / shrug / dance)' },
  { key: 'Enter', action: 'Team chat' },
  { key: 'Hold Tab', action: 'Party roster & abilities' },
];
