import type { CSSProperties } from 'react';

type Particle = {
  left: number;
  top: number;
  size: number;
  duration: number;
  delay: number;
};

const PARTICLES: Particle[] = [
  { left: 6, top: 70, size: 7, duration: 19, delay: -3 },
  { left: 14, top: 38, size: 5, duration: 23, delay: -11 },
  { left: 22, top: 82, size: 6, duration: 17, delay: -7 },
  { left: 31, top: 55, size: 4, duration: 25, delay: -15 },
  { left: 39, top: 28, size: 6, duration: 21, delay: -2 },
  { left: 47, top: 74, size: 5, duration: 18, delay: -9 },
  { left: 56, top: 44, size: 7, duration: 24, delay: -18 },
  { left: 63, top: 86, size: 4, duration: 20, delay: -5 },
  { left: 71, top: 33, size: 6, duration: 22, delay: -13 },
  { left: 79, top: 63, size: 5, duration: 19, delay: -1 },
  { left: 87, top: 41, size: 7, duration: 26, delay: -20 },
  { left: 94, top: 78, size: 5, duration: 18, delay: -8 },
];

export function SkyParticles() {
  return (
    <div className="absolute inset-0 motion-reduce:hidden">
      {PARTICLES.map((particle, index) => {
        const style: CSSProperties = {
          left: `${particle.left}%`,
          top: `${particle.top}%`,
          width: particle.size,
          height: particle.size,
          animationDuration: `${particle.duration}s`,
          animationDelay: `${particle.delay}s`,
        };
        return (
          <span
            key={index}
            className={
              index % 3 === 2
                ? 'hero-anim sky-particle absolute hidden md:block'
                : 'hero-anim sky-particle absolute'
            }
            style={style}
          />
        );
      })}
    </div>
  );
}
