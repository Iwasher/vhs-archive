import React, { forwardRef, useMemo } from 'react';
import {
  Bloom,
  EffectComposer,
  N8AO,
  Noise,
  SMAA,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { Effect, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';

const CRT_FRAGMENT = /* glsl */ `
uniform float uEnabled;
uniform float uTime;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  if (uEnabled < 0.01) {
    outputColor = inputColor;
    return;
  }

  // Mild radial chromatic aberration increasing gently toward screen edges
  vec2 center = uv - 0.5;
  float dist = length(center);
  vec2 caOffset = center * dist * 0.0045 * uEnabled;

  float r = texture2D(inputBuffer, uv + caOffset).r;
  float g = inputColor.g;
  float b = texture2D(inputBuffer, uv - caOffset).b;
  vec3 col = vec3(r, g, b);

  // Subtle horizontal CRT scanlines
  float scan = sin(uv.y * resolution.y * 1.15) * 0.5 + 0.5;
  col *= mix(1.0, 0.88 + 0.12 * scan, 0.58 * uEnabled);

  // Soft RGB aperture grille micro-modulation
  float grille = sin(uv.x * resolution.x * 2.1) * 0.5 + 0.5;
  col *= mix(1.0, 0.96 + 0.04 * grille, 0.45 * uEnabled);

  // Whisper-subtle phosphor warmth lift & gentle scan roll
  float roll = sin(uv.y * 6.0 - uTime * 1.2) * 0.012;
  col += vec3(0.014, 0.008, 0.005) * (0.5 + 0.5 * roll) * uEnabled;

  outputColor = vec4(col, inputColor.a);
}
`;

class CrtShaderEffect extends Effect {
  constructor(enabled: boolean) {
    super('CrtShaderEffect', CRT_FRAGMENT, {
      uniforms: new Map<string, THREE.Uniform<number>>([
        ['uEnabled', new THREE.Uniform(enabled ? 1 : 0)],
        ['uTime', new THREE.Uniform(0)],
      ]),
    });
  }

  update(_renderer: THREE.WebGLRenderer, _inputBuffer: THREE.WebGLRenderTarget, deltaTime = 0.016) {
    const t = this.uniforms.get('uTime');
    if (t) t.value += deltaTime;
  }

  setEnabled(enabled: boolean) {
    const u = this.uniforms.get('uEnabled');
    if (u) u.value = enabled ? 1 : 0;
  }
}

const CrtPass = forwardRef<CrtShaderEffect, { enabled: boolean }>(({ enabled }, ref) => {
  const effect = useMemo(() => new CrtShaderEffect(enabled), []);
  effect.setEnabled(enabled);
  return <primitive ref={ref} object={effect} dispose={null} />;
});
CrtPass.displayName = 'CrtPass';

interface PostPipelineProps {
  crtEnabled: boolean;
}

/**
 * High-contrast dark-scene rendering pipeline:
 * - HalfFloatType framebuffers prevent dark shadow banding
 * - N8AO (halfRes) adds realistic crevice shadows between VHS spines & inside open clamshells
 * - Selective mipmap-blurred Bloom strictly targets high-threshold emissives (VFD & LEDs)
 * - Custom GLSL CRT Shader wired directly to the CRT ON/OFF toggle
 * - Subtle Vignette, faint film Noise, SMAA (paired with AO), and final ACES Filmic ToneMapping
 */
export const PostPipeline: React.FC<PostPipelineProps> = ({ crtEnabled }) => {
  return (
    <EffectComposer multisampling={0} frameBufferType={THREE.HalfFloatType}>
      <N8AO
        halfRes
        aoRadius={0.62}
        intensity={1.9}
        distanceFalloff={0.85}
        quality="performance"
        color="#050302"
      />
      <Bloom
        mipmapBlur
        luminanceThreshold={1.08}
        luminanceSmoothing={0.22}
        intensity={0.48}
      />
      <CrtPass enabled={crtEnabled} />
      <Vignette eskil={false} offset={0.26} darkness={0.56} />
      <Noise opacity={0.022} />
      <SMAA />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
};
