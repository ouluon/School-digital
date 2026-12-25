import React from 'react';

export type HonorTemplateStyle =
  | 'classic_photo'
  | 'laurel_gold_blue'
  | 'golden_frame_top'
  | 'kbach_purple_rank';

export interface HonorTemplateOption {
  value: HonorTemplateStyle;
  label: string;
  shortLabel: string;
}

export const HONOR_TEMPLATE_OPTIONS: HonorTemplateOption[] = [
  {
    value: 'classic_photo',
    label: 'គំរូទី ១ · ស៊ុមខៀវ-ក្រហម',
    shortLabel: 'គំរូទី ១ (ស៊ុមខៀវ)',
  },
  {
    value: 'laurel_gold_blue',
    label: 'គំរូទី ២ · មេដាយខ្សែខៀវ (គ្មានរូប)',
    shortLabel: 'គំរូទី ២ (ខ្សែខៀវ)',
  },
  {
    value: 'golden_frame_top',
    label: 'គំរូទី ៣ · ស៊ុមមាស (ល្អ ១-៥)',
    shortLabel: 'គំរូទី ៣ (ស៊ុមមាស)',
  },
  {
    value: 'kbach_purple_rank',
    label: 'គំរូទី ៤ · ស៊ុមក្បាច់ខ្មែរ (គ្មានរូប)',
    shortLabel: 'គំរូទី ៤ (ក្បាច់ខ្មែរ)',
  },
];

export function isHonorTemplateStyle(val: unknown): val is HonorTemplateStyle {
  return (
    val === 'classic_photo' ||
    val === 'laurel_gold_blue' ||
    val === 'golden_frame_top' ||
    val === 'kbach_purple_rank'
  );
}

function escapeAttr(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildSerratedSealPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  teeth: number
): string {
  const coords: string[] = [];
  const total = teeth * 2;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI * 2 * i) / total - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    coords.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return `${coords.join(' ')} Z`;
}

const MEDAL_SEAL_OUTER_PATH = buildSerratedSealPath(36, 34, 30.5, 25.8, 22);

/**
 * Pure SVG gold scalloped medallion with royal blue or crimson red split ribbons
 * displaying the student's letter grade (A, B, C, ...). Zero <defs>/IDs so it
 * renders identically in browsers, print, and html2canvas exports.
 */
