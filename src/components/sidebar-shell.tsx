"use client";

import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { UiIcon } from "@/components/ui-icon";

const preferenceKey = "corndog-kane:sidebar-collapsed";
const preferenceEvent = "corndog-kane:sidebar-change";
let memoryPreference = false;
let storageUnavailable = false;
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(preferenceEvent, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(preferenceEvent, callback);
  };
}
function snapshot() {
  if (storageUnavailable) return memoryPreference;
  try {
    return window.localStorage.getItem(preferenceKey) === "1";
  } catch {
    return memoryPreference;
  }
}
const tabletQuery = "(min-width: 768px) and (max-width: 1366px) and (pointer: coarse)";
function tabletSnapshot() {
  const tabletDevice = /Android|iPad/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return tabletDevice && window.matchMedia(tabletQuery).matches;
}
function subscribeTablet(callback: () => void) {
  const query = window.matchMedia(tabletQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
const SidebarContext = createContext({ collapsed: false, toggle: () => {} });
export const useSidebar = () => useContext(SidebarContext);

export function SidebarShell({ children }: { children: ReactNode }) {
  const savedCollapsed = useSyncExternalStore(subscribe, snapshot, () => false);
  const pos = usePathname() === "/pos";
  const tablet = useSyncExternalStore(subscribeTablet, tabletSnapshot, () => false);
  const tabletPos = pos && tablet;
  const [posExpanded, setPosExpanded] = useState(false);
  const collapsed = tabletPos ? !posExpanded : savedCollapsed;
  function toggle() {
    if (tabletPos) { setPosExpanded(!posExpanded); return; }
    memoryPreference = !collapsed;
    try {
      window.localStorage.setItem(preferenceKey, memoryPreference ? "1" : "0");
    } catch {
      storageUnavailable = true;
    }
    window.dispatchEvent(new Event(preferenceEvent));
  }
  return (
    <SidebarContext.Provider value={{ collapsed, toggle }}>
      <div
        className="workspace min-h-screen lg:grid lg:grid-cols-[252px_minmax(0,1fr)]"
        data-sidebar-collapsed={collapsed}
        data-pos-route={pos}
        data-tablet-layout={tablet}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

export function SidebarToggle() {
  const { collapsed, toggle } = useSidebar();
  const label = collapsed ? "Perluas sidebar" : "Ciutkan sidebar";
  return (
    <button
      type="button"
      className="sidebar-toggle"
      aria-label={label}
      aria-expanded={!collapsed}
      aria-controls="workspace-sidebar"
      title={label}
      onClick={toggle}
    >
      <UiIcon name="menu" size={21} />
    </button>
  );
}
