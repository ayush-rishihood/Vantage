export interface VantageAvatar {
  id: string;
  label: string;
  bg: string;
  fg: string;
  accent: string;
}

export const VANTAGE_AVATARS: VantageAvatar[] = [
  { id: 'glacier', label: 'Glacier Ink', bg: '#DBEAFE', fg: '#102A63', accent: '#2563EB' },
  { id: 'obsidian', label: 'Obsidian', bg: '#0F172A', fg: '#F8FAFC', accent: '#60A5FA' },
  { id: 'indigo', label: 'Indigo Wave', bg: '#E0E7FF', fg: '#1E1B4B', accent: '#4F46E5' },
  { id: 'ember', label: 'Volcanic Ember', bg: '#1E1B2E', fg: '#F8FAFC', accent: '#F97316' },
  { id: 'teal', label: 'Deep Water', bg: '#CCFBF1', fg: '#134E4A', accent: '#0D9488' },
  { id: 'crimson', label: 'Magma Core', bg: '#1F1218', fg: '#FFF1F2', accent: '#E11D48' },
];

export function getAvatarStyle(avatarUrlOrId?: string): VantageAvatar {
  return (
    VANTAGE_AVATARS.find((a) => a.id === avatarUrlOrId) ?? VANTAGE_AVATARS[0]
  );
}
