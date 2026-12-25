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

function buildLaurelLeafPaths(palette: LaurelPalette): string {
  // Leaves positioned symmetrically along left and right arcs (center 60,44, radius ~36)
  const leaves: Array<{ x: number; y: number; ang: number; s: number; side: 'L' | 'R' }> = [
    // Left branch (from bottom up)
    { x: 47, y: 74, ang: -150, s: 0.9, side: 'L' },
    { x: 35, y: 69, ang: -125, s: 1.0, side: 'L' },
    { x: 24, y: 58, ang: -95, s: 1.05, side: 'L' },
    { x: 18, y: 44, ang: -75, s: 1.05, side: 'L' },
    { x: 20, y: 30, ang: -50, s: 1.0, side: 'L' },
    { x: 28, y: 18, ang: -28, s: 0.92, side: 'L' },
    { x: 38, y: 11, ang: -12, s: 0.8, side: 'L' },
    // Right branch (mirrored)
    { x: 73, y: 74, ang: 150, s: 0.9, side: 'R' },
    { x: 85, y: 69, ang: 125, s: 1.0, side: 'R' },
    { x: 96, y: 58, ang: 95, s: 1.05, side: 'R' },
    { x: 102, y: 44, ang: 75, s: 1.05, side: 'R' },
    { x: 100, y: 30, ang: 50, s: 1.0, side: 'R' },
    { x: 92, y: 18, ang: 28, s: 0.92, side: 'R' },
    { x: 82, y: 11, ang: 12, s: 0.8, side: 'R' },
  ];

  const out: string[] = [
    // Subtle curved stems meeting at the bottom
    `<path d="M58 76 Q25 69 20 39 Q18 22 33 10" fill="none" stroke="${palette.stem}" stroke-width="2" stroke-linecap="round"/>`,
    `<path d="M62 76 Q95 69 100 39 Q102 22 87 10" fill="none" stroke="${palette.stem}" stroke-width="2" stroke-linecap="round"/>`,
  ];

  // Outer & inner paired leaves along each stem point
  leaves.forEach(({ x, y, ang, s }) => {
    const outerAng = ang - 22;
    const innerAng = ang + 24;
    out.push(
      `<g transform="translate(${x},${y}) rotate(${outerAng}) scale(${s})"><path d="M0 0 C-3.2 -5 -2.6 -12.5 0 -16 C2.6 -12.5 3.2 -5 0 0 Z" fill="${palette.leafMain}"/></g>`,
      `<g transform="translate(${x},${y}) rotate(${innerAng}) scale(${(s * 0.82).toFixed(2)})"><path d="M0 0 C-3 -4.6 -2.4 -11 0 -14.5 C2.4 -11 3 -4.6 0 0 Z" fill="${palette.leafLight}"/></g>`
    );
  });

  // Top tip pair
  out.push(
    `<g transform="translate(39,9) rotate(-8) scale(0.75)"><path d="M0 0 C-3 -4.5 -2.2 -10.5 0 -14 C2.2 -10.5 3 -4.5 0 0 Z" fill="${palette.leafLight}"/></g>`,
    `<g transform="translate(81,9) rotate(8) scale(0.75)"><path d="M0 0 C-3 -4.5 -2.2 -10.5 0 -14 C2.2 -10.5 3 -4.5 0 0 Z" fill="${palette.leafLight}"/></g>`
  );

  return out.join('');
}

