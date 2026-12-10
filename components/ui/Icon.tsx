// One small authored icon set (not emoji, not a copied library) so every glyph in the app shares
// the same stroke weight and geometry. 24x24, 1.75px stroke, round joins.
const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export type IconName = "home" | "receipt" | "chart" | "settings" | "back" | "send" | "download" | "print" | "edit" | "copy" | "phone" | "cancel" | "check" | "plus" | "chevron" | "calendar" | "search" | "refresh" | "users";

export default function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  const props = { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true as const, ...common };
  switch (name) {
    case "calendar":
      return <svg {...props}><rect x="4" y="5" width="16" height="16" rx="2" /><path d="M8 3v4m8-4v4M4 11h16m-11 4h2m3 0h1" /></svg>;
    case "search":
      return <svg {...props}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>;
    case "refresh":
      return <svg {...props}><path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5" /></svg>;
    case "users":
      return <svg {...props}><circle cx="9" cy="8" r="3" /><path d="M3 21v-2a6 6 0 0 1 12 0v2m1-16a3 3 0 0 1 0 6m3 10v-2a6 6 0 0 0-2-4" /></svg>;
    case "home":
      return (
        <svg {...props}>
          <path d="M4 11.5 12 4l8 7.5" />
          <path d="M6 10v9a1 1 0 0 0 1 1h3v-5h4v5h3a1 1 0 0 0 1-1v-9" />
        </svg>
      );
    case "receipt":
      return (
        <svg {...props}>
          <path d="M6 3h12v18l-2.5-1.6L13 21l-2.5-1.6L8 21l-2-1.6V3Z" />
          <path d="M9 8h6M9 12h6M9 16h3" />
        </svg>
      );
    case "chart":
      return (
        <svg {...props}>
          <path d="M4 19V9M10 19V5M16 19v-7M4 19h16" />
        </svg>
      );
    case "settings":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3.2" />
          <path d="M12 3.2v2.2M12 18.6v2.2M4.9 6.3l1.6 1.6M17.5 16.1l1.6 1.6M3.2 12h2.2M18.6 12h2.2M4.9 17.7l1.6-1.6M17.5 7.9l1.6-1.6" />
        </svg>
      );
    case "back":
      return (
        <svg {...props}>
          <path d="M14.5 5 7 12l7.5 7" />
        </svg>
      );
    case "send":
      return (
        <svg {...props}>
          <path d="M3.5 11.3 20 4 12.7 20.5 10.2 13.8 3.5 11.3Z" />
          <path d="m10.2 13.8 4.3-4.4" />
        </svg>
      );
    case "download":
      return (
        <svg {...props}>
          <path d="M12 3.5v11M8 11l4 4 4-4" />
          <path d="M5 19.5h14" />
        </svg>
      );
    case "print":
      return (
        <svg {...props}>
          <path d="M7 8V3.5h10V8M7 17.5v3h10v-3" />
          <rect x="4" y="8" width="16" height="8" rx="1.3" />
        </svg>
      );
    case "edit":
      return (
        <svg {...props}>
          <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
          <path d="m14 6 4 4" />
        </svg>
      );
    case "copy":
      return (
        <svg {...props}>
          <rect x="8.5" y="8.5" width="11" height="11" rx="1.5" />
          <path d="M5.5 15.5h-1a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v1" />
        </svg>
      );
    case "phone":
      return (
        <svg {...props}>
          <path d="M6 3.5h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4 1.5v3a1.5 1.5 0 0 1-1.6 1.5A16 16 0 0 1 4.5 5.1 1.5 1.5 0 0 1 6 3.5Z" />
        </svg>
      );
    case "cancel":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="m9 9 6 6M15 9l-6 6" />
        </svg>
      );
    case "check":
      return (
        <svg {...props}>
          <path d="M5 12.5 9.5 17 19 6.5" />
        </svg>
      );
    case "plus":
      return (
        <svg {...props}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "chevron":
      return (
        <svg {...props}>
          <path d="M9 5.5 15.5 12 9 18.5" />
        </svg>
      );
  }
}
