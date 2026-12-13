export function initializeApp(cfg, nome) { return { name: nome || '[DEFAULT]', options: cfg || {} }; }
export function getApp() { return { name: '[DEFAULT]', options: {} }; }