export function buildLaurelWreathHtml(rank: number, rankKh: string, pdfOffsetPx = 0): string {
  const palette = getLaurelPaletteForRank(rank);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 84" width="114" height="80" style="display:block;">${buildLaurelLeafPaths(
    palette
  )}</svg>`;
  return `<div style="position:relative;width:114px;height:80px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
    ${svg}
    <span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding-bottom:6px;font-family:'Moul','Khmer OS Muol Light','Hanuman',serif;font-weight:400;font-size:31px;line-height:1;color:${palette.digit};transform:translateY(${pdfOffsetPx.toFixed(
      1
    )}px);">${escapeAttr(rankKh)}</span>
  </div>`;
}

export const HonorLaurelRankBadge: React.FC<{ rank: number; rankKh: string }> = ({
  rank,
  rankKh,
}) => {
  const palette = getLaurelPaletteForRank(rank);
  const leaves: Array<{ x: number; y: number; ang: number; s: number }> = [
    { x: 47, y: 74, ang: -150, s: 0.9 },
    { x: 35, y: 69, ang: -125, s: 1.0 },
    { x: 24, y: 58, ang: -95, s: 1.05 },
    { x: 18, y: 44, ang: -75, s: 1.05 },
    { x: 20, y: 30, ang: -50, s: 1.0 },
    { x: 28, y: 18, ang: -28, s: 0.92 },
    { x: 38, y: 11, ang: -12, s: 0.8 },
    { x: 73, y: 74, ang: 150, s: 0.9 },
    { x: 85, y: 69, ang: 125, s: 1.0 },
    { x: 96, y: 58, ang: 95, s: 1.05 },
    { x: 102, y: 44, ang: 75, s: 1.05 },
    { x: 100, y: 30, ang: 50, s: 1.0 },
    { x: 92, y: 18, ang: 28, s: 0.92 },
    { x: 82, y: 11, ang: 12, s: 0.8 },
  ];

  return (
    <div className="relative w-[114px] h-[80px] flex items-center justify-center shrink-0">
      <svg viewBox="0 0 120 84" className="w-[114px] h-[80px] block" aria-hidden="true">
        <path
          d="M58 76 Q25 69 20 39 Q18 22 33 10"
          fill="none"
          stroke={palette.stem}
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M62 76 Q95 69 100 39 Q102 22 87 10"
          fill="none"
          stroke={palette.stem}
          strokeWidth="2"
          strokeLinecap="round"
        />
        {leaves.map((l, idx) => (
          <React.Fragment key={idx}>
            <g transform={`translate(${l.x},${l.y}) rotate(${l.ang - 22}) scale(${l.s})`}>
              <path
                d="M0 0 C-3.2 -5 -2.6 -12.5 0 -16 C2.6 -12.5 3.2 -5 0 0 Z"
                fill={palette.leafMain}
              />
            </g>
            <g
              transform={`translate(${l.x},${l.y}) rotate(${l.ang + 24}) scale(${(l.s * 0.82).toFixed(2)})`}
            >
              <path
                d="M0 0 C-3 -4.6 -2.4 -11 0 -14.5 C2.4 -11 3 -4.6 0 0 Z"
                fill={palette.leafLight}
              />
            </g>
          </React.Fragment>
        ))}
        <g transform="translate(39,9) rotate(-8) scale(0.75)">
          <path
            d="M0 0 C-3 -4.5 -2.2 -10.5 0 -14 C2.2 -10.5 3 -4.5 0 0 Z"
            fill={palette.leafLight}
          />
        </g>
        <g transform="translate(81,9) rotate(8) scale(0.75)">
          <path
            d="M0 0 C-3 -4.5 -2.2 -10.5 0 -14 C2.2 -10.5 3 -4.5 0 0 Z"
            fill={palette.leafLight}
          />
        </g>
      </svg>
      <span
        style={{ color: palette.digit }}
        className="absolute inset-0 flex items-center justify-center pb-1.5 font-['Moul','Hanuman',serif] font-normal text-[31px] leading-none"
      >
        {rankKh}
      </span>
    </div>
  );
};

/**
 * Golden ornate side laurel sprigs and bottom flared golden ribbon wings wrapping
 * behind a rounded portrait frame (Templates 3 & 4).
 */
function buildFrameWingSvgPaths(): string {
  const leftLeaves = [
    { x: 35, y: 112, ang: -102, s: 0.78 },
    { x: 30, y: 98, ang: -82, s: 0.86 },
    { x: 27, y: 84, ang: -64, s: 0.86 },
    { x: 27, y: 70, ang: -48, s: 0.82 },
    { x: 30, y: 56, ang: -32, s: 0.72 },
  ];
  const rightLeaves = leftLeaves.map((l) => ({
    x: 160 - l.x,
    y: l.y,
    ang: -l.ang,
    s: l.s,
  }));

  const leafMarkup = [...leftLeaves, ...rightLeaves]
    .map(
      (l) =>
        `<g transform="translate(${l.x},${l.y}) rotate(${l.ang - 18}) scale(${l.s})"><path d="M0 0 C-3 -4.5 -2.4 -11 0 -14 C2.4 -11 3 -4.5 0 0 Z" fill="#c98b1e"/></g><g transform="translate(${l.x},${l.y}) rotate(${l.ang + 20}) scale(${(l.s * 0.8).toFixed(2)})"><path d="M0 0 C-2.6 -4 -2 -9.5 0 -12.5 C2 -9.5 2.6 -4 0 0 Z" fill="#eab308"/></g>`
    )
    .join('');

  return `
    <!-- Bottom flared golden ribbon banner wings -->
    <path d="M40 107 L1 124 L15 112 L5 98 L40 104 Z" fill="#e59d29" opacity="0.92"/>
    <path d="M40 108 L11 121 L18 113 L13 102 L40 106 Z" fill="#f5c04e" opacity="0.88"/>
    <path d="M120 107 L159 124 L145 112 L155 98 L120 104 Z" fill="#e59d29" opacity="0.92"/>
    <path d="M120 108 L149 121 L142 113 L147 102 L120 106 Z" fill="#f5c04e" opacity="0.88"/>
    <path d="M26 112 Q80 128 134 112 L134 122 Q80 133 26 122 Z" fill="#d4841c"/>
    <!-- Curved golden stems flanking the frame -->
    <path d="M42 116 Q25 97 27 65 Q28 54 33 45" fill="none" stroke="#b97714" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M118 116 Q135 97 133 65 Q132 54 127 45" fill="none" stroke="#b97714" stroke-width="1.8" stroke-linecap="round"/>
    ${leafMarkup}
  `;
}

export function buildGoldenFrameBackdropSvgString(frameW: number, frameH: number): string {
  const totalW = Math.round(frameW + 64);
  const totalH = Math.round(frameH + 14);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 134" width="${totalW}" height="${totalH}" preserveAspectRatio="none" style="position:absolute;left:50%;top:2px;transform:translateX(-50%);pointer-events:none;z-index:0;display:block;">${buildFrameWingSvgPaths()}</svg>`;
}