export function buildHonorGradeMedalSvgString(
  gradeText: string,
  ribbonVariant: 'blue' | 'red'
): string {
  const leftRibbon = ribbonVariant === 'blue' ? '#3b82f6' : '#dc2626';
  const rightRibbon = ribbonVariant === 'blue' ? '#1d4ed8' : '#b91c1c';
  const ribbonAccent = ribbonVariant === 'blue' ? '#1e40af' : '#991b1b';
  const gradeColor = ribbonVariant === 'blue' ? '#a14c08' : '#8f1f0e';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 92" width="72" height="92" style="display:block;overflow:visible;">
    <path d="M22 50 L11 88 L22.5 81 L29.5 90 L36 56 Z" fill="${leftRibbon}" />
    <path d="M50 50 L61 88 L49.5 81 L42.5 90 L36 56 Z" fill="${rightRibbon}" />
    <path d="M36 56 L29.5 90 L36 74 L42.5 90 Z" fill="${ribbonAccent}" opacity="0.22" />
    <path d="${MEDAL_SEAL_OUTER_PATH}" fill="#f59e0b" stroke="#b45309" stroke-width="1.2" />
    <circle cx="36" cy="34" r="24.2" fill="#facc15" stroke="#d97706" stroke-width="1.1" />
    <circle cx="36" cy="34" r="20.8" fill="#fde047" stroke="#ca8a04" stroke-width="1.3" />
    <circle cx="36" cy="34" r="18.2" fill="none" stroke="#92400e" stroke-width="0.95" opacity="0.6" />
    <text x="36" y="43.5" text-anchor="middle" fill="${gradeColor}" font-family="Arial,Helvetica,sans-serif" font-size="27" font-weight="800">${escapeAttr(
      gradeText
    )}</text>
  </svg>`;
}

export const HonorGradeMedalSvg: React.FC<{
  gradeText: string;
  ribbonVariant: 'blue' | 'red';
  className?: string;
}> = ({ gradeText, ribbonVariant, className = 'w-[68px] h-[86px]' }) => {
  const leftRibbon = ribbonVariant === 'blue' ? '#3b82f6' : '#dc2626';
  const rightRibbon = ribbonVariant === 'blue' ? '#1d4ed8' : '#b91c1c';
  const ribbonAccent = ribbonVariant === 'blue' ? '#1e40af' : '#991b1b';
  const gradeColor = ribbonVariant === 'blue' ? '#a14c08' : '#8f1f0e';

  return (
    <svg viewBox="0 0 72 92" className={className} aria-hidden="true">
      <path d="M22 50 L11 88 L22.5 81 L29.5 90 L36 56 Z" fill={leftRibbon} />
      <path d="M50 50 L61 88 L49.5 81 L42.5 90 L36 56 Z" fill={rightRibbon} />
      <path d="M36 56 L29.5 90 L36 74 L42.5 90 Z" fill={ribbonAccent} opacity="0.22" />
      <path d={MEDAL_SEAL_OUTER_PATH} fill="#f59e0b" stroke="#b45309" strokeWidth="1.2" />
      <circle cx="36" cy="34" r="24.2" fill="#facc15" stroke="#d97706" strokeWidth="1.1" />
      <circle cx="36" cy="34" r="20.8" fill="#fde047" stroke="#ca8a04" strokeWidth="1.3" />
      <circle cx="36" cy="34" r="18.2" fill="none" stroke="#92400e" strokeWidth="0.95" opacity="0.6" />
      <text
        x="36"
        y="43.5"
        textAnchor="middle"
        fill={gradeColor}
        fontFamily="Arial,Helvetica,sans-serif"
        fontSize="27"
        fontWeight="800"
      >
        {gradeText}
      </text>
    </svg>
  );
};

interface LaurelPalette {
  leafMain: string;
  leafLight: string;
  stem: string;
  digit: string;
}

export function getLaurelPaletteForRank(rank: number): LaurelPalette {
  if (rank === 1) {
    return {
      leafMain: '#eab308',
      leafLight: '#facc15',
      stem: '#ca8a04',
      digit: '#b47b04',
    };
  }
  if (rank === 2) {
    return {
      leafMain: '#9a9394',
      leafLight: '#b5aeaf',
      stem: '#787172',
      digit: '#635c5d',
    };
  }
  if (rank === 3) {
    return {
      leafMain: '#a64c0d',
      leafLight: '#c4631e',
      stem: '#7c3406',
      digit: '#8a3706',
    };
  }
  return {
    leafMain: '#b3c2d4',
    leafLight: '#ccd7e4',
    stem: '#8ca0b8',
    digit: '#1f4469',
  };
}

interface LaurelLeafSpec {
  x: number;
  y: number;
  ang: number;
  scale: number;
}

const LAUREL_LEAF_PATH = 'M0 0 C-3.3 -4.2 -3.1 -10.2 0 -15.2 C3.1 -10.2 3.3 -4.2 0 0 Z';

function computeLaurelLeftBranchLeaves(): LaurelLeafSpec[] {
  // Smooth symmetric U-cup cubic Bezier from bottom-center outward and upward
  const p0 = { x: 55.5, y: 76 };
  const p1 = { x: 23, y: 72 };
  const p2 = { x: 18, y: 42 };
  const p3 = { x: 24, y: 18 };

  const evalPt = (t: number) => {
    const mt = 1 - t;
    return {
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y,
    };
  };
  const evalTan = (t: number) => {
    const mt = 1 - t;
    return {
      dx:
        3 * mt * mt * (p1.x - p0.x) +
        6 * mt * t * (p2.x - p1.x) +
        3 * t * t * (p3.x - p2.x),
      dy:
        3 * mt * mt * (p1.y - p0.y) +
        6 * mt * t * (p2.y - p1.y) +
        3 * t * t * (p3.y - p2.y),
    };
  };

  const out: LaurelLeafSpec[] = [];
  const sampleTs = [0.06, 0.19, 0.32, 0.45, 0.58, 0.71, 0.84, 0.96];

  sampleTs.forEach((t, idx) => {
    const pt = evalPt(t);
    const tan = evalTan(t);
    const baseDeg = (Math.atan2(tan.dx, -tan.dy) * 180) / Math.PI;
    const outerSpread = idx === 0 ? -24 : -31;
    const innerSpread = idx === 0 ? 32 : 27;
    const baseScale = idx === 0 ? 0.88 : idx === sampleTs.length - 1 ? 0.86 : 0.96;

    out.push(
      {
        x: Number(pt.x.toFixed(1)),
        y: Number(pt.y.toFixed(1)),
        ang: Number((baseDeg + outerSpread).toFixed(1)),
        scale: Number(baseScale.toFixed(2)),
      },
      {
        x: Number(pt.x.toFixed(1)),
        y: Number(pt.y.toFixed(1)),
        ang: Number((baseDeg + innerSpread).toFixed(1)),
        scale: Number((baseScale * 0.92).toFixed(2)),
      }
    );
  });

  // Single sharp top tip leaf flaring gently outward-up-left
  out.push({ x: 24.5, y: 17.5, ang: -24, scale: 0.9 });
  return out;
}

const LAUREL_LEFT_BRANCH_LEAVES = computeLaurelLeftBranchLeaves();

function buildLaurelLeafPaths(palette: LaurelPalette): string {
  const fill = palette.leafMain;
  const branchMarkup = LAUREL_LEFT_BRANCH_LEAVES.map(
    (l) =>
      `<g transform="translate(${l.x},${l.y}) rotate(${l.ang}) scale(${l.scale})"><path d="${LAUREL_LEAF_PATH}" fill="${fill}"/></g>`
  ).join('');

  return `
    <g transform="translate(60,79) scale(0.95,1.04)"><path d="${LAUREL_LEAF_PATH}" fill="${fill}"/></g>
    <g>${branchMarkup}</g>
    <g transform="translate(120,0) scale(-1,1)">${branchMarkup}</g>
  `;
}

export function buildLaurelWreathHtml(rank: number, rankKh: string, pdfOffsetPx = 0): string {
  const palette = getLaurelPaletteForRank(rank);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 88" width="116" height="84" style="display:block;">${buildLaurelLeafPaths(
    palette
  )}</svg>`;
  return `<div style="position:relative;width:116px;height:84px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
    ${svg}
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding-bottom:12px;pointer-events:none;">
      <span style="position:relative;top:${pdfOffsetPx.toFixed(
        1
      )}px;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:38px;line-height:1;color:${palette.digit};display:inline-block;">${escapeAttr(
        rankKh
      )}</span>
    </div>
  </div>`;
}

