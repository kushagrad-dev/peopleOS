import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import type { ReactNode } from "react";
import { transition, useMotionReduced } from "./lib/motion";

function Panel({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  const reduced = useMotionReduced();
  return (
    <motion.div
      inert={!present}
      initial={reduced ? false : { height: 0 }}
      animate={{ height: "auto" }}
      exit={reduced ? undefined : { height: 0, transition: { duration: 0.14 } }}
      transition={transition}
      className="overflow-hidden"
    >
      {children}
    </motion.div>
  );
}

export default function Disclosure({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  return (
    <AnimatePresence initial={false}>
      {open && <Panel>{children}</Panel>}
    </AnimatePresence>
  );
}