export const GoldenFrameBackdropSvg: React.FC<{ frameW: number; frameH: number }> = ({
  frameW,
  frameH,
}) => {
  const totalW = Math.round(frameW + 64);
  const totalH = Math.round(frameH + 14);
  const leftLeaves = [
    { x: 35, y: 112, ang: -102, s: 0.78 },
    { x: 30, y: 98, ang: -82, s: 0.86 },
    { x: 27, y: 84, ang: -64, s: 0.86 },
    { x: 27, y: 70, ang: -48, s: 0.82 },
    { x: 30, y: 56, ang: -32, s: 0.72 },
  ];
  const rightLeaves = leftLeaves.map((l) => ({
    x: 160 - l.x,
    y: l.y,
    ang: -l.ang,
    s: l.s,
  }));

  return (
    <svg
      viewBox="0 0 160 134"
      preserveAspectRatio="none"
      style={{ width: `${totalW}px`, height: `${totalH}px` }}
      className="absolute left-1/2 top-[2px] -translate-x-1/2 pointer-events-none z-0 block"
      aria-hidden="true"
    >
      <path d="M40 107 L1 124 L15 112 L5 98 L40 104 Z" fill="#e59d29" opacity="0.92" />
      <path d="M40 108 L11 121 L18 113 L13 102 L40 106 Z" fill="#f5c04e" opacity="0.88" />
      <path d="M120 107 L159 124 L145 112 L155 98 L120 104 Z" fill="#e59d29" opacity="0.92" />
      <path d="M120 108 L149 121 L142 113 L147 102 L120 106 Z" fill="#f5c04e" opacity="0.88" />
      <path d="M26 112 Q80 128 134 112 L134 122 Q80 133 26 122 Z" fill="#d4841c" />
      <path
        d="M42 116 Q25 97 27 65 Q28 54 33 45"
        fill="none"
        stroke="#b97714"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M118 116 Q135 97 133 65 Q132 54 127 45"
        fill="none"
        stroke="#b97714"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {[...leftLeaves, ...rightLeaves].map((l, idx) => (
        <React.Fragment key={idx}>
          <g transform={`translate(${l.x},${l.y}) rotate(${l.ang - 18}) scale(${l.s})`}>
            <path
              d="M0 0 C-3 -4.5 -2.4 -11 0 -14 C2.4 -11 3 -4.5 0 0 Z"
              fill="#c98b1e"
            />
          </g>
          <g
            transform={`translate(${l.x},${l.y}) rotate(${l.ang + 20}) scale(${(l.s * 0.8).toFixed(2)})`}
          >
            <path
              d="M0 0 C-2.6 -4 -2 -9.5 0 -12.5 C2 -9.5 2.6 -4 0 0 Z"
              fill="#eab308"
            />
          </g>
        </React.Fragment>
      ))}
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