export const HonorLaurelRankBadge: React.FC<{ rank: number; rankKh: string }> = ({
  rank,
  rankKh,
}) => {
  const palette = getLaurelPaletteForRank(rank);
  const fill = palette.leafMain;

  return (
    <div className="relative w-[116px] h-[84px] flex items-center justify-center shrink-0">
      <svg viewBox="0 0 120 88" className="w-[116px] h-[84px] block" aria-hidden="true">
        <g transform="translate(60,79) scale(0.95,1.04)">
          <path d={LAUREL_LEAF_PATH} fill={fill} />
        </g>
        <g>
          {LAUREL_LEFT_BRANCH_LEAVES.map((l, idx) => (
            <g
              key={`l-${idx}`}
              transform={`translate(${l.x},${l.y}) rotate(${l.ang}) scale(${l.scale})`}
            >
              <path d={LAUREL_LEAF_PATH} fill={fill} />
            </g>
          ))}
        </g>
        <g transform="translate(120,0) scale(-1,1)">
          {LAUREL_LEFT_BRANCH_LEAVES.map((l, idx) => (
            <g
              key={`r-${idx}`}
              transform={`translate(${l.x},${l.y}) rotate(${l.ang}) scale(${l.scale})`}
            >
              <path d={LAUREL_LEAF_PATH} fill={fill} />
            </g>
          ))}
        </g>
      </svg>
      <span
        style={{ color: palette.digit }}
        className="absolute inset-0 flex items-center justify-center pb-3 font-['Moul','Hanuman',serif] font-normal text-[38px] leading-none"
      >
        {rankKh}
      </span>
    </div>
  );
};

export const GOLDEN_FRAME_SIDE_PAD = 38;
export const GOLDEN_FRAME_BOTTOM_PAD = 14;

type GoldenSvgPrimitive =
  | {
      kind: 'path';
      d: string;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
      strokeLinecap?: 'round' | 'butt' | 'square';
      opacity?: number;
    }
  | {
      kind: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      fill: string;
      opacity?: number;
    };

function goldenCubicPt(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number
): [number, number] {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}

function goldenCubicTan(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number
): [number, number] {
  const u = 1 - t;
  return [
    3 * u * u * (p1[0] - p0[0]) +
      6 * u * t * (p2[0] - p1[0]) +
      3 * t * t * (p3[0] - p2[0]),
    3 * u * u * (p1[1] - p0[1]) +
      6 * u * t * (p2[1] - p1[1]) +
      3 * t * t * (p3[1] - p2[1]),
  ];
}

function buildRotatedLeafPaths(
  ox: number,
  oy: number,
  deg: number,
  len: number,
  halfW: number
): { full: string; leftHalf: string; rightHalf: string } {
  const rad = (deg * Math.PI) / 180;
  const sin = Math.sin(rad);
  const cos = Math.cos(rad);
  const tx = (lx: number, ly: number) => (ox + lx * cos - ly * sin).toFixed(2);
  const ty = (lx: number, ly: number) => (oy + lx * sin + ly * cos).toFixed(2);

  const x0 = tx(0, 0);
  const y0 = ty(0, 0);
  const lc1x = tx(-halfW, -len * 0.28);
  const lc1y = ty(-halfW, -len * 0.28);
  const lc2x = tx(-halfW * 0.9, -len * 0.72);
  const lc2y = ty(-halfW * 0.9, -len * 0.72);
  const tipX = tx(0, -len);
  const tipY = ty(0, -len);
  const rc2x = tx(halfW * 0.9, -len * 0.72);
  const rc2y = ty(halfW * 0.9, -len * 0.72);
  const rc1x = tx(halfW, -len * 0.28);
  const rc1y = ty(halfW, -len * 0.28);

  return {
    full: `M${x0} ${y0} C${lc1x} ${lc1y} ${lc2x} ${lc2y} ${tipX} ${tipY} C${rc2x} ${rc2y} ${rc1x} ${rc1y} ${x0} ${y0} Z`,
    leftHalf: `M${x0} ${y0} C${lc1x} ${lc1y} ${lc2x} ${lc2y} ${tipX} ${tipY} L${x0} ${y0} Z`,
    rightHalf: `M${x0} ${y0} C${rc1x} ${rc1y} ${rc2x} ${rc2y} ${tipX} ${tipY} L${x0} ${y0} Z`,
  };
}

/**
 * Generates exact pixel-space primitives for Template 3's golden frame ornament:
 * flared swallowtail wings, lush double-row metallic laurel wreaths, sculpted
 * copper-to-gold satin ribbon pedestal, and embossed diagonal olive sprigs.
 * Uses zero <defs>/gradients and zero CSS transforms for pixel-exact html2canvas export.
 */
