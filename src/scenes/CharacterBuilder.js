import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export function buildCharacter(appearance = {}) {
  const {
    skinTone = '#d9a78b',
    hairStyle = 'short',
    hairColor = '#241c18',
    shirtColor = '#1e3a5f',
    pantsColor = '#1f2937'
  } = appearance;

  const root = new THREE.Group();
  root.name = 'Character';

  // Materials
  const skinMat = new THREE.MeshStandardMaterial({ color: skinTone, roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.78 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.75 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 });
  const soleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.2 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.15 });
  const mouthMat = new THREE.MeshStandardMaterial({ color: '#8c4a4a', roughness: 0.7 });

  const shadow = (mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // --- Pelvis / Hips ---
  const hips = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.16, 0.2, 3, 0.05), pantsMat));
  hips.position.set(0, 0.82, 0);
  root.add(hips);

  // --- Legs (with Hip Pivots for Walk/Sit Animation) ---
  const createLeg = (side) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.1, 0.8, 0);

    const upperLeg = shadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.3, 6, 12), pantsMat));
    upperLeg.position.y = -0.2;
    legPivot.add(upperLeg);

    const lowerLeg = shadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.3, 6, 12), pantsMat));
    lowerLeg.position.y = -0.52;
    legPivot.add(lowerLeg);

    // Sneaker (body + white sole)
    const shoe = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.085, 0.23, 3, 0.03), shoeMat));
    shoe.position.set(0, -0.73, 0.045);
    legPivot.add(shoe);

    const sole = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.126, 0.025, 0.24, 2, 0.01), soleMat));
    sole.position.set(0, -0.775, 0.045);
    legPivot.add(sole);

    return legPivot;
  };

  const leftLeg = createLeg(-1);
  const rightLeg = createLeg(1);
  root.add(leftLeg, rightLeg);

  // --- Upper Body Group (Torso + Arms + Head) ---
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.88, 0);
  root.add(upperBody);

  // T-Shirt Torso
  const torso = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.5, 0.21, 4, 0.065), shirtMat));
  torso.position.set(0, 0.26, 0);
  upperBody.add(torso);

  // Collar
  const collar = shadow(new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.018, 8, 18), shirtMat));
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.5, 0.005);
  upperBody.add(collar);

  // --- Arms (with Shoulder Pivots) ---
  const createArm = (side) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.24, 0.46, 0);

    // T-shirt sleeve
    const sleeve = shadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.14, 6, 12), shirtMat));
    sleeve.position.y = -0.08;
    armPivot.add(sleeve);

    // Forearm (skin)
    const forearm = shadow(new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.28, 6, 12), skinMat));
    forearm.position.y = -0.3;
    armPivot.add(forearm);

    // Stylized Hand
    const hand = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.065, 0.09, 0.045, 3, 0.02), skinMat));
    hand.position.set(0, -0.49, 0.01);
    armPivot.add(hand);

    armPivot.rotation.z = side * -0.07;
    return armPivot;
  };

  const leftArm = createArm(-1);
  const rightArm = createArm(1);
  upperBody.add(leftArm, rightArm);

  // --- Neck & Head ---
  const neck = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.11, 12), skinMat));
  neck.position.set(0, 0.54, 0);
  upperBody.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0);
  upperBody.add(headGroup);

  // Stylized slightly oval head
  const head = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.155, 22, 22), skinMat));
  head.scale.set(0.95, 1.06, 0.98);
  headGroup.add(head);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.032, 10, 10);
  [-1, 1].forEach((side) => {
    const ear = shadow(new THREE.Mesh(earGeo, skinMat));
    ear.scale.set(0.55, 1.1, 0.8);
    ear.position.set(side * 0.145, -0.01, -0.01);
    headGroup.add(ear);
  });

  // Eyes (white + pupil) & Eyebrows
  [-1, 1].forEach((side) => {
    const eyeWhite = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), eyeWhiteMat);
    eyeWhite.scale.set(1, 1.1, 0.6);
    eyeWhite.position.set(side * 0.052, 0.015, 0.138);
    headGroup.add(eyeWhite);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), pupilMat);
    pupil.position.set(side * 0.052, 0.015, 0.151);
    headGroup.add(pupil);

    const brow = new THREE.Mesh(new RoundedBoxGeometry(0.046, 0.012, 0.015, 2, 0.004), hairMat);
    brow.position.set(side * 0.052, 0.052, 0.142);
    brow.rotation.z = side * -0.08;
    headGroup.add(brow);
  });

  // Nose & Mouth
  const nose = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 10), skinMat));
  nose.scale.set(0.85, 1.15, 1.1);
  nose.position.set(0, -0.018, 0.152);
  headGroup.add(nose);

  const mouth = new THREE.Mesh(new RoundedBoxGeometry(0.052, 0.01, 0.01, 2, 0.004), mouthMat);
  mouth.position.set(0, -0.065, 0.142);
  headGroup.add(mouth);

  // --- Hair Styles (properly fitted to the head) ---
  const hairGroup = new THREE.Group();
  headGroup.add(hairGroup);

  if (hairStyle === 'buzz') {
    const cap = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 20, 0, Math.PI * 2, 0, Math.PI * 0.54), hairMat));
    cap.scale.set(0.96, 1.07, 0.99);
    cap.position.y = 0.006;
    hairGroup.add(cap);
  } else if (hairStyle === 'medium') {
    const top = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.168, 20, 20, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat));
    top.scale.set(0.98, 1.08, 1.02);
    top.position.set(0, 0.015, -0.005);
    hairGroup.add(top);

    const back = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.29, 0.22, 0.15, 3, 0.05), hairMat));
    back.position.set(0, -0.03, -0.085);
    hairGroup.add(back);
  } else if (hairStyle === 'curly') {
    const baseCap = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.162, 18, 18, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat));
    baseCap.scale.set(0.96, 1.06, 0.99);
    hairGroup.add(baseCap);

    const puffGeo = new THREE.SphereGeometry(0.068, 10, 10);
    const offsets = [
      [0, 0.16, 0.02], [-0.08, 0.15, 0.06], [0.08, 0.15, 0.06],
      [-0.12, 0.11, -0.02], [0.12, 0.11, -0.02], [0, 0.14, -0.09],
      [-0.07, 0.13, -0.09], [0.07, 0.13, -0.09], [0, 0.14, 0.09]
    ];
    for (const [x, y, z] of offsets) {
      const puff = shadow(new THREE.Mesh(puffGeo, hairMat));
      puff.position.set(x, y, z);
      hairGroup.add(puff);
    }
  } else {
    // 'short' default (clean stylized fade + volume on top)
    const cap = shadow(new THREE.Mesh(new THREE.SphereGeometry(0.164, 20, 20, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat));
    cap.scale.set(0.97, 1.07, 1.0);
    cap.position.y = 0.01;
    hairGroup.add(cap);

    const topVolume = shadow(new THREE.Mesh(new RoundedBoxGeometry(0.21, 0.065, 0.22, 3, 0.03), hairMat));
    topVolume.position.set(0, 0.155, 0.025);
    topVolume.rotation.x = -0.12;
    hairGroup.add(topVolume);
  }

  // Expose rig pivots for animations (idle, walk, sit)
  root.userData.rig = {
    upperBody,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg
  };

  return root;
}

