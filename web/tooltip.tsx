import { Tooltip } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";

export const TooltipProvider = Tooltip.Provider;

export function Tip({
  text,
  children,
  side = "bottom",
  disabled = false,
}: {
  text: ReactNode;
  children: ReactElement;
  side?: "right" | "bottom" | "top";
  disabled?: boolean;
}) {
  return (
    <Tooltip.Root disabled={disabled}>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={9} className="tip-position">
          <Tooltip.Popup role="tooltip" className="tip">
            {text}
            <Tooltip.Arrow className="tip-arrow">
              <svg width="10" height="5" viewBox="0 0 10 5">
                <path d="M0 0H10L5 5Z" fill="currentColor" />
              </svg>
            </Tooltip.Arrow>
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