function buildGoldenFramePrimitives(
  frameW: number,
  frameH: number
): { totalW: number; totalH: number; shapes: GoldenSvgPrimitive[] } {
  const w = Math.max(48, Math.round(frameW));
  const h = Math.max(60, Math.round(frameH));
  const sidePad = GOLDEN_FRAME_SIDE_PAD;
  const bottomPad = GOLDEN_FRAME_BOTTOM_PAD;
  const totalW = w + sidePad * 2;
  const totalH = h + bottomPad;

  const leftX = sidePad;
  const rightX = sidePad + w;
  const cx = sidePad + w / 2;
  const baseY = totalH;
  const scaleH = Math.max(0.76, Math.min(1.24, h / 120));
  const f = (n: number) => n.toFixed(2);
  const mx = (x: number) => 2 * cx - x;

  const shapes: GoldenSvgPrimitive[] = [];

  // 1) Back flared swallowtail ribbon wings (left & right mirrors)
  const addWing = (side: -1 | 1) => {
    const px = (dx: number) => (side === -1 ? leftX - dx : rightX + dx);
    // Deep amber base wing silhouette
    shapes.push({
      kind: 'path',
      d: `M${f(px(3))} ${f(baseY - 26 * scaleH)} L${f(px(23))} ${f(
        baseY - 37 * scaleH
      )} L${f(px(18.5))} ${f(baseY - 19 * scaleH)} L${f(px(36.5))} ${f(
        baseY - 8 * scaleH
      )} L${f(px(21))} ${f(baseY)} L${f(px(2))} ${f(baseY)} Z`,
      fill: '#e3801c',
    });
    // Upper sunlit satin wing plane
    shapes.push({
      kind: 'path',
      d: `M${f(px(4))} ${f(baseY - 25 * scaleH)} L${f(px(22.2))} ${f(
        baseY - 35.8 * scaleH
      )} L${f(px(17.8))} ${f(baseY - 19.5 * scaleH)} L${f(px(4))} ${f(
        baseY - 16 * scaleH
      )} Z`,
      fill: '#f5af3b',
    });
    // Crisp top-edge gold glint along upper tail
    shapes.push({
      kind: 'path',
      d: `M${f(px(10))} ${f(baseY - 29 * scaleH)} L${f(px(22.2))} ${f(
        baseY - 35.8 * scaleH
      )} L${f(px(19.5))} ${f(baseY - 25.5 * scaleH)} L${f(px(9))} ${f(
        baseY - 24 * scaleH
      )} Z`,
      fill: '#fbd778',
      opacity: 0.72,
    });
    // Lower tail sunlit facet
    shapes.push({
      kind: 'path',
      d: `M${f(px(18.5))} ${f(baseY - 19 * scaleH)} L${f(px(35.2))} ${f(
        baseY - 8.2 * scaleH
      )} L${f(px(19.5))} ${f(baseY - 7 * scaleH)} Z`,
      fill: '#f4a938',
      opacity: 0.85,
    });
    // Shaded fold behind the sculpted shoulder
    shapes.push({
      kind: 'path',
      d: `M${f(px(15))} ${f(baseY - 18 * scaleH)} L${f(px(21))} ${f(
        baseY
      )} L${f(px(4))} ${f(baseY)} Z`,
      fill: '#b8540f',
      opacity: 0.65,
    });
  };
  addWing(-1);
  addWing(1);

  // 2) Lush double-row golden laurel wreaths hugging lower ~62% of both frame edges
  const lp0: [number, number] = [leftX - 3.5, baseY - 28 * scaleH];
  const lp1: [number, number] = [leftX - 15.5, h * 0.7];
  const lp2: [number, number] = [leftX - 11.5, h * 0.46];
  const lp3: [number, number] = [leftX - 1.2, h * 0.34];

  // Subtle curved golden stems
  shapes.push({
    kind: 'path',
    d: `M${f(lp0[0])} ${f(lp0[1])} C${f(lp1[0])} ${f(lp1[1])} ${f(lp2[0])} ${f(
      lp2[1]
    )} ${f(lp3[0])} ${f(lp3[1])}`,
    fill: 'none',
    stroke: '#a9670f',
    strokeWidth: 1.35,
    strokeLinecap: 'round',
  });
  shapes.push({
    kind: 'path',
    d: `M${f(mx(lp0[0]))} ${f(lp0[1])} C${f(mx(lp1[0]))} ${f(lp1[1])} ${f(
      mx(lp2[0])
    )} ${f(lp2[1])} ${f(mx(lp3[0]))} ${f(lp3[1])}`,
    fill: 'none',
    stroke: '#a9670f',
    strokeWidth: 1.35,
    strokeLinecap: 'round',
  });

  const pairCount = 9;
  for (let i = 0; i < pairCount; i++) {
    const t = 0.08 + (i / (pairCount - 1)) * 0.82;
    const [sx, sy] = goldenCubicPt(lp0, lp1, lp2, lp3, t);
    const [dx, dy] = goldenCubicTan(lp0, lp1, lp2, lp3, t);
    const tanDeg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const envelope = Math.sin(t * Math.PI * 0.82 + 0.35);
    const leafLen = (8.8 + envelope * 4.2) * scaleH;
    const leafHalfW = (2.15 + envelope * 0.85) * scaleH;

    // Left outer leaf (angled outward-upward)
    const lOut = buildRotatedLeafPaths(sx, sy, tanDeg - 29, leafLen, leafHalfW);
    shapes.push({ kind: 'path', d: lOut.leftHalf, fill: '#9f5e0a' });
    shapes.push({ kind: 'path', d: lOut.rightHalf, fill: '#e8b336' });

    // Left inner leaf (angled inward-upward kissing the photo frame edge)
    const lIn = buildRotatedLeafPaths(
      sx + 0.6,
      sy - 0.5,
      tanDeg + 23,
      leafLen * 0.94,
      leafHalfW * 0.92
    );
    shapes.push({ kind: 'path', d: lIn.leftHalf, fill: '#c68218' });
    shapes.push({ kind: 'path', d: lIn.rightHalf, fill: '#f8d86b' });

    // Right mirrored outer leaf
    const rsx = mx(sx);
    const rOut = buildRotatedLeafPaths(rsx, sy, -tanDeg + 29, leafLen, leafHalfW);
    shapes.push({ kind: 'path', d: rOut.rightHalf, fill: '#9f5e0a' });
    shapes.push({ kind: 'path', d: rOut.leftHalf, fill: '#e8b336' });

    // Right mirrored inner leaf
    const rIn = buildRotatedLeafPaths(
      rsx - 0.6,
      sy - 0.5,
      -tanDeg - 23,
      leafLen * 0.94,
      leafHalfW * 0.92
    );
    shapes.push({ kind: 'path', d: rIn.rightHalf, fill: '#c68218' });
    shapes.push({ kind: 'path', d: rIn.leftHalf, fill: '#f8d86b' });
  }

  // Terminal slender top leaves on both laurel tips
  const [txL, tyL] = goldenCubicPt(lp0, lp1, lp2, lp3, 0.96);
  const [tdx, tdy] = goldenCubicTan(lp0, lp1, lp2, lp3, 0.96);
  const tipDeg = (Math.atan2(tdx, -tdy) * 180) / Math.PI;
  const tipLen = 9.2 * scaleH;
  const tipHalfW = 2.0 * scaleH;
  const lt = buildRotatedLeafPaths(txL, tyL, tipDeg - 4, tipLen, tipHalfW);
  shapes.push({ kind: 'path', d: lt.leftHalf, fill: '#b36f12' });
  shapes.push({ kind: 'path', d: lt.rightHalf, fill: '#f8d668' });
  const rt = buildRotatedLeafPaths(mx(txL), tyL, -tipDeg + 4, tipLen, tipHalfW);
  shapes.push({ kind: 'path', d: rt.rightHalf, fill: '#b36f12' });
  shapes.push({ kind: 'path', d: rt.leftHalf, fill: '#f8d668' });

  // 3) Sculpted copper-to-gold satin ribbon pedestal resting flush on baseY
  const shoulderTopY = baseY - 31 * scaleH;
  const ribbonBridgeY = baseY - 19 * scaleH;

  // Full pedestal outer copper silhouette
  shapes.push({
    kind: 'path',
    d: `M${f(leftX - 23)} ${f(baseY)} C${f(leftX - 18)} ${f(
      baseY - 7 * scaleH
    )} ${f(leftX - 14.5)} ${f(baseY - 28.5 * scaleH)} ${f(leftX - 5)} ${f(
      shoulderTopY
    )} C${f(leftX - 0.5)} ${f(shoulderTopY - 1.5 * scaleH)} ${f(
      leftX + 1.5
    )} ${f(shoulderTopY + 3 * scaleH)} ${f(leftX + 2)} ${f(ribbonBridgeY)} L${f(
      rightX - 2
    )} ${f(ribbonBridgeY)} C${f(rightX - 1.5)} ${f(
      shoulderTopY + 3 * scaleH
    )} ${f(rightX + 0.5)} ${f(shoulderTopY - 1.5 * scaleH)} ${f(rightX + 5)} ${f(
      shoulderTopY
    )} C${f(rightX + 14.5)} ${f(baseY - 28.5 * scaleH)} ${f(rightX + 18)} ${f(
      baseY - 7 * scaleH
    )} ${f(rightX + 23)} ${f(baseY)} Z`,
    fill: '#b5500e',
  });

  // Layered shoulder satin highlights (left & right mirrors)
  const addShoulderSheen = (side: -1 | 1) => {
    const px = (dx: number) => (side === -1 ? leftX - dx : rightX + dx);
    // Warm mid-copper inner fold
    shapes.push({
      kind: 'path',
      d: `M${f(px(19.5))} ${f(baseY)} C${f(px(15.2))} ${f(
        baseY - 8 * scaleH
      )} ${f(px(12.2))} ${f(baseY - 26.8 * scaleH)} ${f(px(4.2))} ${f(
        shoulderTopY + 1.4 * scaleH
      )} C${f(px(0.8))} ${f(shoulderTopY + 0.2 * scaleH)} ${f(px(-1))} ${f(
        shoulderTopY + 4.5 * scaleH
      )} ${f(px(-2))} ${f(baseY)} Z`,
      fill: '#cc6816',
    });
    // Softer amber ridge beside the photo corner
    shapes.push({
      kind: 'path',
      d: `M${f(px(14))} ${f(baseY)} C${f(px(10.8))} ${f(
        baseY - 10 * scaleH
      )} ${f(px(8.5))} ${f(baseY - 25 * scaleH)} ${f(px(3.2))} ${f(
        shoulderTopY + 3.2 * scaleH
      )} C${f(px(0.6))} ${f(shoulderTopY + 2 * scaleH)} ${f(px(-2))} ${f(
        shoulderTopY + 6 * scaleH
      )} ${f(px(-3))} ${f(baseY)} Z`,
      fill: '#df801f',
    });
    // Crisp sunlit gold bevel rim along upper shoulder curve
    shapes.push({
      kind: 'path',
      d: `M${f(px(18.5))} ${f(baseY - 4 * scaleH)} C${f(px(14.5))} ${f(
        baseY - 12 * scaleH
      )} ${f(px(12.2))} ${f(baseY - 27.6 * scaleH)} ${f(px(4.8))} ${f(
        shoulderTopY + 0.8 * scaleH
      )} C${f(px(1.5))} ${f(shoulderTopY - 0.5 * scaleH)} ${f(px(0))} ${f(
        shoulderTopY + 1.8 * scaleH
      )} ${f(px(-0.8))} ${f(shoulderTopY + 5 * scaleH)}`,
      fill: 'none',
      stroke: '#f8cd62',
      strokeWidth: 1.25,
      strokeLinecap: 'round',
      opacity: 0.72,
    });
  };
  addShoulderSheen(-1);
  addShoulderSheen(1);

  // Seamless satin horizontal gradient under the photo frame (flat overlapping strips, zero <defs>)
  const bandColors = [
    '#bc5711',
    '#c96516',
    '#d6751b',
    '#e38823',
    '#ee9c2e',
    '#f4ad3b',
    '#f8c14d',
    '#fbe07d',
    '#f8c14d',
    '#f4ad3b',
    '#ee9c2e',
    '#e38823',
    '#d6751b',
    '#c96516',
    '#bc5711',
  ];
  const bandLeft = leftX - 2;
  const bandTotalW = w + 4;
  const stripW = bandTotalW / bandColors.length;
  const bandTop = Math.max(0, h - 4);
  const bandH = baseY - bandTop;
  bandColors.forEach((color, i) => {
    shapes.push({
      kind: 'rect',
      x: Number((bandLeft + i * stripW - 0.4).toFixed(2)),
      y: bandTop,
      width: Number((stripW + 0.8).toFixed(2)),
      height: bandH,
      fill: color,
    });
  });

  // Soft contact shadow directly under the photo frame's bottom edge
  shapes.push({
    kind: 'rect',
    x: leftX + 6,
    y: h - 0.5,
    width: Math.max(10, w - 12),
    height: 3.2,
    fill: '#8c3c09',
    opacity: 0.24,
  });

  // 4) Embossed tiny golden olive sprigs stamped on left & right sloped ribbon shoulders
  const addShoulderSprig = (side: -1 | 1) => {
    const px = (dx: number) => (side === -1 ? leftX - dx : rightX + dx);
    const sp0: [number, number] = [px(1.5), baseY - 2.2];
    const sp1: [number, number] = [px(6.5), baseY - 7.5 * scaleH];
    const sp2: [number, number] = [px(11.5), baseY - 13.5 * scaleH];
    const sp3: [number, number] = [px(15.2), baseY - 20.5 * scaleH];

    shapes.push({
      kind: 'path',
      d: `M${f(sp0[0])} ${f(sp0[1])} C${f(sp1[0])} ${f(sp1[1])} ${f(sp2[0])} ${f(
        sp2[1]
      )} ${f(sp3[0])} ${f(sp3[1])}`,
      fill: 'none',
      stroke: '#f7cf62',
      strokeWidth: 0.85,
      strokeLinecap: 'round',
      opacity: 0.9,
    });

    const sprigCount = 4;
    for (let i = 0; i < sprigCount; i++) {
      const t = 0.14 + (i / (sprigCount - 1)) * 0.68;
      const [sx, sy] = goldenCubicPt(sp0, sp1, sp2, sp3, t);
      const [dx, dy] = goldenCubicTan(sp0, sp1, sp2, sp3, t);
      const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
      const len = (4.6 - i * 0.38) * scaleH;
      const hw = (1.28 - i * 0.08) * scaleH;
      const l1 = buildRotatedLeafPaths(sx, sy, deg - 36, len, hw);
      const l2 = buildRotatedLeafPaths(sx, sy, deg + 36, len * 0.92, hw * 0.92);
      shapes.push({ kind: 'path', d: l1.full, fill: '#f9d872', opacity: 0.95 });
      shapes.push({ kind: 'path', d: l2.full, fill: '#eeb538', opacity: 0.95 });
    }
    const [tipX, tipY] = goldenCubicPt(sp0, sp1, sp2, sp3, 0.94);
    const [tdx, tdy] = goldenCubicTan(sp0, sp1, sp2, sp3, 0.94);
    const tDeg = (Math.atan2(tdx, -tdy) * 180) / Math.PI;
    const tipLeaf = buildRotatedLeafPaths(tipX, tipY, tDeg, 4.0 * scaleH, 1.08 * scaleH);
    shapes.push({ kind: 'path', d: tipLeaf.full, fill: '#fbe084', opacity: 0.95 });
  };
  addShoulderSprig(-1);
  addShoulderSprig(1);

  return { totalW, totalH, shapes };
}

