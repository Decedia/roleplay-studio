"use client";

import { useEffect } from "react";
import { applyActiveTheme } from "@/lib/theme-store";
import { loadUserFonts } from "@/lib/user-fonts";

/** Re-applies the saved custom theme and registers the player's own fonts. */
export default function ThemeRuntime() {
  useEffect(() => {
    applyActiveTheme();
    void loadUserFonts();
  }, []);
  return null;
}
