// API configuration
const rawApiUrl = import.meta.env.VITE_API_URL || 'http://localhost:3001';
// Remove trailing slash to prevent double slashes in URLs
export const API_URL = rawApiUrl.replace(/\/$/, '');

console.log('🌐 API URL:', API_URL);
