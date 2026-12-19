"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const HEADER_SLOT_ATTRIBUTE = "data-header-slot";

const noSubscription = () => () => {};
const findSlot = () => document.querySelector<HTMLElement>(`[${HEADER_SLOT_ATTRIBUTE}]`);
const noSlotOnServer = () => null;

/**
 * Lets a page put its own controls in the header, e.g. the Simple / Pro
 * switch on Trade, without the layout knowing about them.
 */
export function HeaderSlot({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(noSubscription, findSlot, noSlotOnServer);
  return slot ? createPortal(children, slot) : null;
}
