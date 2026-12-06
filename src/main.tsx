import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { applySharedTripFromUrl } from './lib/share';

// A shared link (?resort=…&dir=…) is applied before the app reads saved prefs.
applySharedTripFromUrl();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Installable + offline app shell. Production only, so dev HMR is never cached.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // Unsupported (file://, private mode): the app still works online.
    });
  });
}
