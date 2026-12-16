import { describe, expect, it } from 'vitest';
import {
  getGuideStepsForProfession,
  getGuideTopicsForProfession,
  INTERACTIVE_GUIDE_STEPS,
} from './userGuide';

describe('User Guide sesuai Profesi (Tahap 7)', () => {
  it('menyediakan langkah dasar dan transfer untuk Pekerja & Umum tanpa langkah khusus Supir', () => {
    for (const prof of ['pekerja', 'umum']) {
      const steps = getGuideStepsForProfession(prof);
      const ids = steps.map((s) => s.id);
      expect(ids).toContain('check-balance');
      expect(ids).toContain('add-income');
      expect(ids).toContain('add-expense');
      expect(ids).toContain('transfer-info');
      expect(ids).toContain('view-summary');
      expect(ids).toContain('create-target');
      expect(ids).not.toContain('driver-session');
      expect(ids).not.toContain('driver-cash-trip');
    }
  });

  it('menyediakan langkah dasar ditambah fitur Supir untuk profesi Supir', () => {
    const steps = getGuideStepsForProfession('supir');
    const ids = steps.map((s) => s.id);
    expect(ids).toContain('check-balance');
    expect(ids).toContain('add-income');
    expect(ids).toContain('add-expense');
    expect(ids).toContain('driver-session');
    expect(ids).toContain('driver-cash-trip');
    expect(ids).toContain('driver-income-balance');
    expect(ids).toContain('view-summary');
    expect(ids).toContain('create-target');
  });

  it('menyediakan topik panduan Setting sesuai profesi dengan relatedGuideStepId valid', () => {
    const allStepIds = new Set(INTERACTIVE_GUIDE_STEPS.map((s) => s.id));

    const supirTopics = getGuideTopicsForProfession('supir');
    const supirTopicIds = supirTopics.map((t) => t.id);
    expect(supirTopicIds).toContain('topic-balance-check');
    expect(supirTopicIds).toContain('topic-debt');
    expect(supirTopicIds).toContain('topic-templates');
    expect(supirTopicIds).toContain('topic-backup');
    expect(supirTopicIds).toContain('topic-driver-session');
    expect(supirTopicIds).toContain('topic-driver-cash-trip');

    for (const topic of supirTopics) {
      if (topic.relatedGuideStepId) {
        expect(allStepIds.has(topic.relatedGuideStepId)).toBe(true);
      }
    }

    const pekerjaTopics = getGuideTopicsForProfession('pekerja');
    const pekerjaTopicIds = pekerjaTopics.map((t) => t.id);
    expect(pekerjaTopicIds).not.toContain('topic-driver-session');
    expect(pekerjaTopicIds).not.toContain('topic-driver-cash-trip');
  });
});
