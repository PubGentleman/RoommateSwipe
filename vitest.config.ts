import { defineConfig } from 'vitest/config';
import path from 'node:path';

const mocks: Record<string, string> = {
  '/lib/supabase': path.resolve(__dirname, 'tests/mocks/supabase.ts'),
  '/services/piMatchingService': path.resolve(__dirname, 'tests/mocks/empty.ts'),
};

// Files that aren't in our partial copy of the app: render with simple stand-ins.
const MISSING: Array<[string, string]> = [
  ['/VectorIcons', path.resolve(__dirname, 'tests/mocks/vectorIcons.tsx')],
  ['/ThemedText', path.resolve(__dirname, 'tests/mocks/themedText.tsx')],
];

export default defineConfig({
  plugins: [
    {
      name: 'test-image-requires',
      enforce: 'pre' as const,
      transform(code: string, id: string) {
        if (!/\.[jt]sx?$/.test(id) || !code.includes('assets/images/editorial/nyc-roommates-living-room.jpg')) return null;
        return {
          code: code.replace(/require\(['"][^'"]+\.(?:jpg|jpeg|png|webp|gif)['"]\)/g, '1'),
          map: null,
        };
      },
    },
  {
    name: 'local-mocks',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!importer || source.startsWith('\0')) return null;
      for (const [suffix, file] of MISSING) if (source.endsWith(suffix)) return file;
      const r = await this.resolve(source, importer, { skipSelf: true });
      if (!r) return null;
      for (const [k, v] of Object.entries(mocks)) if (r.id.replace(/\.(ts|tsx|js)$/, '').endsWith(k)) return v;
      return null;
    },
  }],
  resolve: {
    alias: {
      'react-native-svg': path.resolve(__dirname, 'tests/mocks/svg.tsx'),
      'react-native': 'react-native-web',
      '@': path.resolve(__dirname),
      'react-native-reanimated': path.resolve(__dirname, 'tests/mocks/reanimated.tsx'),
      'expo-linear-gradient': path.resolve(__dirname, 'tests/mocks/linearGradient.tsx'),
      'expo-haptics': path.resolve(__dirname, 'tests/mocks/haptics.ts'),
      '@react-native-async-storage/async-storage': path.resolve(__dirname, 'tests/mocks/asyncStorage.ts'),
    },
  },
  define: { __DEV__: 'false' },
  test: { include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'], environment: 'node' },
});