function serializeGoldenPrimitive(shape: GoldenSvgPrimitive): string {
  if (shape.kind === 'rect') {
    const op = shape.opacity !== undefined ? ` opacity="${shape.opacity}"` : '';
    return `<rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" fill="${shape.fill}"${op}/>`;
  }
  const attrs: string[] = [`d="${shape.d}"`];
  attrs.push(`fill="${shape.fill ?? 'none'}"`);
  if (shape.stroke) attrs.push(`stroke="${shape.stroke}"`);
  if (shape.strokeWidth !== undefined) attrs.push(`stroke-width="${shape.strokeWidth}"`);
  if (shape.strokeLinecap) attrs.push(`stroke-linecap="${shape.strokeLinecap}"`);
  if (shape.opacity !== undefined) attrs.push(`opacity="${shape.opacity}"`);
  return `<path ${attrs.join(' ')}/>`;
}

export function buildGoldenFrameBackdropSvgString(frameW: number, frameH: number): string {
  const { totalW, totalH, shapes } = buildGoldenFramePrimitives(frameW, frameH);
  const body = shapes.map(serializeGoldenPrimitive).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" style="position:absolute;left:0;top:0;width:${totalW}px;height:${totalH}px;pointer-events:none;z-index:0;display:block;">${body}</svg>`;
}

