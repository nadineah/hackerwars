'use client';

import { useEffect } from 'react';

/**
 * A theme's own main colour on its page: the scroll bar and the Like heart take a muted tone of it (the owner,
 * 2026-12-29). Read from the theme's picture, made small: the hue most of its coloured pixels share, the near-white,
 * near-black and grey ones left out. Nothing is changed when the picture cannot be read or has no colour to speak of.
 */
export default function ThemeTint({ src }: { src: string }) {
  useEffect(() => {
    const root = document.documentElement;
    let live = true;
    const img = new Image();
    img.onload = () => {
      if (!live) return;
      try {
        const w = 48, h = 30;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const g = canvas.getContext('2d', { willReadFrequently: true });
        if (!g) return;
        g.drawImage(img, 0, 0, w, h);
        const px = g.getImageData(0, 0, w, h).data;
        const bins = Array.from({ length: 12 }, () => ({ weight: 0, x: 0, y: 0, s: 0 }));
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i] / 255, gr = px[i + 1] / 255, b = px[i + 2] / 255;
          const max = Math.max(r, gr, b), min = Math.min(r, gr, b), l = (max + min) / 2, d = max - min;
          if (d < 0.08 || l < 0.12 || l > 0.93) continue;
          const s = d / (1 - Math.abs(2 * l - 1));
          if (s < 0.18) continue;
          const hue = (max === r ? ((gr - b) / d + 6) % 6 : max === gr ? (b - r) / d + 2 : (r - gr) / d + 4) * 60;
          const bin = bins[Math.floor(hue / 30) % 12];
          const rad = (hue * Math.PI) / 180;
          bin.weight += s;
          bin.x += Math.cos(rad) * s;
          bin.y += Math.sin(rad) * s;
          bin.s += s * s;
        }
        const top = bins.reduce((a, b) => (b.weight > a.weight ? b : a));
        if (top.weight < 12) return; // (hardly any colour in it)
        const hue = Math.round(((Math.atan2(top.y, top.x) * 180) / Math.PI + 360) % 360);
        const sat = Math.round(Math.min(0.55, Math.max(0.3, top.s / top.weight)) * 100);
        root.style.setProperty('--theme-tint', `hsl(${hue} ${sat}% 62%)`);
        root.style.setProperty('--theme-tint-strong', `hsl(${hue} ${Math.min(70, sat + 15)}% 55%)`);
        root.style.scrollbarColor = `hsl(${hue} ${sat}% 66%) transparent`;
      } catch {
        /* (a picture that cannot be read: the page keeps its own colours) */
      }
    };
    img.src = src;
    return () => {
      live = false;
      root.style.removeProperty('--theme-tint');
      root.style.removeProperty('--theme-tint-strong');
      root.style.removeProperty('scrollbar-color');
    };
  }, [src]);
  return null;
}
