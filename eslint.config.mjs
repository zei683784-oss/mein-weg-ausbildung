const BROWSER_GLOBALS = [
  'window', 'document', 'navigator', 'localStorage', 'sessionStorage',
  'console', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'requestAnimationFrame', 'cancelAnimationFrame', 'performance',
  'AudioContext', 'webkitAudioContext', 'fetch', 'URL', 'URLSearchParams',
  'HTMLElement', 'Element', 'Node', 'Event', 'CustomEvent', 'PointerEvent',
  'KeyboardEvent', 'MouseEvent', 'TouchEvent', 'ResizeObserver', 'MutationObserver',
  'IntersectionObserver', 'Image', 'HTMLCanvasElement', 'CanvasRenderingContext2D',
  'devicePixelRatio', 'getComputedStyle', 'alert', 'confirm', 'prompt', 'atob', 'btoa',
  'structuredClone', 'queueMicrotask', 'AbortController', 'Blob', 'FileReader',
  'crypto', 'Intl', 'CSS', 'location', 'history', 'screen', 'innerWidth', 'innerHeight',
  'WebGLRenderingContext', 'WebGL2RenderingContext', 'Audio', 'OffscreenCanvas',
  'DOMParser', 'XMLSerializer', 'MediaQueryList', 'matchMedia', 'requestIdleCallback',
  'cancelIdleCallback', 'TextEncoder', 'TextDecoder', 'Float32Array', 'Uint8Array',
  'Uint16Array', 'Uint32Array', 'Int32Array', 'ArrayBuffer', 'DataView', 'globalThis'
];

export default [
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: Object.fromEntries(BROWSER_GLOBALS.map((g) => [g, 'readonly']))
    },
    rules: {
      'no-undef': 'error',
      'no-dupe-class-members': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'no-redeclare': 'error',
      'no-func-assign': 'error',
      'no-import-assign': 'error',
      'valid-typeof': 'error',
      'no-const-assign': 'error',
      'no-obj-calls': 'error'
    }
  }
];
