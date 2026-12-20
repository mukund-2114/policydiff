import { type ReactNode } from "react";
import { tone, type Tone } from "../ui";
import { Icon, type IconName } from "./Icon";

// The heading at the top of a page section: a coloured icon tile, a title, one line saying what the
// section is for, and room on the right for its buttons.

export function SectionHeader({
  icon,
  tint,
  title,
  description,
  children,
}: {
  icon: IconName;
  tint: Tone;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-ctl ${tone[tint].tile}`}>
        <Icon name={icon} size={20} />
      </span>
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-muted">{description}</p>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