export const GoldenFrameBackdropSvg: React.FC<{ frameW: number; frameH: number }> = ({
  frameW,
  frameH,
}) => {
  const { totalW, totalH, shapes } = buildGoldenFramePrimitives(frameW, frameH);

  return (
    <svg
      viewBox={`0 0 ${totalW} ${totalH}`}
      width={totalW}
      height={totalH}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: `${totalW}px`,
        height: `${totalH}px`,
      }}
      className="pointer-events-none z-0 block"
      aria-hidden="true"
    >
      {shapes.map((shape, idx) =>
        shape.kind === 'rect' ? (
          <rect
            key={idx}
            x={shape.x}
            y={shape.y}
            width={shape.width}
            height={shape.height}
            fill={shape.fill}
            opacity={shape.opacity}
          />
        ) : (
          <path
            key={idx}
            d={shape.d}
            fill={shape.fill ?? 'none'}
            stroke={shape.stroke}
            strokeWidth={shape.strokeWidth}
            strokeLinecap={shape.strokeLinecap}
            opacity={shape.opacity}
          />
        )
      )}
    </svg>
  );
};

// Faint Khmer lotus floral pattern positions matching the subtle watermark look of the 3 PDFs
const LOTUS_WATERMARK_SPOTS = [
  { x: 24, y: 12, size: 112, rot: -14 },
  { x: 64, y: 4, size: 118, rot: 12 },
  { x: 6, y: 24, size: 106, rot: 18 },
  { x: 42, y: 26, size: 114, rot: -10 },
  { x: 78, y: 24, size: 118, rot: -18 },
  { x: 14, y: 45, size: 112, rot: 15 },
  { x: 52, y: 43, size: 118, rot: 8 },
  { x: 84, y: 47, size: 108, rot: -12 },
  { x: 4, y: 68, size: 112, rot: -16 },
  { x: 38, y: 64, size: 116, rot: 16 },
  { x: 72, y: 67, size: 112, rot: -8 },
  { x: 22, y: 84, size: 110, rot: 10 },
  { x: 58, y: 83, size: 116, rot: -14 },
];

