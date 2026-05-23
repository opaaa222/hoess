import { mkdir, writeFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";

const outDir = new URL("./assets/", import.meta.url);
await mkdir(outDir, { recursive: true });

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const len = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([len, name, data, crc]);
}

function png(width, height, pixel) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a] = pixel(x / (width - 1), y / (height - 1), x, y);
      const i = y * stride + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
const mix = (a, b, t) => a + (b - a) * t;
const dist = (x, y, cx, cy) => Math.hypot(x - cx, y - cy);
const glow = (x, y, cx, cy, radius) => Math.max(0, 1 - dist(x, y, cx, cy) / radius);

function cityPixel(x, y, px, py) {
  const horizon = 0.54 + Math.sin(x * 11) * 0.025;
  const grid = ((px + py * 0.55) % 64 < 2 || (px - py * 0.75 + 2000) % 96 < 2) && y > horizon;
  const tower = y > 0.3 && y < horizon && Math.floor(x * 34) % 5 === 0 && y > 0.35 + (Math.sin(Math.floor(x * 34) * 2.8) + 1) * 0.06;
  const beam = Math.abs(x - 0.68) < 0.005 || Math.abs(x - 0.8) < 0.004 || Math.abs(x - 0.47) < 0.003;
  let r = mix(5, 13, y);
  let g = mix(6, 15, y);
  let b = mix(20, 48, y);
  const cyanGlow = glow(x, y, 0.72, 0.44, 0.38);
  const purpleGlow = glow(x, y, 0.86, 0.2, 0.44);
  const greenGlow = glow(x, y, 0.4, 0.72, 0.28);
  r += purpleGlow * 104 + cyanGlow * 18 + greenGlow * 16;
  g += cyanGlow * 98 + greenGlow * 140;
  b += cyanGlow * 145 + purpleGlow * 120 + greenGlow * 42;
  if (grid) {
    r += 42;
    g += 206;
    b += 216;
  }
  if (tower) {
    r *= 0.35;
    g *= 0.35;
    b *= 0.58;
    if ((px + py) % 29 < 2) {
      r += 80;
      g += 18;
      b += 120;
    }
  }
  if (beam && y < horizon) {
    r += 55;
    g += 245;
    b += 255;
  }
  return [clamp(r), clamp(g), clamp(b), 255];
}

function thumbPixel(seed, accent) {
  return (x, y, px, py) => {
    const diagonal = ((px * (seed + 3) + py * (seed + 5)) % 86) < 3;
    const ring = Math.abs(dist(x, y, 0.56, 0.45) - 0.22) < 0.012;
    const lane = y > 0.62 && Math.abs(x - 0.5 - Math.sin((y + seed) * 8) * 0.08) < 0.07 * y;
    let r = 7 + y * 18;
    let g = 9 + y * 18;
    let b = 26 + y * 38;
    const a = glow(x, y, 0.62, 0.36, 0.48);
    r += a * accent[0];
    g += a * accent[1];
    b += a * accent[2];
    if (diagonal || ring || lane) {
      r += accent[0] * 0.9;
      g += accent[1] * 0.9;
      b += accent[2] * 0.9;
    }
    if (y > 0.72 && px % 42 < 2) {
      r += 80;
      g += 80;
      b += 120;
    }
    return [clamp(r), clamp(g), clamp(b), 255];
  };
}

await writeFile(new URL("hero-bg.png", outDir), png(1600, 900, cityPixel));
await writeFile(new URL("game-eclipse.png", outDir), png(640, 420, thumbPixel(1, [42, 244, 255])));
await writeFile(new URL("game-neon.png", outDir), png(640, 420, thumbPixel(2, [255, 55, 229])));
await writeFile(new URL("game-void.png", outDir), png(640, 420, thumbPixel(3, [112, 255, 121])));
await writeFile(new URL("game-strike.png", outDir), png(640, 420, thumbPixel(4, [168, 85, 247])));
