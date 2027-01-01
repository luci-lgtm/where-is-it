/** A quantity after a change of `difference` thousandths: never below zero. */
export const adjusted = (quantity: number, difference: number) => Math.max(0, quantity + difference);
