import type { MoleQLApi } from './protocol';

declare global {
  interface Window {
    moleql: MoleQLApi;
  }
}
