import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * A button that opens a floating panel: for the gear menus of panels and for the mixer and download
 * popups of the playback bar. The panel closes on a click anywhere else and on Escape.
 *
 * `placement` says on which side of the button the panel opens, `align` which edge of the button it
 * lines up with, and `anchor` what it is positioned against: the button's own box ("button") or the
 * nearest positioned ancestor ("ancestor"), as for a wide panel that should sit against the edge of
 * a bar. The panel stays mounted while closed (it is only hidden), so what is in it keeps its state: a
 * download that is running goes on showing how far it is when the panel is opened again.
 *
 * `open` and `onOpenChange` make it controlled, so that a bar can keep one popup open at a time.
 */
export function Popup({
  label,
  button,
  buttonClass = "",
  panelClass = "",
  placement = "below",
  align = "right",
  anchor = "button",
  open: controlled,
  onOpenChange,
  children,
}: {
  label: string;
  button: ReactNode;
  buttonClass?: string;
  panelClass?: string;
  placement?: "above" | "below";
  align?: "left" | "right";
  anchor?: "button" | "ancestor";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const setOpen = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  const root = useRef<HTMLDivElement>(null);
  const panel = useId();

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (root.current && event.target instanceof Node && !root.current.contains(event.target)) {
        onOpenChange?.(false);
        setOwn(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange?.(false);
        setOwn(false);
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open, onOpenChange]);

  const side = placement === "above" ? "bottom-full mb-2" : "top-full mt-1";
  const edge = align === "right" ? "right-0" : "left-0";
  return (
    <div ref={root} className={anchor === "button" ? "relative" : ""}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={panel}
        title={label}
        onClick={() => setOpen(!open)}
        className={buttonClass}
      >
        {button}
      </button>
      <div
        id={panel}
        role="group"
        aria-label={label}
        hidden={!open}
        className={`absolute z-30 ${side} ${edge} rounded-lg border border-zinc-700 bg-zinc-900 text-sm text-zinc-200 shadow-xl ${panelClass}`}
      >
        {children}
      </div>
    </div>
  );
}
