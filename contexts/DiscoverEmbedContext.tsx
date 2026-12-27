import React, { createContext, useContext } from 'react';

const DiscoverEmbedContext = createContext<boolean>(false);

export const DiscoverEmbedProvider = ({ value = true, children }: { value?: boolean; children: React.ReactNode }) => (
  <DiscoverEmbedContext.Provider value={value}>{children}</DiscoverEmbedContext.Provider>
);

export const useDiscoverEmbedded = (): boolean => useContext(DiscoverEmbedContext);
