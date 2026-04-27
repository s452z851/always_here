// ---------------------------------------------------------------------------
// Shared types for Always Here data layer
// ---------------------------------------------------------------------------

/**
 * Structured personality profile extracted by the AI agent from photos + description.
 * This drives personalised scene design, action selection, and conversational responses.
 */
export interface PetPersonality {
  /** Breed or mix description, e.g. "Golden Retriever mix" */
  breed: string;
  /** Physical size category */
  size: "small" | "medium" | "large";
  /** Overall activity level */
  energyLevel: "calm" | "moderate" | "energetic";
  /** Activities this specific pet loved, e.g. ["chasing balls", "swimming"] */
  favoriteActivities: string[];
  /** Character traits, e.g. ["curious", "gentle", "playful"] */
  personalityTraits: string[];
  /** Coat / fur description for visual prompts, e.g. "fluffy golden fur, floppy ears" */
  coatDescription: string;
  /** Any distinctive quirks or behaviours, e.g. "always carried a toy to greet guests" */
  quirks: string;
}

/** Core pet profile — built during onboarding, persisted to localStorage */
export interface EternalProfile {
  name: string;
  description: string;       // user's free-text description of the pet
  petImageUrl: string;       // generated illustration — used for UI display
  originalPhotoUrl?: string; // user's original photo as base64 — used as Seedance reference for identity consistency
  createdAt: string;         // ISO date string
  /** Structured personality extracted by the AI agent (may be absent for older profiles) */
  personality?: PetPersonality;
}

/** One entry in the daily watch journal */
export interface JournalEntry {
  date: string;              // ISO date string (day granularity)
  sceneId: string;
  narrativeEn: string;
  narrativeZh: string;
  videoUrl?: string;
  speechUrl?: string;        // Seed Speech audio narration
  watchedAt: string;         // ISO datetime
}

/** A built-in scene from the scene library */
export interface Scene {
  id: string;
  timeOfDay: "dawn" | "morning" | "afternoon" | "golden-hour" | "dusk" | "night";
  labelEn: string;
  labelZh: string;
  mood: "peaceful" | "playful" | "curious" | "joyful" | "serene";
  isGazeScene: boolean;
  /** Appended to the action prompt when generating video for this scene */
  scenePrompt: string;
}

