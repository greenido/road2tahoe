import '@testing-library/jest-dom/vitest';

// Provide safe scrollTo stub in jsdom
Object.defineProperty(window, 'scrollTo', {
  value: () => {},
  writable: true,
});

// jsdom has no layout; the pass overview scrolls to a corridor card on tap.
Element.prototype.scrollIntoView = () => {};
