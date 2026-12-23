/**
 * The Chat tab's two modes. Simplified (the default) hides where a design applies, the raster-images box, the model
 * menus and going back to a version from the chat; Advanced shows everything. The choice is remembered in the
 * panel's own storage, read synchronously, so the panel opens in the right mode without a flash of the other.
 */
export type ChatMode = 'simple' | 'advanced';

export const CHAT_MODE_KEY = 'ww.chatMode';
export const DEFAULT_CHAT_MODE: ChatMode = 'simple';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const panelStore = (): Store | null => (typeof localStorage === 'undefined' ? null : localStorage);

export function readChatMode(store: Store | null = panelStore()): ChatMode {
  try {
    const v = store?.getItem(CHAT_MODE_KEY);
    return v === 'advanced' || v === 'simple' ? v : DEFAULT_CHAT_MODE;
  } catch {
    return DEFAULT_CHAT_MODE;
  }
}

export function saveChatMode(mode: ChatMode, store: Store | null = panelStore()): void {
  try {
    store?.setItem(CHAT_MODE_KEY, mode);
  } catch {
    /* not remembered: this session still uses it */
  }
}
