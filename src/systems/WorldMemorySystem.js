import { gameState } from '../core/GameState.js';
import { eventBus } from '../core/EventBus.js';

/* ============================================================================
 * WorldMemorySystem.js
 * Episodic Memory Engine & Contextual Reputation Circles (4 Masks)
 *  - Hidden numeric scores (0–100) internally, qualitative labels externally.
 *  - Zero per-frame allocations; strictly event-driven.
 * ============================================================================ */

export const REPUTATION_CIRCLES = {
  work: {
    id: 'work',
    icon: '🏢',
    nameAr: 'دائرة الشركة والـ Ausbildung',
    nameDe: 'Ausbildung & Betrieb'
  },
  neighborhood: {
    id: 'neighborhood',
    icon: '🏠',
    nameAr: 'دائرة البناية والحي',
    nameDe: 'Haus & Nachbarschaft'
  },
  market: {
    id: 'market',
    icon: '🛵',
    nameAr: 'دائرة السوق والعمل الجانبي',
    nameDe: 'Markt & Nebenjobs'
  },
  social: {
    id: 'social',
    icon: '🤝',
    nameAr: 'الدائرة الاجتماعية والشخصية',
    nameDe: 'Freunde & Soziales'
  }
};

export const CIRCLE_IDS = Object.keys(REPUTATION_CIRCLES);
const MAX_MEMORIES = 80;

export function createDefaultWorldMemory() {
  return {
    memories: [],
    circles: {
      work: 52,
      neighborhood: 56,
      market: 46,
      social: 48
    },
    lastObservedDeliveries: 0,
    seq: 1
  };
}

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
}

function normalizeCircleId(circle) {
  return REPUTATION_CIRCLES[circle] ? circle : 'social';
}

class WorldMemorySystem {
  ensure() {
    const st = gameState.state;
    const base = createDefaultWorldMemory();
    if (!st.worldMemory || typeof st.worldMemory !== 'object') {
      st.worldMemory = base;
    }

    const wm = st.worldMemory;
    if (!Array.isArray(wm.memories)) wm.memories = [];
    if (!wm.circles || typeof wm.circles !== 'object') {
      wm.circles = { ...base.circles };
    }
    for (const id of CIRCLE_IDS) {
      const val = Number(wm.circles[id]);
      wm.circles[id] = Number.isFinite(val) ? clamp(val) : base.circles[id];
    }
    if (!Number.isFinite(Number(wm.lastObservedDeliveries))) {
      wm.lastObservedDeliveries = Math.max(0, Number(st.meta?.deliveriesCompleted) || 0);
    }
    if (!Number.isFinite(Number(wm.seq)) || wm.seq < 1) {
      wm.seq = wm.memories.length + 1;
    }

    // Seed one grounding arrival memory on fresh saves so timeline isn't completely blank
    if (wm.memories.length === 0) {
      wm.memories.push({
        id: 'mem_arrival_d1',
        actorId: 'herr_becker',
        circle: 'neighborhood',
        type: 'arrival',
        day: Number(st.time?.day) || 1,
        location: 'Lindenstraße 14',
        sentiment: 'positive',
        weight: 4,
        summaryAr: 'بداية حياتك الجديدة في البناية رقم 14 بشارع Lindenstraße واستلام رسالة الترحيب من الجيران.',
        summaryDe: 'Einzug in die Lindenstraße 14 und Willkommensgruß von Herr Becker.',
        tags: ['arrival', 'welcome', 'lindenstrasse_14'],
        recalledCount: 0,
        dedupeKey: 'arrival_d1'
      });
    }

    return wm;
  }

  recordMemory({
    actorId = 'world',
    circle = 'social',
    type = 'event',
    day = null,
    location = 'Berlin',
    sentiment = 'neutral',
    weight = 2,
    summaryAr = '',
    summaryDe = '',
    tags = [],
    dedupeKey = null
  } = {}) {
    const wm = this.ensure();
    const curDay = Number.isFinite(Number(day)) ? Number(day) : (Number(gameState.state.time?.day) || 1);
    const normCircle = normalizeCircleId(circle);
    const cleanTags = Array.isArray(tags)
      ? tags.map((t) => String(t || '').trim()).filter(Boolean)
      : [];

    if (dedupeKey) {
      const existing = wm.memories.find((m) => m.dedupeKey === dedupeKey);
      if (existing) return existing;
    }

    const card = {
      id: `mem_${wm.seq++}_${curDay}`,
      actorId: String(actorId || 'world'),
      circle: normCircle,
      type: String(type || 'event'),
      day: curDay,
      location: String(location || 'Berlin'),
      sentiment: sentiment === 'positive' || sentiment === 'negative' ? sentiment : 'neutral',
      weight: clamp(Number(weight) || 2, 1, 10),
      summaryAr: String(summaryAr || '').trim(),
      summaryDe: String(summaryDe || '').trim(),
      tags: cleanTags,
      recalledCount: 0,
      ...(dedupeKey ? { dedupeKey: String(dedupeKey) } : {})
    };

    wm.memories.unshift(card);

    if (wm.memories.length > MAX_MEMORIES) {
      // Keep the most salient & recent memories while pruning low-weight old ones
      const cur = curDay;
      wm.memories.sort((a, b) => this._salience(b, cur) - this._salience(a, cur));
      wm.memories.length = MAX_MEMORIES;
    }

    eventBus.emit('memory:recorded', card);
    return card;
  }

