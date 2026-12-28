import { CircleCheck, CircleAlert, CircleDashed } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface Props {
  icon: LucideIcon;
  label: string;
  detail: string;
  state: "Connected" | "Disconnected" | "Checking" | "Unknown";
}

export function Connection({ icon: Icon, label, detail, state }: Props) {
  const Status =
    state === "Connected"
      ? CircleCheck
      : state === "Disconnected"
        ? CircleAlert
        : CircleDashed;
  return (
    <article className="connection">
      <span className="chip">
        <Icon aria-hidden="true" />
      </span>
      <div>
        <h3>{label}</h3>
        <p className="secondary">{detail}</p>
      </div>
      <span className="indicator" data-state={state}>
        <Status aria-hidden="true" />
        {state}
      </span>
    </article>
  );
}
