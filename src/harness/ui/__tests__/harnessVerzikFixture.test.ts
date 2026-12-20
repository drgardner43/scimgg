// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest';
import { setStorageNamespace } from '../../../util/storage';
import { HARNESS_STORAGE_NAMESPACE } from '../harnessEnvironment';
import { parseHarnessOptions } from '../harnessOptions';
import { seedHarnessVerzikStart } from '../harnessVerzikFixture';

const KEY = `${HARNESS_STORAGE_NAMESPACE}osrs-yama-settings`;

describe('?verzikStart=', () => {
  afterEach(() => {
    localStorage.removeItem(KEY);
    setStorageNamespace('');
  });

  it('reads a Start the Verzik setup offers, only for verzik', () => {
    for (const start of ['phase-two-entry', 'phase-three', 'webs', 'enrage']) {
      expect(parseHarnessOptions(`?encounter=verzik&verzikStart=${start}`).verzikStart).toBe(start);
    }
    // The test-only Phase 2 combat start is not a setup choice.
    expect(parseHarnessOptions('?encounter=verzik&verzikStart=phase-two-combat').verzikStart).toBeNull();
    expect(parseHarnessOptions('?encounter=verzik&verzikStart=phase-four').verzikStart).toBeNull();
    expect(parseHarnessOptions('?encounter=yama_p3&verzikStart=phase-three').verzikStart).toBeNull();
    expect(parseHarnessOptions('?encounter=verzik').verzikStart).toBeNull();
  });

  it('saves it in harness storage beside the saved settings, as the Start control does', () => {
    setStorageNamespace(HARNESS_STORAGE_NAMESPACE);
    localStorage.setItem(
      KEY,
      JSON.stringify({ logLevel: 'none', mechanicsConfigPerEncounter: { verzik: { infiniteHealth: true } } }),
    );
    seedHarnessVerzikStart({ verzikStart: 'phase-three' });
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}')).toEqual({
      logLevel: 'none',
      mechanicsConfigPerEncounter: { verzik: { infiniteHealth: true, verzikStart: 'phase-three' } },
    });
    // Nothing to seed leaves storage alone.
    seedHarnessVerzikStart({ verzikStart: null });
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}').mechanicsConfigPerEncounter.verzik.verzikStart).toBe(
      'phase-three',
    );
  });
});
