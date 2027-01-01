import { peopleActions } from './people.ts';
import { placeActions } from './places.ts';
import { productActions } from './products.ts';
import type { Registry } from './run.ts';
import { settingActions } from './settings.ts';
import { shoppingActions } from './shopping.ts';
import { stockActions } from './stock.ts';

/** Every action the app can run, see contracts/actions.md. */
export const actions: Registry = { ...placeActions, ...productActions, ...stockActions, ...peopleActions, ...shoppingActions, ...settingActions };
