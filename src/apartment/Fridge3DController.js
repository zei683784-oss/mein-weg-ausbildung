import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { getFridgeMeals } from '../systems/LifeEconomyModule.js';

/**
 * Dynamic inventory-synced 3D contents inside the openable apartment refrigerator.
 * Uses cached low-poly geometries, cached materials, and cached procedural CanvasTextures
 * so zero textures or materials are allocated per frame.
 */
export class Fridge3DController {
  constructor(apartment) {
    this._apartment = apartment;
    this._geos = new Set();
    this._mats = new Set();
    this._texs = [];
    this._items = [];
    this._extraBoxes = [];
    this._pickTargets = [];
    this._selectedItem = null;
    this._highlightBaseEmissive = null;

    this._contentsGroup = new THREE.Group();
    this._contentsGroup.name = 'fridge-inventory-items';
    this._contentsGroup.userData.dynamic = true;
    this._apartment.group.add(this._contentsGroup);

    this._doorExtras = new THREE.Group();
    this._doorExtras.name = 'fridge-door-inventory';
    if (this._apartment._fridgeDoor) {
      this._apartment._fridgeDoor.add(this._doorExtras);
    }

    this._highlightMat = this._bm({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this._highlightRing = new THREE.Mesh(
      this._g(new THREE.RingGeometry(0.068, 0.088, 20)),
      this._highlightMat
    );
    this._highlightRing.rotation.x = -Math.PI / 2;
    this._highlightRing.visible = false;
    this._contentsGroup.add(this._highlightRing);

    this._buildItems();
    this._buildEmptyStateProps();
    this.sync();
  }

  _g(geo) {
    this._geos.add(geo);
    return geo;
  }

  _m(opts) {
    const m = new THREE.MeshStandardMaterial(opts);
    this._mats.add(m);
    return m;
  }

  _bm(opts) {
    const m = new THREE.MeshBasicMaterial(opts);
    this._mats.add(m);
    return m;
  }

  _tex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this._texs.push(t);
    return t;
  }

  _labelTex(title, sub, bg, fg, accent) {
    return this._tex(192, 96, (g, w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = accent;
      g.fillRect(0, 0, w, 18);
      g.strokeStyle = 'rgba(15,23,42,0.22)';
      g.lineWidth = 4;
      g.strokeRect(2, 2, w - 4, h - 4);
      g.fillStyle = fg;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = 'bold 28px sans-serif';
      g.fillText(title, w / 2, 50);
      if (sub) {
        g.font = 'bold 18px sans-serif';
        g.fillStyle = accent === '#f8fafc' ? fg : accent;
        g.fillText(sub, w / 2, 78);
      }
    });
  }

  _put(geo, mat, x, y, z, parent, rot = null) {
    const mesh = new THREE.Mesh(this._g(geo), mat);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(mesh);
    return mesh;
  }

  _registerPick(mesh, payload, itemKey = '') {
    mesh.userData.fridgePick = payload;
    if (itemKey) mesh.userData.fridgeItemKey = itemKey;
    this._pickTargets.push(mesh);
    return mesh;
  }

  _addItem(meta, parent, pos, builder) {
    const group = new THREE.Group();
    group.position.set(pos[0], pos[1], pos[2]);
    group.userData.fridgeItemKey = meta.id;
    parent.add(group);

    const primaryMat = builder(group);
    // Generous invisible tap hitbox for reliable mobile touch raycasting
    const baseHit = meta.hitSize || [0.18, 0.18, 0.18];
    const hitSize = [
      Math.max(baseHit[0], 0.18),
      Math.max(baseHit[1], 0.15),
      Math.max(baseHit[2], 0.18)
    ];
    const hitMesh = this._put(
      new THREE.BoxGeometry(hitSize[0], hitSize[1], hitSize[2]),
      this._mHitbox(),
      0,
      meta.hitY ?? hitSize[1] * 0.45,
      0,
      group
    );
    hitMesh.userData.fridgeItemKey = meta.id;

    const item = {
      ...meta,
      group,
      primaryMat,
      baseScale: 1,
      basePos: new THREE.Vector3(pos[0], pos[1], pos[2]),
      isDoorChild: parent === this._doorExtras
    };
    this._registerPick(hitMesh, { kind: 'item', item }, meta.id);
    this._items.push(item);
    return item;
  }

  _mHitbox() {
    if (!this._hitMat) {
      // Never use visible:false because raycasting may skip invisible materials;
      // transparent opacity:0 keeps hitboxes invisible visually while fully pickable.
      this._hitMat = this._bm({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
        side: THREE.DoubleSide
      });
    }
    return this._hitMat;
  }

  getVisibleItems() {
    return this._items.filter((it) => it && it.group && it.group.visible);
  }

  _buildItems() {
    // Shelf top surfaces from ApartmentModule._buildFridge():
    //   Shelf 1 (above crisper): y = 1.045, x ∈ [2.85, 3.24], z ∈ [1.35, 1.85]
    //   Shelf 2 (middle):        y = 1.305, x ∈ [2.85, 3.24], z ∈ [1.35, 1.85]
    //   Shelf 3 (top):           y = 1.555, x ∈ [2.85, 3.24], z ∈ [1.35, 1.85]
    //   Door middle rack base:   y = 1.318 (door local: x ≈ 0.062, z ∈ [0.14, 0.50])

    // Shared basic materials
    const mWhite = this._m({ color: '#f8fafc', roughness: 0.45 });
    const mCapRed = this._m({ color: '#dc2626', roughness: 0.38 });
    const mCapBlue = this._m({ color: '#0284c7', roughness: 0.38 });

    // 1. Meal 1 — Pasta & Pesto container (Middle shelf, front-center) -> cook recipeIdx 0
    const pastaTex = this._labelTex('PESTO', 'PASTA', '#ecfdf5', '#14532d', '#16a34a');
    this._addItem(
      {
        id: 'pasta_box',
        kind: 'meal',
        recipeIdx: 0,
        titleAr: 'باستا بيستو',
        actionLabel: '🍳 طبخ باستا بيستو',
        hitSize: [0.19, 0.12, 0.19],
        hitY: 0.045
      },
      this._contentsGroup,
      [2.98, 1.308, 1.52],
      (g) => {
        const mBody = this._m({ color: '#dcfce7', roughness: 0.42 });
        const mLid = this._m({ map: pastaTex, roughness: 0.38 });
        this._put(new RoundedBoxGeometry(0.14, 0.075, 0.16, 2, 0.012), mBody, 0, 0.038, 0, g);
        this._put(new THREE.BoxGeometry(0.145, 0.012, 0.165), mLid, 0, 0.08, 0, g);
        return mBody;
      }
    );

    // 2. Meal 2 — 6 Bio Eier Carton (Middle shelf, right) -> cook recipeIdx 1
    const eggTex = this._labelTex('6 EIER', 'BIO · DE', '#fef9c3', '#713f12', '#ca8a04');
    this._addItem(
      {
        id: 'egg_carton',
        kind: 'meal',
        recipeIdx: 1,
        titleAr: 'أومليت جبنة (بيض)',
        actionLabel: '🍳 طبخ أومليت جبنة',
        hitSize: [0.19, 0.11, 0.21],
        hitY: 0.04
      },
      this._contentsGroup,
      [3.04, 1.308, 1.73],
      (g) => {
        const mCarton = this._m({ color: '#d6c3a1', roughness: 0.85 });
        const mLbl = this._m({ map: eggTex, roughness: 0.65 });
        this._put(new RoundedBoxGeometry(0.12, 0.068, 0.17, 1, 0.008), mCarton, 0, 0.034, 0, g);
        this._put(new THREE.PlaneGeometry(0.105, 0.14), mLbl, 0, 0.07, 0, g, [-Math.PI / 2, 0, Math.PI / 2]);
        return mCarton;
      }
    );

    // 3. Meal 3 — Frische Vollmilch 3,5% Carton (Shelf 1, left) -> quick drink snack
    const milkTex = this._labelTex('MILCH', '3,5% FRISCH', '#f8fafc', '#1e3a8a', '#2563eb');
    this._addItem(
      {
        id: 'milk_carton',
        kind: 'snack',
        titleAr: 'حليب طازج (Vollmilch)',
        actionLabel: '🥛 شرب الحليب (+14 شبع · +10 طاقة)',
        hunger: 14,
        energy: 10,
        mood: 5,
        toastMsg: '🥛 شربت حليب طازج! (+14 شبع · +10 طاقة)',
        hitSize: [0.14, 0.24, 0.14],
        hitY: 0.11
      },
      this._contentsGroup,
      [2.97, 1.048, 1.44],
      (g) => {
        const mMilk = this._m({ map: milkTex, roughness: 0.42 });
        this._put(new RoundedBoxGeometry(0.082, 0.19, 0.082, 1, 0.006), mMilk, 0, 0.095, 0, g);
        this._put(new THREE.CylinderGeometry(0.016, 0.016, 0.022, 8), mCapBlue, 0.015, 0.20, 0, g);
        return mMilk;
      }
    );

    // 4. Meal 4 — Hähnchen-Pfanne fresh meal box (Shelf 1, right) -> cook recipeIdx 2
    const pfanneTex = this._labelTex('PFANNE', 'CHICKEN', '#fef2f2', '#7f1d1d', '#dc2626');
    this._addItem(
      {
        id: 'chicken_box',
        kind: 'meal',
        recipeIdx: 2,
        titleAr: 'دجاج وخضار',
        actionLabel: '🍳 طبخ دجاج وخضار',
        hitSize: [0.20, 0.12, 0.21],
        hitY: 0.048
      },
      this._contentsGroup,
      [3.04, 1.048, 1.69],
      (g) => {
        const mBody = this._m({ color: '#fee2e2', roughness: 0.4 });
        const mTop = this._m({ map: pfanneTex, roughness: 0.36 });
        this._put(new RoundedBoxGeometry(0.16, 0.082, 0.18, 2, 0.012), mBody, 0, 0.041, 0, g);
        this._put(new THREE.BoxGeometry(0.165, 0.012, 0.185), mTop, 0, 0.086, 0, g);
        return mBody;
      }
    );

    // 5. Meal 5 — Apfelschorle Pfand Bottle (on the inside door rack!) -> quick drink + 1 Pfand
    const schorleTex = this._labelTex('SCHORLE', 'APFEL · PFAND', '#ecfccb', '#365314', '#65a30d');
    this._addItem(
      {
        id: 'apfelschorle',
        kind: 'snack',
        titleAr: 'عصير Apfelschorle',
        actionLabel: '🧃 شرب عصير (+16 طاقة · +1 Pfand)',
        hunger: 6,
        energy: 16,
        mood: 7,
        addPfand: 1,
        toastMsg: '🧃 انتعاش Apfelschorle! (+16 طاقة · +1 قنينة Pfand)',
        hitSize: [0.11, 0.25, 0.11],
        hitY: 0.11
      },
      this._doorExtras,
      [0.062, 1.32, 0.32],
      (g) => {
        const mBot = this._m({ color: '#84cc16', roughness: 0.2, metalness: 0.08, transparent: true, opacity: 0.88 });
        const mLbl = this._m({ map: schorleTex, roughness: 0.4 });
        this._put(new THREE.CylinderGeometry(0.032, 0.035, 0.18, 12), mBot, 0, 0.09, 0, g);
        this._put(new THREE.CylinderGeometry(0.034, 0.034, 0.075, 12), mLbl, 0, 0.09, 0, g);
        this._put(new THREE.CylinderGeometry(0.014, 0.026, 0.04, 10), mBot, 0, 0.195, 0, g);
        this._put(new THREE.CylinderGeometry(0.015, 0.015, 0.018, 8), mCapRed, 0, 0.22, 0, g);
        return mBot;
      }
    );

    // 6. Meal 6 — Joghurt & Beeren cup (Top shelf, left) -> quick snack
    const jogTex = this._labelTex('JOGHURT', 'BEEREN', '#fdf2f8', '#831843', '#db2777');
    this._addItem(
      {
        id: 'yogurt_cup',
        kind: 'snack',
        titleAr: 'زبادي بالتوت (Joghurt)',
        actionLabel: '🥄 أكل زبادي (+14 شبع · +8 طاقة)',
        hunger: 14,
        energy: 8,
        mood: 6,
        toastMsg: '🥄 وجبة خفيفة زبادي بالتوت! (+14 شبع · +8 طاقة)',
        hitSize: [0.13, 0.12, 0.13],
        hitY: 0.055
      },
      this._contentsGroup,
      [2.97, 1.558, 1.48],
      (g) => {
        const mLid = this._m({ map: jogTex, roughness: 0.35 });
        this._put(new THREE.CylinderGeometry(0.048, 0.038, 0.09, 12), mWhite, 0, 0.045, 0, g);
        this._put(new THREE.CircleGeometry(0.05, 12), mLid, 0, 0.091, 0, g, [-Math.PI / 2, 0, 0]);
        return mWhite;
      }
    );

    // 7. Meal 7 — German Gouda Käse block (Top shelf, right) -> quick snack
    const goudaTex = this._labelTex('GOUDA', 'KÄSE 48%', '#fef08a', '#78350f', '#d97706');
    this._addItem(
      {
        id: 'gouda_cheese',
        kind: 'snack',
        titleAr: 'جبنة Gouda ألمانية',
        actionLabel: '🧀 تناول جبنة Gouda (+16 شبع · +8 طاقة)',
        hunger: 16,
        energy: 8,
        mood: 5,
        toastMsg: '🧀 جبنة Gouda لذيذة! (+16 شبع · +8 طاقة)',
        hitSize: [0.16, 0.11, 0.18],
        hitY: 0.045
      },
      this._contentsGroup,
      [3.03, 1.558, 1.72],
      (g) => {
        const mCheese = this._m({ color: '#facc15', roughness: 0.55 });
        const mLbl = this._m({ map: goudaTex, roughness: 0.45 });
        this._put(new RoundedBoxGeometry(0.11, 0.068, 0.14, 2, 0.012), mCheese, 0, 0.034, 0, g);
        this._put(new THREE.PlaneGeometry(0.09, 0.11), mLbl, 0, 0.07, 0, g, [-Math.PI / 2, 0, Math.PI / 2]);
        return mCheese;
      }
    );

    // Extra stacked boxes when player has > 7 meals (purely visual reinforcement, shares geo & mat)
    const extraGeo = this._g(new RoundedBoxGeometry(0.12, 0.065, 0.13, 1, 0.01));
    const extraMat = this._m({ color: '#bbf7d0', roughness: 0.45 });
    [
      [3.16, 1.342, 1.52],
      [3.16, 1.592, 1.50],
      [3.16, 1.082, 1.46]
    ].forEach(([ex, ey, ez]) => {
      const m = new THREE.Mesh(extraGeo, extraMat);
      m.position.set(ex, ey, ez);
      this._contentsGroup.add(m);
      this._extraBoxes.push(m);
    });
  }

  _buildEmptyStateProps() {
    // 1. Single tiny leftover water bottle on top shelf back corner when meals === 0
    const wg = new THREE.Group();
    wg.position.set(3.16, 1.558, 1.74);
    this._contentsGroup.add(wg);
    this._leftoverWater = wg;

    const mWater = this._m({ color: '#bae6fd', transparent: true, opacity: 0.62, roughness: 0.12 });
    const mCap = this._m({ color: '#0284c7', roughness: 0.4 });
    this._put(new THREE.CylinderGeometry(0.025, 0.027, 0.13, 10), mWater, 0, 0.065, 0, wg);
    this._put(new THREE.CylinderGeometry(0.012, 0.022, 0.028, 8), mWater, 0, 0.142, 0, wg);
    this._put(new THREE.CylinderGeometry(0.013, 0.013, 0.014, 8), mCap, 0, 0.16, 0, wg);
    const waterHit = this._put(new THREE.BoxGeometry(0.16, 0.24, 0.16), this._mHitbox(), 0, 0.1, 0, wg);
    wg.userData.fridgeItemKey = '__water__';
    this._registerPick(waterHit, { kind: 'water' }, '__water__');

    // 2. Slightly tilted yellow sticky note on the inside of the open upper fridge door reading "EDEKA 🛒"
    const noteTex = this._tex(256, 256, (g, w, h) => {
      g.fillStyle = '#fef08a';
      g.fillRect(0, 0, w, h);
      // Slight adhesive tape strip at top
      g.fillStyle = 'rgba(255,255,255,0.65)';
      g.fillRect(w / 2 - 42, 6, 84, 24);
      g.strokeStyle = 'rgba(202,138,4,0.35)';
      g.lineWidth = 6;
      g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#1e3a8a';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '900 48px sans-serif';
      g.fillText('EDEKA', w / 2, 112);
      g.font = '56px sans-serif';
      g.fillText('🛒', w / 2, 178);
    });
    const noteGeo = this._g(new THREE.PlaneGeometry(0.17, 0.17));
    const noteMat = this._bm({ map: noteTex, side: THREE.DoubleSide });
    const note = new THREE.Mesh(noteGeo, noteMat);
    // Inside upper liner of door (+X face at x=0.026; parallel in-plane tilt above top rack lip at y=1.598)
    note.position.set(0.032, 1.70, 0.31);
    note.rotation.order = 'YXZ';
    note.rotation.set(0, Math.PI / 2, -0.09);
    this._doorExtras.add(note);
    this._stickyNote = note;
    this._registerPick(note, { kind: 'sticky' }, '__sticky__');
  }

  sync() {
    const meals = getFridgeMeals();
    this._items.forEach((it, idx) => {
      it.group.visible = idx < meals;
    });
    this._extraBoxes.forEach((mesh, idx) => {
      mesh.visible = meals > 7 + idx;
    });

    const isEmpty = meals <= 0;
    if (this._leftoverWater) this._leftoverWater.visible = isEmpty;
    if (this._stickyNote) this._stickyNote.visible = isEmpty;

    if (this._selectedItem && !this._selectedItem.group.visible) {
      this.clearSelection();
    }
    return meals;
  }

  selectItem(item) {
    if (this._selectedItem === item) return item;
    this.clearSelection();
    if (!item || !item.group.visible) return null;

    this._selectedItem = item;
    if (item.primaryMat && item.primaryMat.emissive) {
      this._highlightBaseEmissive = item.primaryMat.emissive.getHex();
      item.primaryMat.emissive.set('#0284c7');
      item.primaryMat.emissiveIntensity = 0.42;
    }
    if (!item.isDoorChild) {
      this._highlightRing.position.set(item.basePos.x, item.basePos.y + 0.004, item.basePos.z);
      this._highlightRing.visible = true;
    } else {
      this._highlightRing.visible = false;
    }
    return item;
  }

  clearSelection() {
    if (this._selectedItem) {
      const prev = this._selectedItem;
      prev.group.scale.setScalar(1);
      if (prev.primaryMat && prev.primaryMat.emissive && this._highlightBaseEmissive !== null) {
        prev.primaryMat.emissive.setHex(this._highlightBaseEmissive);
        prev.primaryMat.emissiveIntensity = 0;
      }
      this._selectedItem = null;
      this._highlightBaseEmissive = null;
    }
    this._highlightRing.visible = false;
  }

  getSelectedItem() {
    return this._selectedItem;
  }

  pick(raycaster, ndc, camera) {
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    // Raycast ONLY against itemPickTargets so fridge body/door can never block mobile taps
    const itemPickTargets = [];
    for (let i = 0; i < this._pickTargets.length; i++) {
      const obj = this._pickTargets[i];
      if (!obj) continue;
      let vis = true;
      for (let p = obj; p; p = p.parent) {
        if (!p.visible) { vis = false; break; }
      }
      if (vis) itemPickTargets.push(obj);
    }
    if (itemPickTargets.length === 0) return null;
    const hits = raycaster.intersectObjects(itemPickTargets, false);
    for (let i = 0; i < hits.length; i++) {
      let cur = hits[i].object;
      while (cur) {
        if (cur.userData?.fridgePick) {
          return cur.userData.fridgePick;
        }
        const key = cur.userData?.fridgeItemKey;
        if (key) {
          if (key === '__water__') return { kind: 'water' };
          if (key === '__sticky__') return { kind: 'sticky' };
          const found = this._items.find((it) => it.id === key && it.group.visible);
          if (found) return { kind: 'item', item: found };
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  update(t) {
    if (this._selectedItem && this._selectedItem.group.visible) {
      const pulse = 1.05 + Math.sin(t * 5.2) * 0.03;
      this._selectedItem.group.scale.setScalar(pulse);
      if (this._highlightRing.visible) {
        this._highlightMat.opacity = 0.52 + Math.sin(t * 6.0) * 0.25;
      }
    }
  }

  dispose() {
    this.clearSelection();
    if (this._contentsGroup.parent) this._contentsGroup.parent.remove(this._contentsGroup);
    if (this._doorExtras.parent) this._doorExtras.parent.remove(this._doorExtras);
    this._geos.forEach((g) => g?.dispose?.());
    this._mats.forEach((m) => m?.dispose?.());
    this._texs.forEach((t) => t?.dispose?.());
    this._geos.clear();
    this._mats.clear();
    this._texs = [];
    this._items = [];
    this._extraBoxes = [];
    this._pickTargets = [];
  }
}
