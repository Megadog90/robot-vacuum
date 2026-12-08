// The robot's battery: how long it lasts, when it heads home, how fast it charges.
export const BATTERY_LOW = 15; // % — at this level it goes home to charge
export const DRIVE_SECONDS = 190; // seconds of driving from 100 % to 0 % (about five rooms to 15 %)
export const CHARGE_SECONDS = 7; // seconds from 15 % back to 100 %

export const DRAIN_RATE = 100 / DRIVE_SECONDS; // % per second while driving
export const CHARGE_RATE = (100 - BATTERY_LOW) / CHARGE_SECONDS; // % per second on the dock

export function batteryColor(level) {
  if (level > 50) return 'green';
  if (level > BATTERY_LOW) return 'yellow';
  return 'red';
}
