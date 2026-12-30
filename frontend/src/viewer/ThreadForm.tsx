import { useState } from "react";
import { cancelField, useDismiss } from "./shortcuts";
import { threadHex, type Thread } from "./replay";

type Details = Omit<Thread, "id">;
const channels = ["red", "green", "blue"] as const;

export function ThreadForm({
  original,
  busy,
  apply,
  cancel,
  save,
}: {
  original?: Thread;
  busy: boolean;
  apply: string;
  cancel: () => void;
  save: (details: Details) => void;
}) {
  useDismiss("draft", !busy, cancel);
  const [color, setColor] = useState(
    original?.color ?? { red: 0, green: 0, blue: 0 },
  );
  const [invalid, setInvalid] = useState<
    Partial<Record<keyof Thread["color"] | "hex", string>>
  >({});
  const hex = threadHex(color);
  function parseHex(value: string) {
    if (!/^#[a-f\d]{6}$/i.test(value)) {
      setInvalid({ hex: value });
      return;
    }
    const rgb = parseInt(value.slice(1), 16);
    setColor({ red: rgb >> 16, green: (rgb >> 8) & 255, blue: rgb & 255 });
    setInvalid({});
  }
  const error =
    invalid.hex !== undefined
      ? "Use #RRGGBB, for example #50E2CB."
      : Object.keys(invalid).length
        ? "Use whole RGB values from 0 to 255."
        : "";
  return (
    <form
      onKeyDown={(e) => {
        cancelField(e, cancel);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || error) return;
        const data = new FormData(e.currentTarget);
        const text = (key: string) => String(data.get(key)).trim();
        save({
          name: text("name"),
          color,
          manufacturer: text("manufacturer") || null,
          catalog_number: text("catalog_number") || null,
        });
      }}
    >
      <fieldset disabled={busy}>
        <label>
          Thread name
          <input
            name="name"
            required
            pattern=".*\S.*"
            defaultValue={original?.name}
          />
        </label>
        <div className="thread-channels">
          <label>
            Color
            <input
              type="color"
              value={hex.toLowerCase()}
              onChange={(e) => parseHex(e.target.value)}
            />
          </label>
          <label>
            HEX
            <input
              name="hex"
              value={invalid.hex ?? hex}
              spellCheck={false}
              aria-invalid={invalid.hex !== undefined}
              aria-describedby={error ? "color-error" : undefined}
              onChange={(e) => parseHex(e.target.value)}
            />
          </label>
        </div>
        <div className="thread-channels">
          {channels.map((key) => (
            <label key={key}>
              {key[0]!.toUpperCase() + key.slice(1)}
              <input
                type="number"
                min="0"
                max="255"
                name={key}
                value={invalid[key] ?? color[key]}
                aria-invalid={invalid[key] !== undefined}
                aria-describedby={error ? "color-error" : undefined}
                onChange={(e) => {
                  const { value, valueAsNumber: n } = e.target;
                  const next = { ...invalid };
                  delete next.hex;
                  if (!Number.isInteger(n) || n < 0 || n > 255)
                    next[key] = value;
                  else {
                    delete next[key];
                    setColor({ ...color, [key]: n });
                  }
                  setInvalid(next);
                }}
              />
            </label>
          ))}
        </div>
        {error && (
          <p id="color-error" role="alert">
            {error}
          </p>
        )}
        <label>
          Manufacturer (optional)
          <input
            name="manufacturer"
            defaultValue={original?.manufacturer ?? ""}
          />
        </label>
        <label>
          Catalog number (optional)
          <input
            name="catalog_number"
            defaultValue={original?.catalog_number ?? ""}
          />
        </label>
        <button className="primary" type="submit" disabled={!!error}>
          {apply}
        </button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </fieldset>
    </form>
  );
}
