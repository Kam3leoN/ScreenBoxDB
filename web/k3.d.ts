export {};

type El = Record<string, unknown>;

type Tags = {
  'k3-avatar': El;
  'k3-badge': El;
  'k3-button': El;
  'k3-button-group': El;
  'k3-card': El;
  'k3-checkbox': El;
  'k3-chip': El;
  'k3-chip-set': El;
  'k3-dialog': El;
  'k3-divider': El;
  'k3-icon-button': El;
  'k3-list': El;
  'k3-list-item': El;
  'k3-loading-indicator': El;
  'k3-menu': El;
  'k3-menu-item': El;
  'k3-nav-bar': El;
  'k3-nav-item': El;
  'k3-nav-rail': El;
  'k3-progress': El;
  'k3-search': El;
  'k3-select': El;
  'k3-skeleton': El;
  'k3-table': El;
  'k3-tabs': El;
  'k3-text-field': El;
  'k3-tooltip': El;
  'k3-top-app-bar': El;
};

declare module 'preact/jsx-runtime' {
  export namespace JSX {
    interface IntrinsicElements extends Tags {}
  }
}

declare module 'preact' {
  export namespace JSX {
    interface IntrinsicElements extends Tags {}
  }
}

declare global {
  interface Window {
    K3UI_MANUAL?: boolean;
  }
}
