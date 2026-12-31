import { useSyncExternalStore } from "react";
import type { Transition } from "framer-motion";

const preference = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
function subscribe(listener: () => void) {
  preference?.addEventListener("change", listener);
  return () => preference?.removeEventListener("change", listener);
}

// Also handle preference changes while the workspace is open.
export function useMotionReduced() {
  return useSyncExternalStore(subscribe, () => preference?.matches ?? false);
}

export const transition = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1],
} satisfies Transition;

// Keep text at full contrast throughout every entrance.
const reveal = {
  initial: { y: 8 },
  animate: { y: 0 },
  transition,
};

const press = {
  whileTap: { scale: 0.975 },
  transition: { duration: 0.12 },
};

// Skipping animation alone still snaps a pressed button to its scaled size.
const standard = { reduced: false, press, reveal };
const stationary = { reduced: true, press: {}, reveal: { initial: false as const } };

export function useMotionEffects() {
  return useMotionReduced() ? stationary : standard;
}
