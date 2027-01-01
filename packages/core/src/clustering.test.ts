import { describe, expect, it } from 'vitest';
import { clusterVectors } from './clustering.js';

describe('clustering fallback', () => {
  it('groups close vectors and leaves noise unclustered', () => {
    const result = clusterVectors([{ id: 'a', vector: [1, 0] }, { id: 'b', vector: [0.99, 0.01] }, { id: 'c', vector: [0, 1] }], 0.9);
    expect(result.clusters[0]?.memberIds).toEqual(['a', 'b']);
    expect(result.noise).toEqual(['c']);
  });
});
