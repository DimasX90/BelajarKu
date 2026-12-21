export type AppNotificationPermission = NotificationPermission | 'unsupported';

export function getNotificationPermissionState(): AppNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestAppNotificationPermission(): Promise<AppNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission !== 'default') {
    return Notification.permission;
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

interface SystemNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  requireInteraction?: boolean;
  vibrate?: number[];
}

/**
 * Displays a native OS/browser notification.
 * Prefers ServiceWorkerRegistration.showNotification (required on Android Chrome/PWA
 * for background & lock-screen delivery) and falls back to `new Notification`.
 */
export async function sendSystemNotification({
  title,
  body,
  tag,
  requireInteraction = false,
  vibrate = [250, 120, 250, 120, 300],
}: SystemNotificationPayload): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) {
        const options: NotificationOptions & {
          vibrate?: number[];
          renotify?: boolean;
        } = {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag,
          renotify: Boolean(tag),
          requireInteraction,
          silent: false,
          vibrate,
        };
        await registration.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall back to window.Notification below
  }

  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag,
      requireInteraction,
      silent: false,
    });
    return true;
  } catch {
    return false;
  }
}
