export const TWO_PI = Math.PI * 2;

export function bandNoise(seed, sampleRate, lowHz, highHz) {
  const lowWeight = 1 - Math.exp(-TWO_PI * lowHz / sampleRate);
  const highWeight = 1 - Math.exp(-TWO_PI * highHz / sampleRate);
  let low = 0, high = 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = seed / 2147483648 - 1;
    low += lowWeight * (white - low);
    high += highWeight * (white - high);
    return high - low;
  };
}

export function dampedModes(modes, time) {
  let value = 0;
  for (const [frequency, gain, decay] of modes) {
    value += gain * Math.sin(TWO_PI * frequency * time) * Math.exp(-time / decay);
  }
  return value;
}
