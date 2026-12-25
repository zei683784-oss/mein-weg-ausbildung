/**
 * FeatureFlags.js
 * Central toggle config for "Freeze, Don't Delete — One Complete Fun Day".
 * Heavy background systems remain intact on disk and can be re-enabled
 * individually by flipping their flag to `true`.
 */
export const FEATURE_FLAGS = Object.freeze({
  dynamicEconomyPulseSystem: false,
  seasonAndCalendarSystem: false,
  opportunityWindowSystem: false,
  worldMemorySystem: false,
  lifeCompassSystem: false,
  careerPathSystem: false,
  socialGraphSystem: false,
  npcLifeLoopSystem: false,
  innerLifeSystem: false
});

export function isFeatureEnabled(name) {
  return Boolean(FEATURE_FLAGS[name]);
}
