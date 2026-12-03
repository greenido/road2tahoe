import '@testing-library/jest-dom/vitest';

// Provide safe scrollTo stub in jsdom
Object.defineProperty(window, 'scrollTo', {
  value: () => {},
  writable: true,
});
