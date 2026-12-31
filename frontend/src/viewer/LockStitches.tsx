import type { Profile, Replay } from "./replay";

export function LockStitches({
  r,
  readOnly,
  disabled,
  commit,
}: {
  r: Replay;
  readOnly: boolean;
  disabled: boolean;
  commit: (profile: Profile) => void;
}) {
  const on = r.source?.profile === "workspace-v2";
  const omitted = r.diagnostics.filter((d) => d.code === "TIE_OMITTED").length;
  return (
    <div>
      <label>
        <input
          type="checkbox"
          role="switch"
          checked={on}
          disabled={disabled || readOnly}
          onChange={() => commit(on ? "workspace-v1" : "workspace-v2")}
        />{" "}
        Lock stitches
      </label>
      <div className="sub">
        {on
          ? "Whole design. Thread starts and ends are tied."
          : "Whole design. Thread ends are not tied and can unravel."}
        {readOnly && " Switch to Both or Design outlines to change."}
      </div>
      {!!omitted && (
        <p role="status">
          {omitted} {omitted === 1 ? "tie does" : "ties do"} not fit and{" "}
          {omitted === 1 ? "was" : "were"} left out. See Warnings.
        </p>
      )}
    </div>
  );
}
