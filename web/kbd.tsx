import type { ReactNode } from "react";

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd data-slot="kbd">{children}</kbd>;
}

export function KbdGroup({ children }: { children: ReactNode }) {
  return (
    <span data-slot="kbd-group" aria-hidden="true">
      {children}
    </span>
  );
}
