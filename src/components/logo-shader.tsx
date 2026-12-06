import { Canvas, Fill, Shader, Skia, useClock, vec } from '@shopify/react-native-skia';
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { useMemo, useState } from 'react';
import { useReducedMotion, useDerivedValue } from 'react-native-reanimated';

/*
 * The logo drawn by a small shader: heat from the logo's own colours drifts through the tile
 * (the Heatmap Logo idea) while liquid chrome runs over the play mark (the Metallic Paint idea).
 * Both shapes are computed, not images, so it stays sharp at any size.
 */
const SOURCE = `
uniform float2 size;
uniform float t;

float sdTriangle(float2 p, float2 a, float2 b, float2 c) {
  float2 e0 = b - a; float2 e1 = c - b; float2 e2 = a - c;
  float2 v0 = p - a; float2 v1 = p - b; float2 v2 = p - c;
  float2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  float2 q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  float2 q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  float2 d = min(min(float2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)),
                     float2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))),
                     float2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}

float sdRoundBox(float2 p, float2 b, float r) {
  float2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

half3 ramp(float h) {
  half3 c0 = half3(0.545, 0.616, 0.753); // periwinkle
  half3 c1 = half3(0.737, 0.549, 0.612); // mauve
  half3 c2 = half3(0.984, 0.537, 0.482); // coral
  half3 c3 = half3(0.988, 0.506, 0.341); // orange
  half3 c4 = half3(0.996, 0.608, 0.341); // amber
  h = clamp(h, 0.0, 1.0) * 4.0;
  half3 c = mix(c0, c1, half(smoothstep(0.0, 1.0, h)));
  c = mix(c, c2, half(smoothstep(1.0, 2.0, h)));
  c = mix(c, c3, half(smoothstep(2.0, 3.0, h)));
  return mix(c, c4, half(smoothstep(3.0, 4.0, h)));
}

half4 main(float2 xy) {
  float2 uv = xy / size - 0.5;
  float px = 1.0 / min(size.x, size.y);

  // Slowly drifting heat.
  float2 q = uv * 2.4;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    q += 0.55 * float2(sin(q.y * 1.7 + t * 0.55 + k * 1.3), cos(q.x * 1.4 - t * 0.45 + k * 2.1));
  }
  float heat = 0.5 + 0.5 * sin(q.x * 1.2 + q.y * 0.9 + t * 0.3);
  heat = 0.5 + (heat - 0.5) * 1.25 + (uv.y * 0.35 - uv.x * 0.15);
  half3 color = ramp(heat);

  // Liquid chrome over the play mark.
  float tri = sdTriangle(uv, float2(-0.092, -0.186), float2(-0.092, 0.186), float2(0.219, 0.0)) - 0.041;
  float2 w = uv * 5.0;
  w += 0.45 * float2(sin(w.y * 1.8 + t * 0.9), cos(w.x * 1.6 - t * 0.7));
  float band = 0.5 + 0.5 * sin(w.x * 2.6 + w.y * 2.0 + t * 0.8);
  half3 chrome = mix(half3(0.62, 0.66, 0.74), half3(1.0), half(smoothstep(0.15, 0.85, band)));
  chrome = mix(chrome, half3(0.96, 0.97, 1.0), half(smoothstep(0.7, 1.0, band) * 0.6));
  // A bright streak that sweeps across now and then.
  float sweep = fract(t * 0.22) * 2.4 - 1.2;
  float streak = smoothstep(0.09, 0.0, abs(uv.x * 0.8 + uv.y * 0.6 - sweep));
  chrome = mix(chrome, half3(1.0), half(streak * 0.85));
  color = mix(color, chrome, half(smoothstep(px * 1.5, -px * 1.5, tri)));

  // The tile itself, with soft edges.
  float tile = sdRoundBox(uv, float2(0.5), 0.225);
  float alpha = smoothstep(px * 1.5, -px * 1.5, tile);
  return half4(color * half(alpha), half(alpha));
}
`;

const effect = Skia.RuntimeEffect.Make(SOURCE);

/** The animated logo. Falls back to the plain picture if the shader cannot run. */
export function LogoShader({ size = 34 }: { size?: number }) {
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const [failed] = useState(!effect);
  const still = reduced || !focused;
  const clock = useClock();
  const uniforms = useDerivedValue(() => ({ size: vec(size, size), t: still ? 3 : clock.value / 1000 }));
  const fallback = useMemo(() => require('../../assets/images/logo.png'), []);

  if (failed || !effect) {
    return <Image source={fallback} style={{ width: size, height: size, borderRadius: size * 0.22 }} />;
  }
  return (
    <Canvas style={{ width: size, height: size }} accessibilityLabel="Yomi">
      <Fill>
        <Shader source={effect} uniforms={uniforms} />
      </Fill>
    </Canvas>
  );
}
