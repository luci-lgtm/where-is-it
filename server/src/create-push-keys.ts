// Prints a new pair of notification keys, as lines for .env.
// docker compose run --rm --no-deps server node server/src/create-push-keys.ts
import { generateVAPIDKeys } from 'web-push';

const { publicKey, privateKey } = generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}`);
