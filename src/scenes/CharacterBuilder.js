import * as THREE from 'three';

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

  const skinMat = new THREE.MeshStandardMaterial({ color: skinTone, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.8 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.75 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.2 });

  const enableShadows = (mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.78, 12);
  const leftLeg = enableShadows(new THREE.Mesh(legGeo, pantsMat));
  leftLeg.position.set(-0.11, 0.44, 0);
  root.add(leftLeg);

  const rightLeg = enableShadows(new THREE.Mesh(legGeo, pantsMat));
  rightLeg.position.set(0.11, 0.44, 0);
  root.add(rightLeg);

  // Shoes
  const shoeGeo = new THREE.BoxGeometry(0.13, 0.09, 0.24);
  const leftShoe = enableShadows(new THREE.Mesh(shoeGeo, shoeMat));
  leftShoe.position.set(-0.11, 0.045, 0.04);
  root.add(leftShoe);

  const rightShoe = enableShadows(new THREE.Mesh(shoeGeo, shoeMat));
  rightShoe.position.set(0.11, 0.045, 0.04);
  root.add(rightShoe);

  // Torso
  const torsoGeo = new THREE.BoxGeometry(0.42, 0.56, 0.22);
  const torso = enableShadows(new THREE.Mesh(torsoGeo, shirtMat));
  torso.position.set(0, 1.11, 0);
  root.add(torso);

  // Arms
  const armGeo = new THREE.CylinderGeometry(0.065, 0.055, 0.52, 10);
  const leftArm = enableShadows(new THREE.Mesh(armGeo, shirtMat));
  leftArm.position.set(-0.27, 1.1, 0);
  leftArm.rotation.z = 0.08;
  root.add(leftArm);

  const rightArm = enableShadows(new THREE.Mesh(armGeo, shirtMat));
  rightArm.position.set(0.27, 1.1, 0);
  rightArm.rotation.z = -0.08;
  root.add(rightArm);

  // Hands
  const handGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const leftHand = enableShadows(new THREE.Mesh(handGeo, skinMat));
  leftHand.position.set(-0.29, 0.82, 0);
  root.add(leftHand);

  const rightHand = enableShadows(new THREE.Mesh(handGeo, skinMat));
  rightHand.position.set(0.29, 0.82, 0);
  root.add(rightHand);

  // Neck & Head
  const neckGeo = new THREE.CylinderGeometry(0.065, 0.07, 0.1, 10);
  const neck = enableShadows(new THREE.Mesh(neckGeo, skinMat));
  neck.position.set(0, 1.43, 0);
  root.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.6, 0);
  root.add(headGroup);

  const headGeo = new THREE.SphereGeometry(0.165, 18, 18);
  const head = enableShadows(new THREE.Mesh(headGeo, skinMat));
  headGroup.add(head);

  // Eyes
  const eyeGeo = new THREE.SphereGeometry(0.018, 8, 8);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.055, 0.02, 0.148);
  headGroup.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.055, 0.02, 0.148);
  headGroup.add(rightEye);

  // Hair styles
  const hairGroup = new THREE.Group();
  headGroup.add(hairGroup);

  if (hairStyle === 'buzz') {
    const cap = enableShadows(new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat));
    cap.position.y = 0.01;
    hairGroup.add(cap);
  } else if (hairStyle === 'medium') {
    const top = enableShadows(new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat));
    top.position.y = 0.02;
    hairGroup.add(top);

    const back = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.16), hairMat));
    back.position.set(0, -0.04, -0.09);
    hairGroup.add(back);
  } else if (hairStyle === 'curly') {
    const offsets = [
      [0, 0.15, 0], [-0.1, 0.13, 0.05], [0.1, 0.13, 0.05],
      [-0.12, 0.08, -0.06], [0.12, 0.08, -0.06], [0, 0.12, -0.11],
      [-0.07, 0.16, -0.06], [0.07, 0.16, -0.06]
    ];
    const puffGeo = new THREE.SphereGeometry(0.085, 10, 10);
    for (const [x, y, z] of offsets) {
      const puff = enableShadows(new THREE.Mesh(puffGeo, hairMat));
      puff.position.set(x, y, z);
      hairGroup.add(puff);
    }
  } else {
    // 'short' default
    const cap = enableShadows(new THREE.Mesh(new THREE.SphereGeometry(0.176, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat));
    cap.position.y = 0.02;
    hairGroup.add(cap);

    const fringe = enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.08), hairMat));
    fringe.position.set(0, 0.13, 0.12);
    hairGroup.add(fringe);
  }

  return root;
}