  _salience(mem, currentDay) {
    const age = Math.max(0, currentDay - (Number(mem.day) || 1));
    const recencyBoost = Math.max(0, 6 - age * 0.45);
    const weightScore = (Number(mem.weight) || 1) * 1.4;
    const noveltyPenalty = Math.min(3, (Number(mem.recalledCount) || 0) * 0.65);
    return weightScore + recencyBoost - noveltyPenalty;
  }

  getMemoriesForActor(actorId, limit = 8) {
    const wm = this.ensure();
    const curDay = Number(gameState.state.time?.day) || 1;
    const key = String(actorId || '');
    return wm.memories
      .filter((m) => m.actorId === key)
      .slice()
      .sort((a, b) => this._salience(b, curDay) - this._salience(a, curDay))
      .slice(0, Math.max(1, limit));
  }

  getRecentMemories(limit = 10) {
    const wm = this.ensure();
    return wm.memories
      .slice()
      .sort((a, b) => (b.day || 0) - (a.day || 0))
      .slice(0, Math.max(1, limit));
  }

  getHighlightMemories(limit = 8) {
    const wm = this.ensure();
    return wm.memories
      .filter((m) => (m.weight || 0) >= 3)
      .slice()
      .sort((a, b) => (b.day || 0) - (a.day || 0) || (b.weight || 0) - (a.weight || 0))
      .slice(0, Math.max(1, limit));
  }

  hasMemoryTag(tag, actorId = null) {
    const wm = this.ensure();
    const targetTag = String(tag || '');
    if (!targetTag) return false;
    return wm.memories.some((m) => {
      if (actorId && m.actorId !== actorId) return false;
      return Array.isArray(m.tags) && m.tags.includes(targetTag);
    });
  }

  markRecalled(id) {
    const wm = this.ensure();
    const mem = wm.memories.find((m) => m.id === id);
    if (!mem) return false;
    mem.recalledCount = (Number(mem.recalledCount) || 0) + 1;
    return true;
  }

  getCircleScore(circle) {
    const wm = this.ensure();
    const id = normalizeCircleId(circle);
    return clamp(Math.round(Number(wm.circles[id]) || 50));
  }

  shiftCircle(circle, delta, reason = '') {
    const wm = this.ensure();
    const id = normalizeCircleId(circle);
    const prev = this.getCircleScore(id);
    const next = clamp(prev + Math.round(Number(delta) || 0));
    wm.circles[id] = next;
    if (next !== prev) {
      eventBus.emit('reputation:circleChanged', {
        circle: id,
        prev,
        next,
        delta: next - prev,
        reason
      });
    }
    return next;
  }

  getCircleDescriptor(circle) {
    const id = normalizeCircleId(circle);
    const meta = REPUTATION_CIRCLES[id];
    const score = this.getCircleScore(id);

    let tier = 'newcomer';
    let labelAr = 'غريب جديد';
    let labelDe = 'Neu im Umfeld';
    let color = '#94a3b8';
    let bg = 'rgba(148, 163, 184, 0.16)';
    let dot = '⚪';

    if (score >= 85) {
      tier = 'pillar';
      labelAr = 'ركيزة أساسية';
      labelDe = 'Feste Stütze';
      color = '#fbbf24';
      bg = 'rgba(251, 191, 36, 0.18)';
      dot = '🌟';
    } else if (score >= 70) {
      tier = 'trusted';
      labelAr = 'موثوق';
      labelDe = 'Vertrauenswürdig';
      color = '#4ade80';
      bg = 'rgba(74, 222, 128, 0.16)';
      dot = '🟢';
    } else if (score >= 50) {
      tier = 'familiar';
      labelAr = 'معروف';
      labelDe = 'Bekanntes Gesicht';
      color = '#38bdf8';
      bg = 'rgba(56, 189, 248, 0.16)';
      dot = '🔵';
    } else if (score < 32) {
      tier = 'strained';
      labelAr = 'سمعة متوترة';
      labelDe = 'Angespannt';
      color = '#f87171';
      bg = 'rgba(248, 113, 113, 0.16)';
      dot = '🔴';
    }

    return {
      circle: id,
      icon: meta.icon,
      nameAr: meta.nameAr,
      nameDe: meta.nameDe,
      tier,
      dot,
      labelAr,
      labelDe,
      badge: `${dot} ${labelAr}`,
      color,
      bg
    };
  }
}

export const worldMemorySystem = new WorldMemorySystem();
