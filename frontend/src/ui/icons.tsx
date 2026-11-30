import type { ReactNode } from "react";

/** Small inline icons for the playback bar (they are decoration: the buttons carry the names). */
function Icon({ children, filled = false }: { children: ReactNode; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const PlayIcon = () => (
  <Icon filled>
    <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" />
  </Icon>
);

export const PauseIcon = () => (
  <Icon filled>
    <rect x="6" y="4" width="4.5" height="16" rx="1" />
    <rect x="13.5" y="4" width="4.5" height="16" rx="1" />
  </Icon>
);

export const StopIcon = () => (
  <Icon filled>
    <rect x="5" y="5" width="14" height="14" rx="2" />
  </Icon>
);

/** Three sliders: the voice mixer. */
export const MixerIcon = () => (
  <Icon>
    <path d="M5 4v16M12 4v16M19 4v16" />
    <circle cx="5" cy="9" r="2.2" fill="currentColor" />
    <circle cx="12" cy="15" r="2.2" fill="currentColor" />
    <circle cx="19" cy="8" r="2.2" fill="currentColor" />
  </Icon>
);

export const DownloadIcon = () => (
  <Icon>
    <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
  </Icon>
);
