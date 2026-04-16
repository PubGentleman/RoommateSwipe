const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

const exclusionRegexes = [
  /\.local[\\/].*/,
  /\/\.git\/.*/,
  /node_modules\/.*\/node_modules\/react-native\/.*/,
];

config.resolver = config.resolver || {};
config.resolver.blockList = exclusionRegexes;
config.resolver.blacklistRE = exclusionRegexes;

config.watcher = config.watcher || {};
config.watcher.additionalExts = config.watcher.additionalExts || [];
config.watcher.watchman = config.watcher.watchman || {};
config.watcher.healthCheck = config.watcher.healthCheck || {};

config.watchFolders = [path.resolve(__dirname)];

module.exports = config;
