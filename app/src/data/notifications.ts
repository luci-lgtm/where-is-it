import { api } from './api.ts';

export const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const worker = () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);

async function current() {
  if (!supported) return null;
  const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

const save = (subscription: PushSubscription) => {
  const { endpoint, keys } = subscription.toJSON();
  return api('/api/push', { endpoint, keys }, 'PUT');
};

/** Whether this device has notifications on; also makes sure the laptop still knows. */
export async function isOn() {
  const subscription = await current();
  if (!subscription || Notification.permission !== 'granted') return false;
  await save(subscription);
  return true;
}

/** Call from a tap: browsers only ask for permission then. */
export async function turnOn(key: string) {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Notifications are blocked. Allow them for this site in the browser settings.');
  }
  await worker();
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await save(subscription);
}

export async function turnOff() {
  const subscription = await current();
  if (!subscription) return;
  await subscription.unsubscribe();
  // If the laptop cannot be reached, the push service reports the device gone later.
  await api('/api/push', { endpoint: subscription.endpoint }, 'DELETE').catch(() => {});
}
