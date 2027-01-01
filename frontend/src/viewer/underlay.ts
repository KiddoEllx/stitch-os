import type { StitchSettings, UnderlayKind, UnderlayLayer } from "./replay";

type Family = "SATIN" | "TATAMI_FILL";
type Setting = "stitch_length_mm" | "spacing_mm" | "inset_mm";

const underlayChoices: Record<Family, Record<string, string>> = {
  SATIN: {
    NONE: "None",
    CENTER_RUN: "Center run",
    EDGE_RUN: "Edge run",
    ZIGZAG: "Zigzag",
    "EDGE_RUN+ZIGZAG": "Edge run + Zigzag",
  },
  TATAMI_FILL: {
    NONE: "None",
    EDGE_RUN: "Edge run",
    TATAMI: "Fill",
    "EDGE_RUN+TATAMI": "Edge run + Fill",
  },
};

// Computational guesses. No sew-out has tested them.
const startingValues: Record<Family, Record<Setting, number>> = {
  SATIN: { stitch_length_mm: 2.5, spacing_mm: 2, inset_mm: 0.5 },
  TATAMI_FILL: { stitch_length_mm: 3, spacing_mm: 3, inset_mm: 0.5 },
};
export const maximumFillStitch = 4;

export type UnderlayKey = `${UnderlayKind}.${Setting}`;
export type UnderlayDraft = Partial<Record<"underlay" | UnderlayKey, string>>;
export type UnderlayPatch = { kind: UnderlayKind } & Partial<
  Record<Setting, number>
>;

function stack(p: StitchSettings, choices: Record<string, string>) {
  const key = p.underlay?.layers.map((l) => l.kind).join("+") ?? "NONE";
  return key in choices ? key : "custom";
}

function shared<T>(values: T[]) {
  return values.every((value) => value === values[0]) ? values[0] : undefined;
}

// Resolves the form for selected objects of one type from their settings and the draft.
export function underlayForm(
  family: Family,
  params: StitchSettings[],
  draft: UnderlayDraft,
) {
  const choices = underlayChoices[family];
  const starting = startingValues[family];
  const names = {
    stitch_length_mm: "stitch length",
    spacing_mm: family === "SATIN" ? "spacing" : "row spacing",
    inset_mm: "inset",
  };
  const original = shared(params.map((p) => stack(p, choices)));
  const chosen = draft.underlay ?? original;
  const kinds = (
    !chosen || chosen === "NONE" || chosen === "custom" ? [] : chosen.split("+")
  ) as UnderlayKind[];
  const errors: Partial<Record<UnderlayKey, string>> = {};
  let changed = draft.underlay !== undefined;
  const patch: UnderlayPatch[] = [];
  const groups = kinds.map((kind) => {
    const layers = params.map((p) =>
      p.underlay?.layers.find((l: UnderlayLayer) => l.kind === kind),
    );
    const added = layers.some((l) => !l);
    const values: UnderlayPatch = { kind };
    patch.push(values);
    const settings: Setting[] =
      kind === "ZIGZAG" || kind === "TATAMI"
        ? ["stitch_length_mm", "spacing_mm", "inset_mm"]
        : ["stitch_length_mm", "inset_mm"];
    const fields = settings.map((setting) => {
      const key: UnderlayKey = `${kind}.${setting}`;
      const value = added
        ? starting[setting]
        : shared(layers.map((l) => l![setting] ?? starting[setting]));
      const raw = draft[key];
      if (raw !== undefined) {
        const n = Number(raw);
        if (!raw || !Number.isFinite(n)) errors[key] = "Enter a finite number.";
        else if (n <= 0) errors[key] = "Enter a positive length.";
        else if (
          family === "TATAMI_FILL" &&
          setting === "stitch_length_mm" &&
          n > maximumFillStitch
        )
          errors[key] = `Tatami allows up to ${maximumFillStitch} mm.`;
        values[setting] = n;
        changed = true;
      } else if (added) values[setting] = starting[setting];
      return {
        key,
        value,
        label: `${choices[kind]} ${names[setting]}`,
      };
    });
    return { kind, name: choices[kind]!, fields };
  });
  if (chosen === "NONE") patch.push({ kind: "NONE" });
  return {
    choices,
    original,
    groups,
    errors,
    patch: changed ? patch : undefined,
  };
}

// A layer's typed values only survive while that layer stays selected.
export function chooseUnderlay<T extends UnderlayDraft>(
  draft: T,
  chosen: string,
) {
  const kinds = chosen.split("+");
  return Object.fromEntries(
    Object.entries(draft).filter(
      ([key]) => !key.includes(".") || kinds.includes(key.split(".")[0]!),
    ),
  ) as T;
}
