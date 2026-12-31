import { createContext, type ReactNode } from 'react';
export const InviteOverlayContext = createContext<((node: ReactNode) => void) | null>(null);
