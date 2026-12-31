export type SoundPack = "wood" | "glass" | "off";
export type CoachMood = "cheerful" | "sassy" | "critical";
export type BoardTheme = "slate" | "tournament" | "walnut";

export interface UserPreferences {
  soundPack: SoundPack;
  volume: number;
  muted: boolean;
  animationsEnabled: boolean;
  voiceDictation: boolean;
  coachMood: CoachMood;
  boardTheme: BoardTheme;
}

export const DEFAULT_USER_PREFS: UserPreferences = {
  soundPack: "wood",
  volume: 0.7,
  muted: false,
  animationsEnabled: true,
  voiceDictation: false,
  coachMood: "cheerful",
  boardTheme: "slate",
};

const STORAGE_KEY = "chessley_user_prefs";

export function loadUserPrefs(): UserPreferences {
  if (typeof window === "undefined") return DEFAULT_USER_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_USER_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      soundPack:
        parsed.soundPack === "wood" || parsed.soundPack === "glass" || parsed.soundPack === "off"
          ? parsed.soundPack
          : DEFAULT_USER_PREFS.soundPack,
      volume:
        typeof parsed.volume === "number"
          ? Math.max(0, Math.min(1, parsed.volume))
          : DEFAULT_USER_PREFS.volume,
      muted: Boolean(parsed.muted),
      animationsEnabled:
        typeof parsed.animationsEnabled === "boolean"
          ? parsed.animationsEnabled
          : DEFAULT_USER_PREFS.animationsEnabled,
      voiceDictation: Boolean(parsed.voiceDictation),
      coachMood:
        parsed.coachMood === "cheerful" ||
        parsed.coachMood === "sassy" ||
        parsed.coachMood === "critical"
          ? parsed.coachMood
          : DEFAULT_USER_PREFS.coachMood,
      boardTheme:
        parsed.boardTheme === "slate" ||
        parsed.boardTheme === "tournament" ||
        parsed.boardTheme === "walnut"
          ? parsed.boardTheme
          : DEFAULT_USER_PREFS.boardTheme,
    };
  } catch {
    return DEFAULT_USER_PREFS;
  }
}

export function saveUserPrefs(prefs: UserPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}
