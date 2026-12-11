export type ThemeMode = "paper" | "observatory";

export interface CanvasPalette {
  bg: string;
  bgSubtle: string;
  gridMajor: string;
  gridMinor: string;
  ink: string;
  inkSoft: string;
  inkMuted: string;
  vermilion: string;
  vermilionSoft: string;
  cobalt: string;
  cobaltSoft: string;
  emerald: string;
  emeraldSoft: string;
  brass: string;
  brassSoft: string;
  hudBg: string;
  hudBorder: string;
  tnDot: string;
  uncommittedDot: string;
}

export const CANVAS_PALETTES: Record<ThemeMode, CanvasPalette> = {
  paper: {
    bg: "#FAF7F0",
    bgSubtle: "#F2ECE0",
    gridMajor: "rgba(20, 25, 35, 0.085)",
    gridMinor: "rgba(20, 25, 35, 0.038)",
    ink: "#141923",
    inkSoft: "#464E5E",
    inkMuted: "#767E8E",
    vermilion: "#C83E2B",
    vermilionSoft: "rgba(200, 62, 43, 0.16)",
    cobalt: "#1B55C2",
    cobaltSoft: "rgba(27, 85, 194, 0.16)",
    emerald: "#157347",
    emeraldSoft: "rgba(21, 115, 71, 0.18)",
    brass: "#9A6B2F",
    brassSoft: "rgba(154, 107, 47, 0.2)",
    hudBg: "rgba(255, 253, 248, 0.92)",
    hudBorder: "rgba(20, 25, 35, 0.16)",
    tnDot: "rgba(70, 78, 94, 0.22)",
    uncommittedDot: "rgba(70, 78, 94, 0.3)",
  },
  observatory: {
    bg: "#0D131F",
    bgSubtle: "#141D2E",
    gridMajor: "rgba(236, 231, 220, 0.085)",
    gridMinor: "rgba(236, 231, 220, 0.035)",
    ink: "#ECE7DC",
    inkSoft: "#A9B2C3",
    inkMuted: "#788398",
    vermilion: "#F06452",
    vermilionSoft: "rgba(240, 100, 82, 0.2)",
    cobalt: "#5A9BFF",
    cobaltSoft: "rgba(90, 155, 255, 0.2)",
    emerald: "#3AC989",
    emeraldSoft: "rgba(58, 201, 137, 0.22)",
    brass: "#D4A159",
    brassSoft: "rgba(212, 161, 89, 0.22)",
    hudBg: "rgba(13, 19, 31, 0.88)",
    hudBorder: "rgba(236, 231, 220, 0.16)",
    tnDot: "rgba(169, 178, 195, 0.2)",
    uncommittedDot: "rgba(169, 178, 195, 0.3)",
  },
};