/** A single conversational exchange with the pet */
export interface PetMessage {
  id: string;
  from: "user" | "pet";
  text: string;
  videoUrl?: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// localStorage keys
// ---------------------------------------------------------------------------
export const STORAGE_KEYS = {
  profile:           "always_here_profile",
  journal:           "always_here_journal",
  /** id of the last generated scene */
  todayScene:        "always_here_today_scene",
  /** ISO date (YYYY-MM-DD) of last generation */
  todayDate:         "always_here_today_date",
  /** time-of-day slot when last generation ran */
  todayTimePeriod:   "always_here_today_time_period",
  /** cached narrative texts from last generation */
  todayNarrativeZh:  "always_here_today_narrative_zh",
  todayNarrativeEn:  "always_here_today_narrative_en",
  /** cached video URL from last generation */
  todayVideo:        "always_here_today_video",
  /** cached Seedream scene image URL */
  todaySceneImage:   "always_here_today_scene_image",
  /** cached Seed Speech audio URL */
  todaySpeech:       "always_here_today_speech",
  /** conversation history (array of PetMessage) */
  conversation:      "always_here_conversation",
} as const;

// ---------------------------------------------------------------------------
// Pet action library — used for video generation (Seedance)
// These are deliberately motion-rich and avoid any camera-facing poses.
// Each string is a present-continuous action description.
// ---------------------------------------------------------------------------
export const PET_ACTIONS = [
  // Running / chasing
  "sprinting full speed across an open meadow, ears flying back, tail streaming behind",
  "chasing a butterfly through the grass, leaping and twisting with each flutter",
  "zooming in wide happy circles around a tree, kicking up dirt with each turn",
  "bounding uphill through tall golden grass, launching off the ground with every stride",
  "galloping along a winding path, paws barely touching the earth",
  "chasing its own tail in fast spinning circles, getting dizzy and stopping to shake",
  "racing along the edge of a stream, splashing water with each bounding step",
  // Playing
  "tossing a stick into the air and catching it mid-fall, tail wagging furiously",
  "rolling joyfully in the grass on its back, legs kicking in all directions",
  "pouncing on a fallen leaf, batting it across the ground with both paws",
  "digging enthusiastically with both front paws, nose buried in the loose earth",
  "leaping up to snap at a floating dandelion seed, landing and immediately jumping again",
  "shaking a large stick side to side, trotting with it proudly in its mouth",
  // Exploring
  "trotting nose-down through wildflowers, zigzagging to follow an interesting scent",
  "pushing through tall reeds along a riverbank, splashing with each step",
  "sniffing rapidly along a mossy log, tail wagging in quick nervous beats",
  "scrambling up a gentle rocky slope, paws scrabbling for grip",
  // Water
  "splashing through a shallow stream, leaping from stone to stone",
  "paddling in circles in a calm pond, nose just above the water surface",
  "shaking off water vigorously after a swim, droplets flying in a wide arc",
  // Joyful general motion
  "leaping over a small wooden fence again and again for the pure joy of it",
  "running at full speed toward the horizon, getting smaller and smaller in the frame",
  "bounding through autumn leaves, scattering them in a golden explosion with each jump",
  "trotting briskly along a dirt path with a spring in every step, ears bouncing",
] as const;

export function pickPetAction(personality?: PetPersonality): string {
  // If we have personality data, bias toward activities this pet actually loved
  if (personality?.favoriteActivities?.length) {
    // 40% chance to use a personality-matched action
    if (Math.random() < 0.4) {
      const activity = personality.favoriteActivities[
        Math.floor(Math.random() * personality.favoriteActivities.length)
      ];
      // Map known activities to matching action descriptions
      const matches = PET_ACTIONS.filter(a =>
        activity.toLowerCase().split(" ").some(word => word.length > 3 && a.includes(word))
      );
      if (matches.length > 0) {
        return matches[Math.floor(Math.random() * matches.length)];
      }
    }
  }
  return PET_ACTIONS[Math.floor(Math.random() * PET_ACTIONS.length)];
}

// ---------------------------------------------------------------------------
// Built-in scene library — 20 pre-designed locations
// ---------------------------------------------------------------------------
export const SCENE_LIBRARY: Scene[] = [
  { id: "morning-meadow",    timeOfDay: "morning",      labelEn: "Morning Meadow",       labelZh: "清晨草地",     mood: "peaceful",  isGazeScene: false, scenePrompt: "in a dewy morning meadow, soft golden sunrise light filtering through tall grass" },
  { id: "sunlit-garden",     timeOfDay: "morning",      labelEn: "Sunlit Garden",         labelZh: "阳光花园",     mood: "joyful",    isGazeScene: false, scenePrompt: "in a cozy garden full of blooming flowers, warm morning sunlight, butterflies nearby" },
  { id: "forest-path",       timeOfDay: "morning",      labelEn: "Forest Path",           labelZh: "森林小径",     mood: "curious",   isGazeScene: false, scenePrompt: "on a mossy winding forest path, dappled light through green leaves" },
  { id: "golden-field",      timeOfDay: "afternoon",    labelEn: "Golden Field",          labelZh: "金色田野",     mood: "playful",   isGazeScene: false, scenePrompt: "in a vast golden wheat field, bright afternoon sunshine, gentle breeze" },
  { id: "riverside",         timeOfDay: "afternoon",    labelEn: "Gentle Riverside",      labelZh: "河边",         mood: "serene",    isGazeScene: false, scenePrompt: "by a clear shallow stream, smooth pebbles, soft afternoon light on the water" },
  { id: "wildflower-hill",   timeOfDay: "afternoon",    labelEn: "Wildflower Hill",       labelZh: "野花山坡",     mood: "joyful",    isGazeScene: false, scenePrompt: "on a gentle hill covered in wildflowers — lavender, daisies, poppies — warm sunlight" },
  { id: "old-oak-shade",     timeOfDay: "afternoon",    labelEn: "Old Oak Shade",         labelZh: "老橡树下",     mood: "peaceful",  isGazeScene: false, scenePrompt: "resting in the cool shade of an ancient oak tree, soft light filtering through leaves" },
  { id: "golden-hour-cliff", timeOfDay: "golden-hour",  labelEn: "Clifftop at Sunset",    labelZh: "悬崖日落",     mood: "serene",    isGazeScene: false, scenePrompt: "on a gentle grassy clifftop overlooking the sea, spectacular golden hour light, warm glowing sky" },
  { id: "autumn-forest",     timeOfDay: "golden-hour",  labelEn: "Autumn Forest",         labelZh: "秋日树林",     mood: "peaceful",  isGazeScene: false, scenePrompt: "in an autumn forest, golden and amber leaves drifting down, warm low sunlight" },
  { id: "beach-at-dusk",     timeOfDay: "dusk",         labelEn: "Beach at Dusk",         labelZh: "黄昏海滩",     mood: "serene",    isGazeScene: false, scenePrompt: "on a quiet sandy beach at dusk, soft pink and orange sky, gentle waves" },
  { id: "lavender-field",    timeOfDay: "golden-hour",  labelEn: "Lavender Field",        labelZh: "薰衣草田",     mood: "peaceful",  isGazeScene: false, scenePrompt: "in a vast purple lavender field, golden evening light, soft warm glow" },
  { id: "cozy-porch",        timeOfDay: "dusk",         labelEn: "Cozy Porch",            labelZh: "温暖门廊",     mood: "peaceful",  isGazeScene: false, scenePrompt: "on a warm wooden porch surrounded by potted plants, lantern glow, dusk sky" },
  { id: "snowy-garden",      timeOfDay: "morning",      labelEn: "Snowy Garden",          labelZh: "雪中花园",     mood: "curious",   isGazeScene: false, scenePrompt: "in a quiet snow-covered garden, soft winter light, delicate snowflakes falling" },
  { id: "rainy-window",      timeOfDay: "afternoon",    labelEn: "Rainy Afternoon",       labelZh: "雨天午后",     mood: "peaceful",  isGazeScene: false, scenePrompt: "in a cozy cottage interior, rain pattering against the window, warm fireplace glow" },
  { id: "cherry-blossom",    timeOfDay: "morning",      labelEn: "Cherry Blossom Path",   labelZh: "樱花小路",     mood: "joyful",    isGazeScene: false, scenePrompt: "beneath a tunnel of cherry blossom trees, pink petals drifting, soft spring morning light" },
  { id: "starlit-field",     timeOfDay: "night",        labelEn: "Starlit Field",         labelZh: "星空草原",     mood: "serene",    isGazeScene: false, scenePrompt: "in an open field under a brilliant starry sky, milky way visible, cool night air" },
  { id: "waterfall-glade",   timeOfDay: "afternoon",    labelEn: "Waterfall Glade",       labelZh: "瀑布林地",     mood: "curious",   isGazeScene: false, scenePrompt: "near a small sparkling waterfall in a lush green glade, misty light, dragonflies" },
  { id: "sunflower-field",   timeOfDay: "golden-hour",  labelEn: "Sunflower Field",       labelZh: "向日葵田",     mood: "joyful",    isGazeScene: false, scenePrompt: "in a tall sunflower field, golden hour light making everything glow warm orange" },
  { id: "mountain-meadow",   timeOfDay: "dawn",         labelEn: "Mountain Meadow",       labelZh: "山顶晨雾",     mood: "serene",    isGazeScene: false, scenePrompt: "in an alpine meadow at dawn, soft mist between distant peaks, first light touching the grass" },
  { id: "gaze-golden-field", timeOfDay: "golden-hour",  labelEn: "A Moment of Recognition", labelZh: "对视的瞬间", mood: "joyful",    isGazeScene: true,  scenePrompt: "in a golden sunlit field, looking directly toward you with bright loving eyes, tail wagging gently" },
];
