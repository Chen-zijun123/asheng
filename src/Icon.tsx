import { ReactNode } from "react";

export type IconName = "check" | "calendar" | "note" | "pen" | "flow" | "music" | "settings" | "sun" | "moon" | "plus" | "timer" | "play" | "pause" | "next" | "prev" | "search" | "more" | "chevron" | "volume" | "expand" | "grow" | "shrink" | "folder" | "link" | "graph" | "spark" | "bell" | "back" | "trash" | "copy" | "edit" | "close" | "fullscreen" | "collapse" | "weather" | "heart" | "connect" | "playlist" | "repeat" | "repeatOne" | "shuffle";

const paths: Record<IconName, ReactNode> = {
  check: <><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
  note: <><path d="M5 3h11l3 3v15H5z" /><path d="M15 3v5h5M8 13h8M8 17h6" /></>,
  pen: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z" /></>,
  flow: <><rect x="3" y="3" width="6" height="5" rx="1" /><rect x="15" y="16" width="6" height="5" rx="1" /><path d="M6 8v5h12v3M15 5h3v4" /></>,
  music: <><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19 15l2 2-4 4-2-2a8 8 0 0 1-3 1l-1 3H7l-1-3a8 8 0 0 1-2-1l-3 1-2-4 2-2a8 8 0 0 1 0-3l-2-2 2-4 3 1a8 8 0 0 1 2-1l1-3h4l1 3a8 8 0 0 1 3 1l2-1 4 4-2 2a8 8 0 0 1 0 4z" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20.5 14.3A8.5 8.5 0 0 1 9.7 3.5 8.5 8.5 0 1 0 20.5 14.3z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  timer: <><circle cx="12" cy="13" r="8" /><path d="M12 9v5l3 2M9 2h6" /></>,
  play: <path d="M8 5l11 7-11 7z" />,
  pause: <path d="M9 5v14M15 5v14" />,
  next: <><path d="M6 5l9 7-9 7zM18 5v14" /></>,
  prev: <><path d="M18 5l-9 7 9 7zM6 5v14" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  chevron: <path d="M9 18l6-6-6-6" />,
  volume: <><path d="M11 5L6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12" /></>,
  expand: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2" /></>,
  grow: <><path d="M8 8H4V4M4 8l5-5M16 16h4v4M20 16l-5 5" /></>,
  shrink: <><path d="M4 4l6 6M10 6v4H6M20 20l-6-6M14 18v-4h4" /></>,
  folder: <path d="M3 6h7l2 2h9v11H3z" />,
  link: <><path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" /><path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.1-1.1" /></>,
  graph: <><circle cx="5" cy="12" r="2" /><circle cx="18" cy="6" r="2" /><circle cx="18" cy="18" r="2" /><path d="M7 11l9-4M7 13l9 4" /></>,
  spark: <path d="M12 2l1.4 5.1L18 9l-4.6 1.9L12 16l-1.4-5.1L6 9l4.6-1.9z" />,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
  back: <path d="M15 18l-6-6 6-6" />,
  trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
  edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2 2 0 0 1 3 3L8 18l-4 1 1-4z" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  fullscreen: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" /><path d="M5.8 6.8c2-2.1 4.4-3.1 7.3-2.8M18.2 17.2c-2 2.1-4.4 3.1-7.3 2.8" /></>,
  collapse: <path d="M5 12h14" />,
  weather: <><path d="M7 17a4 4 0 1 1 1-7 5 5 0 0 1 9 2 3 3 0 1 1 0 6H7" /><path d="M12 2v2M4 6l2 1M20 6l-2 1" /></>,
  heart: <path d="M20 4c-2-2-6-1-8 2-2-3-6-4-8-2-3 3-1 8 8 15 9-7 11-12 8-15z" />,
  connect: <><circle cx="5" cy="12" r="2" /><circle cx="19" cy="6" r="2" /><circle cx="19" cy="18" r="2" /><path d="M7 12h5a4 4 0 0 0 4-4M12 12a4 4 0 0 1 4 4" /></>,
  playlist: <><path d="M4 6h11M4 11h11M4 16h7" /><path d="M18 8v9" /><circle cx="15.5" cy="17" r="2.5" /></>,
  repeat: <><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></>,
  repeatOne: <><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3M12 10v5M10.5 11.5L12 10" /></>,
  shuffle: <><path d="M16 3h5v5M4 20l5.5-5.5M21 16v5h-5M15 5l6 3M4 4l17 17" /></>,
};

export function Icon({ name, size = 19 }: { name: IconName; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
