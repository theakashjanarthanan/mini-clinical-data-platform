import { CircleCheck, Info, TriangleAlert, CircleX, X } from "lucide-react";
import { Toaster, toast } from "sonner";

export function Notifications({ dark }: { dark: boolean }) {
  return (
    <Toaster
      theme={dark ? "dark" : "light"}
      duration={5000}
      closeButton
      position="bottom-right"
      offset={22}
      mobileOffset={12}
      icons={{
        success: <CircleCheck size={20} />,
        info: <Info size={20} />,
        warning: <TriangleAlert size={20} />,
        error: <CircleX size={20} />,
        close: <X size={16} />,
      }}
      toastOptions={{
        unstyled: true,
        className: "feedback",
        closeButtonAriaLabel: "Dismiss notification",
      }}
    />
  );
}

// Keep notifications independent of private request values and API error bodies.
export function notify(
  type: "success" | "info" | "warning" | "error",
  title: string,
  description?: string,
) {
  toast.dismiss();
  toast[type](title, { description });
}
