// Rhome's own Expo config plugin for Google's in-app sign-in (trial, Dec 30 2026).
//
// Why not the library's plugin directly: react-native-nitro-google-signin/app.plugin.js throws when no
// iosUrlScheme / Google services file is given, which would break prebuild while the iOS client does not
// exist yet. This wrapper:
//   - always adds the modular-header pods the library's Podfile patch adds (needed for pod install once
//     the library is linked, whether or not the iOS client exists);
//   - adds the reversed iOS client ID as a URL scheme only when an iOS client ID is configured;
//   - changes nothing else, and never fails the build config because an ID is unset.
//
// iOS client ID source: plugin option "iosClientId", else EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID at prebuild.
const { withPodfile, withInfoPlist, IOSConfig } = require('@expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

const POD_TAG = 'rhome-native-google-signin-pods';
const PODS = [
  "  pod 'AppCheckCore', :modular_headers => true",
  "  pod 'GoogleUtilities', :modular_headers => true",
  "  pod 'RecaptchaInterop', :modular_headers => true",
].join('\n');

const CLIENT_ID_RE = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

function normalize(raw) {
  const v = String(raw ?? '').trim();
  return CLIENT_ID_RE.test(v) ? v : null;
}

function reversedIosClientId(iosClientId) {
  const id = normalize(iosClientId);
  return id ? 'com.googleusercontent.apps.' + id.replace(/\.apps\.googleusercontent\.com$/, '') : null;
}

function withGooglePods(config) {
  return withPodfile(config, (cfg) => {
    try {
      const res = mergeContents({
        tag: POD_TAG,
        src: cfg.modResults.contents,
        newSrc: PODS,
        anchor: /use_native_modules/,
        offset: 0,
        comment: '#',
      });
      if (res.didMerge || res.didClear) cfg.modResults.contents = res.contents;
    } catch (e) {
      console.warn('[withRhomeNativeGoogleSignIn] Could not add Google pods to the Podfile:', e && e.message);
    }
    return cfg;
  });
}

function withGoogleIosUrlScheme(config, scheme) {
  return withInfoPlist(config, (cfg) => {
    if (!IOSConfig.Scheme.hasScheme(scheme, cfg.modResults)) {
      cfg.modResults = IOSConfig.Scheme.appendScheme(scheme, cfg.modResults);
    }
    return cfg;
  });
}

module.exports = function withRhomeNativeGoogleSignIn(config, options = {}) {
  const iosClientId = normalize(options.iosClientId) || normalize(process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID);
  let next = withGooglePods(config);
  const scheme = reversedIosClientId(iosClientId);
  if (scheme) next = withGoogleIosUrlScheme(next, scheme);
  return next;
};

module.exports.reversedIosClientId = reversedIosClientId;
