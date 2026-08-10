import { describe, expect, test, vi } from 'vitest';

const postProcessing = vi.hoisted(() => {
  class EffectComposer {
    constructor(renderer) {
      this.renderer = renderer;
      this.passes = [];
    }

    addPass(pass) {
      this.passes.push(pass);
    }
  }

  class RenderPass {}
  class UnrealBloomPass {}
  class OutputPass {}

  return { EffectComposer, OutputPass, RenderPass, UnrealBloomPass };
});

vi.mock('three/examples/jsm/postprocessing/EffectComposer.js', () => ({
  EffectComposer: postProcessing.EffectComposer
}));
vi.mock('three/examples/jsm/postprocessing/RenderPass.js', () => ({
  RenderPass: postProcessing.RenderPass
}));
vi.mock('three/examples/jsm/postprocessing/UnrealBloomPass.js', () => ({
  UnrealBloomPass: postProcessing.UnrealBloomPass
}));
vi.mock('three/examples/jsm/postprocessing/OutputPass.js', () => ({
  OutputPass: postProcessing.OutputPass
}));

import { SceneManager } from '../SceneManager.js';

describe('SceneManager post-processing', () => {
  test('finishes the composer chain with tone mapping and output color conversion', () => {
    const sceneManager = Object.create(SceneManager.prototype);
    sceneManager.renderer = {};
    sceneManager.scene = {};
    sceneManager.camera = {};
    sceneManager.width = 1440;
    sceneManager.height = 900;

    sceneManager.setupPostProcessing();

    expect(sceneManager.composer.passes).toHaveLength(3);
    expect(sceneManager.composer.passes[0]).toBeInstanceOf(postProcessing.RenderPass);
    expect(sceneManager.composer.passes[1]).toBeInstanceOf(postProcessing.UnrealBloomPass);
    expect(sceneManager.composer.passes[2]).toBeInstanceOf(postProcessing.OutputPass);
  });
});
