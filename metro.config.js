const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Reduce concurrent file operations on Windows.
config.maxWorkers = 1;

module.exports = config;