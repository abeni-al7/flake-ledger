"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

/** On narrow screens the line scores scroll sideways; start them at today, the column people read first. */
export function ScrollToToday() {
  const path = usePathname();
  const query = useSearchParams().toString();
  useEffect(() => {
    for (const el of document.querySelectorAll<HTMLElement>(".box-wrap")) {
      if (el.scrollWidth > el.clientWidth) el.scrollLeft = el.scrollWidth;
    }
  }, [path, query]);
  return null;
}
