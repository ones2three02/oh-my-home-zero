import * as THREE from 'three';
import { describe, expect, test } from 'vitest';

import { SelectionHighlighter } from '../SelectionHighlighter.js';

describe('SelectionHighlighter', () => {
  test('restores the exact material state and reuses one clone for a shared material', () => {
    const scene = new THREE.Scene();
    const root = new THREE.Group();
    const sharedMaterial = new THREE.MeshStandardMaterial({
      color: 0x807060,
      emissive: 0x123456,
      emissiveIntensity: 0.37
    });
    const first = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedMaterial);
    const second = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), sharedMaterial);
    second.position.x = 2;
    root.add(first, second);
    scene.add(root);
    const originalEmissive = sharedMaterial.emissive.getHex();
    const originalIntensity = sharedMaterial.emissiveIntensity;
    const highlighter = new SelectionHighlighter(scene);

    highlighter.highlight(root);
    const highlightedMaterial = first.material;

    expect(highlightedMaterial).not.toBe(sharedMaterial);
    expect(second.material).toBe(highlightedMaterial);
    expect(highlightedMaterial.emissive.getHex()).not.toBe(originalEmissive);

    highlighter.highlight(root);
    expect(first.material).toBe(highlightedMaterial);
    expect(second.material).toBe(highlightedMaterial);

    highlighter.clear();
    expect(first.material).toBe(sharedMaterial);
    expect(second.material).toBe(sharedMaterial);
    expect(first.material.emissive.getHex()).toBe(originalEmissive);
    expect(first.material.emissiveIntensity).toBe(originalIntensity);
  });

  test.each([
    ['non-emissive', new THREE.MeshBasicMaterial({ color: 0xffffff })],
    ['glass', new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.35 })]
  ])('uses a removable bounds helper for %s material', (_label, material) => {
    const scene = new THREE.Scene();
    const entity = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 3), material);
    scene.add(entity);
    const highlighter = new SelectionHighlighter(scene);

    highlighter.highlight(entity);
    expect(scene.children.some(child => child instanceof THREE.Box3Helper)).toBe(true);

    highlighter.clear();
    expect(scene.children.some(child => child instanceof THREE.Box3Helper)).toBe(false);
  });
});