function buildSingleLotusFlowerPaths(): string {
  const petals: string[] = [];
  for (let i = 0; i < 4; i++) {
    const rot = i * 90;
    petals.push(
      `<g transform="translate(50,50) rotate(${rot})">
        <path d="M0 -4 C-11 -16 -13 -32 0 -42 C13 -32 11 -16 0 -4 Z" fill="none" stroke="#94a3b8" stroke-width="1.2"/>
        <path d="M0 -11 C-6 -20 -6 -29 0 -35 C6 -29 6 -20 0 -11 Z" fill="none" stroke="#94a3b8" stroke-width="0.9"/>
      </g>`
    );
  }
  for (let i = 0; i < 4; i++) {
    const rot = i * 90 + 45;
    petals.push(
      `<g transform="translate(50,50) rotate(${rot})">
        <path d="M0 -8 C-9 -17 -9 -28 0 -34 C9 -28 9 -17 0 -8 Z" fill="none" stroke="#94a3b8" stroke-width="1"/>
      </g>`
    );
  }
  petals.push(
    `<circle cx="50" cy="50" r="9" fill="none" stroke="#94a3b8" stroke-width="1.1"/>`,
    `<circle cx="50" cy="50" r="4" fill="none" stroke="#94a3b8" stroke-width="0.9"/>`
  );
  return petals.join('');
}

const SINGLE_LOTUS_PATHS = buildSingleLotusFlowerPaths();

export function buildKhmerLotusWatermarkLayerHtml(): string {
  const items = LOTUS_WATERMARK_SPOTS.map(
    (spot) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${spot.size}" height="${spot.size}" style="position:absolute;left:${spot.x}%;top:${spot.y}%;transform:rotate(${spot.rot}deg);opacity:0.14;pointer-events:none;display:block;">${SINGLE_LOTUS_PATHS}</svg>`
  ).join('');
  return `<div style="position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;">${items}</div>`;
}

export const HonorLotusWatermarkBg: React.FC = () => (
  <div
    className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
    aria-hidden="true"
  >
    {LOTUS_WATERMARK_SPOTS.map((spot, idx) => (
      <svg
        key={idx}
        viewBox="0 0 100 100"
        style={{
          width: `${spot.size}px`,
          height: `${spot.size}px`,
          left: `${spot.x}%`,
          top: `${spot.y}%`,
          transform: `rotate(${spot.rot}deg)`,
          opacity: 0.14,
        }}
        className="absolute pointer-events-none block"
      >
        {[0, 90, 180, 270].map((rot) => (
          <g key={`p-${rot}`} transform={`translate(50,50) rotate(${rot})`}>
            <path
              d="M0 -4 C-11 -16 -13 -32 0 -42 C13 -32 11 -16 0 -4 Z"
              fill="none"
              stroke="#94a3b8"
              strokeWidth="1.2"
            />
            <path
              d="M0 -11 C-6 -20 -6 -29 0 -35 C6 -29 6 -20 0 -11 Z"
              fill="none"
              stroke="#94a3b8"
              strokeWidth="0.9"
            />
          </g>
        ))}
        {[45, 135, 225, 315].map((rot) => (
          <g key={`d-${rot}`} transform={`translate(50,50) rotate(${rot})`}>
            <path
              d="M0 -8 C-9 -17 -9 -28 0 -34 C9 -28 9 -17 0 -8 Z"
              fill="none"
              stroke="#94a3b8"
              strokeWidth="1"
            />
          </g>
        ))}
        <circle cx="50" cy="50" r="9" fill="none" stroke="#94a3b8" strokeWidth="1.1" />
        <circle cx="50" cy="50" r="4" fill="none" stroke="#94a3b8" strokeWidth="0.9" />
      </svg>
    ))}
  </div>
);

const KBACH_COLOR = '#8f1359';

