// إعدادات مركزية لكل الميزات الجديدة
export const TUNING = {
  hands: {
    visible: true,
    rightPos: { x: 0.26, y: -0.21, z: -0.38 },
    leftPos:  { x: -0.26, y: -0.21, z: -0.38 },
    rightRot: { x: -0.30, y: -0.15, z: 0.0 },
    leftRot:  { x: -0.30, y: 0.15, z: 0.0 },
    bobAmp: 0.014,
    bobSpeed: 9.5,
    scale: 1.0,
    skinColor: '#e5b899',
    skinRoughness: 0.62,
    sleeveColor: '#1f2937',
    sleeveCuff: '#0f172a',
    shadow: false,
  },
  inventory: {
    panelWidth: '270px',
    startingItems: ['phone', 'keys', 'wallet', 'ticket'],
  },
  heldItems: {
    anchorOffset: { x: 0, y: -0.02, z: -0.16 },
  },
};
