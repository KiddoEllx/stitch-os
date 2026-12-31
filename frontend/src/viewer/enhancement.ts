export const controls = [
  ["brightness", "Brightness", -1, 1],
  ["contrast", "Contrast", 0, 2],
  ["saturation", "Saturation", 0, 2],
  ["gamma", "Gamma", 0.25, 4],
  ["sharpness", "Sharpness", 0, 2],
] as const;
export type Channel = (typeof controls)[number][0];
export type Noise = Readonly<{
  method: "bilateral" | "median";
  strength: number;
}>;
export type Enhancement = Readonly<Record<Channel, number> & { noise?: Noise }>;
export const neutral: Enhancement = Object.freeze({
  brightness: 0,
  contrast: 1,
  saturation: 1,
  gamma: 1,
  sharpness: 0,
});
export function validEnhancement(settings: Enhancement) {
  const { noise } = settings;
  if (
    noise !== undefined &&
    (!noise ||
      !["bilateral", "median"].includes(noise.method) ||
      !Number.isInteger(noise.strength) ||
      noise.strength < 0 ||
      noise.strength > 100)
  )
    return false;
  return controls.every(
    ([key, , min, max]) =>
      Number.isFinite(settings[key]) &&
      settings[key] >= min &&
      settings[key] <= max,
  );
}
export function enhanced(settings: Enhancement = neutral) {
  return (
    !!settings.noise?.strength ||
    controls.some(([key]) => settings[key] !== neutral[key])
  );
}
