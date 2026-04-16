export { isDev } from './envUtils';

export const shouldLoadMockData = (): boolean => false;

export const getMockFallback = <T>(_mockData: T, realData: T | null | undefined): T | null => {
  if (realData !== null && realData !== undefined) return realData;
  return null;
};
