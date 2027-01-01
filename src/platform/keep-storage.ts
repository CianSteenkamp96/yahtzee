/**
 * Asks the browser to keep our storage, also when the device is full. Only for an app on the home screen,
 * because Firefox shows a question, and in a tab nobody would know why. See decision 0013.
 */
export function keepStorage(): void {
  const { storage } = navigator;
  if (!storage?.persist) return;
  const ask = async () => {
    try {
      if (!(await storage.persisted())) await storage.persist();
    } catch {
      // The games stay as they are: kept, until the device is full.
    }
  };
  addEventListener('appinstalled', ask);
  if (matchMedia('(display-mode: standalone)').matches) void ask();
}

/**
 * If this is a tab on an iPhone or iPad. Safari deletes what a tab stored after 7 days without a visit, and an app
 * on the home screen has a storage of its own.
 */
export const isSafariTab = () => (navigator as { standalone?: boolean }).standalone === false;
