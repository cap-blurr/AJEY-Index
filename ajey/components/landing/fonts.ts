import { Bungee, Mr_Dafoe, Space_Grotesk, VT323 } from "next/font/google";

export const display = Bungee({ weight: "400", subsets: ["latin"], variable: "--font-display", display: "swap" });
export const script = Mr_Dafoe({ weight: "400", subsets: ["latin"], variable: "--font-script", display: "swap" });
export const body = Space_Grotesk({ subsets: ["latin"], variable: "--font-body", display: "swap" });
export const vhs = VT323({ weight: "400", subsets: ["latin"], variable: "--font-vhs", display: "swap" });

export const fontVariables = [display, script, body, vhs].map((font) => font.variable).join(" ");
