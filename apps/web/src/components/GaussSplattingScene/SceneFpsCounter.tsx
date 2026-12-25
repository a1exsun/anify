import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';

/** Counts actual scene frames without adding another animation loop. */
export function SceneFpsCounter({ output }: { output: RefObject<HTMLOutputElement | null> }) {
  const sample = useRef({ frames: 0, elapsed: 0 });

  useFrame((_, delta) => {
    sample.current.frames += 1;
    sample.current.elapsed += delta;
    if (sample.current.elapsed < 0.5) return;
    if (output.current) {
      output.current.textContent = `${Math.round(sample.current.frames / sample.current.elapsed)} FPS`;
    }
    sample.current = { frames: 0, elapsed: 0 };
  });

  return null;
}
