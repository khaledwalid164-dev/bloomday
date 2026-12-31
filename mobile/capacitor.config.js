// Capacitor loads JS before JSON. Only the staged npm sync uses slim assets.
const config = require('./capacitor.config.json');
module.exports = process.env.npm_lifecycle_event === 'sync'
  ? { ...config, webDir: 'www-slim' }
  : config;
