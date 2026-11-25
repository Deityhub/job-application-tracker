/**
 * Test setup: mock the Chrome extension APIs used by src/shared/storage
 * so the storage layer can be unit-tested outside of an extension context.
 */

const storageData: Record<string, unknown> = {};
const listeners: Array<(changes: Record<string, { newValue?: unknown; oldValue?: unknown }>, areaName: string) => void> = [];

function cloneDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const mockStorageArea = {
  async get(keys?: string | string[] | null | object): Promise<Record<string, unknown>> {
    if (keys === null || keys === undefined) {
      return cloneDeep(storageData);
    }
    if (typeof keys === 'string') {
      const val = storageData[keys];
      return val === undefined ? {} : { [keys]: cloneDeep(val) };
    }
    if (Array.isArray(keys)) {
      const result: Record<string, unknown> = {};
      for (const key of keys) {
        if (key in storageData) {
          result[key] = cloneDeep(storageData[key]);
        }
      }
      return result;
    }
    // object with default values
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(keys)) {
      if (key in storageData) {
        result[key] = cloneDeep(storageData[key]);
      } else {
        result[key] = (keys as Record<string, unknown>)[key];
      }
    }
    return result;
  },
  async set(items: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(items)) {
      const oldValue = storageData[key];
      storageData[key] = value;
      if (listeners.length && JSON.stringify(oldValue) !== JSON.stringify(value)) {
        const changes: Record<string, { newValue?: unknown; oldValue?: unknown }> = {};
        for (const k of Object.keys(items)) {
          changes[k] = { newValue: storageData[k], oldValue };
        }
        for (const listener of listeners) {
          listener(changes, 'local');
        }
      }
    }
  },
  async remove(keys: string | string[]): Promise<void> {
    const keyList = Array.isArray(keys) ? keys : [keys];
    for (const key of keyList) {
      if (key in storageData) {
        delete storageData[key];
        for (const listener of listeners) {
          listener({ [key]: { newValue: undefined, oldValue: storageData[key] } }, 'local');
        }
      }
    }
  },
  async clear(): Promise<void> {
    for (const key of Object.keys(storageData)) {
      delete storageData[key];
    }
    for (const listener of listeners) {
      listener({}, 'local');
    }
  },
  async getBytesInUse(): Promise<number> {
    return new TextEncoder().encode(JSON.stringify(storageData)).length;
  },
  onChanged: {
    addListener(listener: (changes: unknown, areaName: string) => void): void {
      listeners.push(listener as typeof listeners[number]);
    },
    removeListener(): void {
      // no-op
    },
  },
};

// Expose a chrome mock on globalThis so src modules that import chrome directly
// (e.g. background, content) can also be tested if needed.
(globalThis as unknown as Record<string, unknown>).chrome = {
  storage: {
    local: mockStorageArea,
  },
  runtime: {
    getURL: (path: string) => path,
    onMessage: { addListener: () => {} },
    onInstalled: { addListener: () => {} },
    onStartup: { addListener: () => {} },
  },
  alarms: {
    create: async () => {},
    clear: async () => {},
    onAlarm: { addListener: () => {} },
  },
  notifications: {
    create: async () => {},
    onClicked: { addListener: () => {} },
  },
  contextMenus: {
    removeAll: async () => {},
    create: async () => {},
    onClicked: { addListener: () => {} },
  },
  action: {
    setBadgeBackgroundColor: async () => {},
    setBadgeTextColor: async () => {},
    setBadgeText: async () => {},
    setTitle: async () => {},
  },
  tabs: {
    query: async () => [],
    sendMessage: async () => undefined,
    create: async () => undefined,
    update: async () => undefined,
  },
  windows: {
    update: async () => undefined,
  },
} as unknown;

export {};
