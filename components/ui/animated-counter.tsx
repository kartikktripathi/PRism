import { useEffect, useState } from "react";

interface AnimatedCounterProps {
  value: number;
  duration?: number;
}

export function AnimatedCounter({
  value,
  duration = 2000,
}: AnimatedCounterProps) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const start = 0;
    const end = value;
    if (start === end || duration <= 0) {
      setCount(end);
      return;
    }

    const startTime = performance.now();
    let rafId = 0;

    function updateNumber(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);

      // Easing function: easeOutExpo (starts fast, decays smoothly to final value)
      const easeProgress = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const nextValue = Math.trunc(easeProgress * end);

      setCount(nextValue === 0 ? 0 : nextValue);

      if (progress < 1) {
        rafId = requestAnimationFrame(updateNumber);
      } else {
        setCount(end);
      }
    }

    rafId = requestAnimationFrame(updateNumber);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration]);

  return <span>{count}</span>;
}