// Pure symmetric Khmer kbach ornate banner SVG (viewBox 0 0 320 92), zero defs/IDs
function buildKbachBannerInnerMarkup(color = KBACH_COLOR): string {
  // Left top flourish (mirrored right via scale(-1,1))
  const topFlameHalf = `
    <path d="M158 20 C148 20 144 12 136 10 C128 8 124 14 118 14 C112 14 112 6 104 5 C95 4 91 12 84 14 C75 16 66 10 56 14 C51 16 48 19 46 21 L52 21 C58 17 65 18 71 20 C83 20 93 18 103 20 L158 20 Z" fill="${color}"/>
    <path d="M132 13 C129 6 121 2 114 4 C119 6 121 10 121 14 C124 13 128 11 132 13 Z" fill="${color}"/>
    <path d="M98 11 C95 5 87 3 81 6 C86 7 89 10 89 14 C92 13 95 11 98 11 Z" fill="${color}"/>
    <path d="M152 17 C147 12 142 9 138 11 C141 13 144 16 145 20 Z" fill="${color}"/>
    <circle cx="107" cy="14" r="2.1" fill="#ffffff"/>
    <circle cx="129" cy="14.5" r="1.6" fill="#ffffff"/>
    <path d="M62 20 C59 14 54 10 49 12 C53 14 55 17 56 20 Z" fill="${color}"/>
  `;
  // Left bottom flourish (mirrored right)
  const bottomCornerHalf = `
    <path d="M110 73 C102 73 96 79 87 80 C78 81 74 75 66 75 C59 75 55 80 48 79 C43 78 40 75 38 73 L44 73 C49 76 54 76 59 74 L110 73 Z" fill="${color}"/>
    <path d="M96 77 C93 83 85 87 77 84 C82 82 85 79 86 76 Z" fill="${color}"/>
    <path d="M69 77 C66 82 59 84 54 81 C58 79 61 77 62 74 Z" fill="${color}"/>
    <circle cx="79" cy="79" r="1.4" fill="#ffffff"/>
  `;
  // Small center bottom lotus drop
  const bottomCenterAccent = `
    <path d="M160 85 C154 80 148 76 142 74 L178 74 C172 76 166 80 160 85 Z" fill="${color}"/>
    <path d="M160 81 C157 78 155 76 153 74 L167 74 C165 76 163 78 160 81 Z" fill="#ffffff" opacity="0.28"/>
  `;
  // Main ornate pointed hexagonal cartouche border
  const cartouchePath =
    'M43 20 L277 20 C286 20 293 26 297 33 C301 40 307 44 315 47 C307 50 301 54 297 61 C293 68 286 74 277 74 L43 74 C34 74 27 68 23 61 C19 54 13 50 5 47 C13 44 19 40 23 33 C27 26 34 20 43 20 Z';

  return `
    <path d="${cartouchePath}" fill="#ffffff" stroke="${color}" stroke-width="2.6" stroke-linejoin="round"/>
    <g>${topFlameHalf}</g>
    <g transform="translate(320,0) scale(-1,1)">${topFlameHalf}</g>
    <g>${bottomCornerHalf}</g>
    <g transform="translate(320,0) scale(-1,1)">${bottomCornerHalf}</g>
    ${bottomCenterAccent}
  `;
}

export function buildKbachBannerFrameSvgString(widthPx: number, heightPx = 88): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 92" width="${widthPx}" height="${heightPx}" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;z-index:0;">${buildKbachBannerInnerMarkup()}</svg>`;
}

export const HonorKbachBannerBg: React.FC = () => {
  const topFlameHalf = (
    <>
      <path
        d="M158 20 C148 20 144 12 136 10 C128 8 124 14 118 14 C112 14 112 6 104 5 C95 4 91 12 84 14 C75 16 66 10 56 14 C51 16 48 19 46 21 L52 21 C58 17 65 18 71 20 C83 20 93 18 103 20 L158 20 Z"
        fill={KBACH_COLOR}
      />
      <path
        d="M132 13 C129 6 121 2 114 4 C119 6 121 10 121 14 C124 13 128 11 132 13 Z"
        fill={KBACH_COLOR}
      />
      <path
        d="M98 11 C95 5 87 3 81 6 C86 7 89 10 89 14 C92 13 95 11 98 11 Z"
        fill={KBACH_COLOR}
      />
      <path
        d="M152 17 C147 12 142 9 138 11 C141 13 144 16 145 20 Z"
        fill={KBACH_COLOR}
      />
      <circle cx="107" cy="14" r="2.1" fill="#ffffff" />
      <circle cx="129" cy="14.5" r="1.6" fill="#ffffff" />
      <path
        d="M62 20 C59 14 54 10 49 12 C53 14 55 17 56 20 Z"
        fill={KBACH_COLOR}
      />
    </>
  );
  const bottomCornerHalf = (
    <>
      <path
        d="M110 73 C102 73 96 79 87 80 C78 81 74 75 66 75 C59 75 55 80 48 79 C43 78 40 75 38 73 L44 73 C49 76 54 76 59 74 L110 73 Z"
        fill={KBACH_COLOR}
      />
      <path
        d="M96 77 C93 83 85 87 77 84 C82 82 85 79 86 76 Z"
        fill={KBACH_COLOR}
      />
      <path
        d="M69 77 C66 82 59 84 54 81 C58 79 61 77 62 74 Z"
        fill={KBACH_COLOR}
      />
      <circle cx="79" cy="79" r="1.4" fill="#ffffff" />
    </>
  );
  const cartouchePath =
    'M43 20 L277 20 C286 20 293 26 297 33 C301 40 307 44 315 47 C307 50 301 54 297 61 C293 68 286 74 277 74 L43 74 C34 74 27 68 23 61 C19 54 13 50 5 47 C13 44 19 40 23 33 C27 26 34 20 43 20 Z';

  return (
    <svg
      viewBox="0 0 320 92"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full block pointer-events-none z-0"
      aria-hidden="true"
    >
      <path
        d={cartouchePath}
        fill="#ffffff"
        stroke={KBACH_COLOR}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <g>{topFlameHalf}</g>
      <g transform="translate(320,0) scale(-1,1)">{topFlameHalf}</g>
      <g>{bottomCornerHalf}</g>
      <g transform="translate(320,0) scale(-1,1)">{bottomCornerHalf}</g>
      <path
        d="M160 85 C154 80 148 76 142 74 L178 74 C172 76 166 80 160 85 Z"
        fill={KBACH_COLOR}
      />
      <path
        d="M160 81 C157 78 155 76 153 74 L167 74 C165 76 163 78 160 81 Z"
        fill="#ffffff"
        opacity="0.28"
      />
    </svg>
  );
};
