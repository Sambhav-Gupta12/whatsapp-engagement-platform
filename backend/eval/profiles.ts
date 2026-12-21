export const generationProfiles = {
  control: { temperature: 0.1, maxOutputTokens: 2000 },
  naturalness: { temperature: 0.4, maxOutputTokens: 2000 },
  efficiency: { temperature: 0.1, maxOutputTokens: 1000 },
} as const;

export type GenerationProfile = keyof typeof generationProfiles;

export function parseGenerationProfile(
  value: string | undefined,
): GenerationProfile {
  if (value === undefined) return 'control';
  if (Object.hasOwn(generationProfiles, value))
    return value as GenerationProfile;
  throw new Error(
    'Invalid generation profile; use control, naturalness, or efficiency',
  );
}
