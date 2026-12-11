import { Jimp } from 'jimp';

export interface PhotoColorAnalysis {
  coat_color_hex: string;
  face_color_hex: string;
  average_brightness: number;
  palette: string[];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Analyzes an uploaded sheep photo to extract realistic coat/wool color (from the center subject region)
 * and darker face/leg accent tone so the 3D parametric model reflects the uploaded animal immediately.
 */
export async function analyzeSheepPhoto(filePath: string): Promise<PhotoColorAnalysis> {
  try {
    const img = await Jimp.read(filePath);
    img.resize({ w: 64, h: 64 });

    const lightSamples: Array<[number, number, number]> = [];
    const darkSamples: Array<[number, number, number]> = [];
    let totalLum = 0;
    let count = 0;

    // Sample center 60% of the image (likely the sheep body, avoiding sky/grass edges)
    for (let y = 12; y < 52; y++) {
      for (let x = 12; x < 52; x++) {
        const color = img.getPixelColor(x, y);
        const r = (color >>> 24) & 0xff;
        const g = (color >>> 16) & 0xff;
        const b = (color >>> 8) & 0xff;

        // Ignore obvious bright green grass or bright blue sky pixels
        const isGrass = g > r + 24 && g > b + 20;
        const isSky = b > r + 35 && b > g + 15;
        if (isGrass || isSky) continue;

        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        totalLum += lum;
        count += 1;

        if (lum >= 120) {
          lightSamples.push([r, g, b]);
        } else {
          darkSamples.push([r, g, b]);
        }
      }
    }

    const avgRgb = (arr: Array<[number, number, number]>, fallback: [number, number, number]): [number, number, number] => {
      if (arr.length === 0) return fallback;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (const [r, g, b] of arr) {
        sr += r;
        sg += g;
        sb += b;
      }
      return [sr / arr.length, sg / arr.length, sb / arr.length];
    };

    const coatRgb =
      lightSamples.length >= 20
        ? avgRgb(lightSamples, [242, 236, 224])
        : avgRgb(darkSamples, [230, 220, 205]);

    const faceRgb =
      darkSamples.length >= 12
        ? avgRgb(darkSamples, [48, 40, 35])
        : [coatRgb[0] * 0.45, coatRgb[1] * 0.42, coatRgb[2] * 0.38];

    const coatHex = rgbToHex(coatRgb[0], coatRgb[1], coatRgb[2]);
    const faceHex = rgbToHex(faceRgb[0], faceRgb[1], faceRgb[2]);
    const midHex = rgbToHex(
      (coatRgb[0] + faceRgb[0]) / 2,
      (coatRgb[1] + faceRgb[1]) / 2,
      (coatRgb[2] + faceRgb[2]) / 2
    );

    return {
      coat_color_hex: coatHex,
      face_color_hex: faceHex,
      average_brightness: count > 0 ? Math.round(totalLum / count) : 180,
      palette: [coatHex, midHex, faceHex],
    };
  } catch {
    return {
      coat_color_hex: '#f3efe6',
      face_color_hex: '#2d2926',
      average_brightness: 185,
      palette: ['#f3efe6', '#9b8f81', '#2d2926'],
    };
  }
}
