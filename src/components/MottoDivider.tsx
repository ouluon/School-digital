import React from 'react';

export const MOTTO_DIVIDER_COLOR = '#163b6b';

interface MottoDividerOptions {
  width?: number;
  height?: number;
  color?: string;
  innerBg?: string;
  marginTop?: number;
  marginBottom?: number;
}

/**
 * Pure SVG markup (no transforms, no external defs/gradients) for the traditional
 * Khmer official motto divider ornament. Using explicit mirrored coordinates and
 * stepped opacity hairlines ensures identical crisp rendering in browsers, print,
 * and html2canvas PDF exports.
 */
function buildMottoDividerInnerPaths(color: string, innerBg: string): string {
  return [
    // Right fading outer hairline (4 stepped segments for smooth taper)
    `<line x1="168.5" y1="8" x2="188" y2="8" stroke="${color}" stroke-width="0.8" stroke-linecap="round" opacity="0.78"/>`,
    `<line x1="188" y1="8" x2="208" y2="8" stroke="${color}" stroke-width="0.65" stroke-linecap="round" opacity="0.46"/>`,
    `<line x1="208" y1="8" x2="225" y2="8" stroke="${color}" stroke-width="0.5" stroke-linecap="round" opacity="0.24"/>`,
    `<line x1="225" y1="8" x2="236" y2="8" stroke="${color}" stroke-width="0.38" stroke-linecap="round" opacity="0.1"/>`,
    // Left fading outer hairline
    `<line x1="71.5" y1="8" x2="52" y2="8" stroke="${color}" stroke-width="0.8" stroke-linecap="round" opacity="0.78"/>`,
    `<line x1="52" y1="8" x2="32" y2="8" stroke="${color}" stroke-width="0.65" stroke-linecap="round" opacity="0.46"/>`,
    `<line x1="32" y1="8" x2="15" y2="8" stroke="${color}" stroke-width="0.5" stroke-linecap="round" opacity="0.24"/>`,
    `<line x1="15" y1="8" x2="4" y2="8" stroke="${color}" stroke-width="0.38" stroke-linecap="round" opacity="0.1"/>`,

    // Outer solid diamond beads
    `<polygon points="166,6.1 168.1,8 166,9.9 163.9,8" fill="${color}"/>`,
    `<polygon points="74,6.1 76.1,8 74,9.9 71.9,8" fill="${color}"/>`,

    // Outer hairline dashes flanking the beads toward the colon dots
    `<line x1="158.2" y1="8" x2="162.8" y2="8" stroke="${color}" stroke-width="0.85" stroke-linecap="round" opacity="0.85"/>`,
    `<line x1="81.8" y1="8" x2="77.2" y2="8" stroke="${color}" stroke-width="0.85" stroke-linecap="round" opacity="0.85"/>`,

    // Double vertical colon dots (right & left)
    `<circle cx="156.2" cy="5.9" r="0.85" fill="${color}"/>`,
    `<circle cx="156.2" cy="10.1" r="0.85" fill="${color}"/>`,
    `<circle cx="153.2" cy="6.6" r="0.65" fill="${color}"/>`,
    `<circle cx="153.2" cy="9.4" r="0.65" fill="${color}"/>`,
    `<circle cx="83.8" cy="5.9" r="0.85" fill="${color}"/>`,
    `<circle cx="83.8" cy="10.1" r="0.85" fill="${color}"/>`,
    `<circle cx="86.8" cy="6.6" r="0.65" fill="${color}"/>`,
    `<circle cx="86.8" cy="9.4" r="0.65" fill="${color}"/>`,

    // Triple horizontal flared wing rays (right)
    `<line x1="142.2" y1="8" x2="154.6" y2="8" stroke="${color}" stroke-width="0.95" stroke-linecap="round"/>`,
    `<path d="M142.6 5.9 Q147.8 5.5 151.8 6.7" fill="none" stroke="${color}" stroke-width="0.78" stroke-linecap="round"/>`,
    `<path d="M142.6 10.1 Q147.8 10.5 151.8 9.3" fill="none" stroke="${color}" stroke-width="0.78" stroke-linecap="round"/>`,
    // Triple horizontal flared wing rays (left)
    `<line x1="97.8" y1="8" x2="85.4" y2="8" stroke="${color}" stroke-width="0.95" stroke-linecap="round"/>`,
    `<path d="M97.4 5.9 Q92.2 5.5 88.2 6.7" fill="none" stroke="${color}" stroke-width="0.78" stroke-linecap="round"/>`,
    `<path d="M97.4 10.1 Q92.2 10.5 88.2 9.3" fill="none" stroke="${color}" stroke-width="0.78" stroke-linecap="round"/>`,

    // Curved scalloped collars wrapping the lotus tips
    `<path d="M140.4 4.1 Q142.5 5.9 141.1 8 Q142.5 10.1 140.4 11.9" fill="none" stroke="${color}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="M99.6 4.1 Q97.5 5.9 98.9 8 Q97.5 10.1 99.6 11.9" fill="none" stroke="${color}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    // Subtle corner pips beside collars
    `<circle cx="143.6" cy="4.2" r="0.6" fill="${color}"/>`,
    `<circle cx="143.6" cy="11.8" r="0.6" fill="${color}"/>`,
    `<circle cx="96.4" cy="4.2" r="0.6" fill="${color}"/>`,
    `<circle cx="96.4" cy="11.8" r="0.6" fill="${color}"/>`,

    // Solid lotus-bud / arrowhead petals flanking the rings
    `<path d="M131.6 8 C133.4 4.4 136.4 4.7 139.2 8 C136.4 11.3 133.4 11.6 131.6 8 Z" fill="${color}"/>`,
    `<path d="M108.4 8 C106.6 4.4 103.6 4.7 100.8 8 C103.6 11.3 106.6 11.6 108.4 8 Z" fill="${color}"/>`,
    // Tiny top & bottom decorative finials between rings and petals
    `<circle cx="131.2" cy="4.1" r="0.72" fill="${color}"/>`,
    `<circle cx="131.2" cy="11.9" r="0.72" fill="${color}"/>`,
    `<circle cx="108.8" cy="4.1" r="0.72" fill="${color}"/>`,
    `<circle cx="108.8" cy="11.9" r="0.72" fill="${color}"/>`,

    // Flanking hollow interlocking rings (right & left)
    `<ellipse cx="127.9" cy="8" rx="3.1" ry="3.2" fill="${innerBg}" stroke="${color}" stroke-width="1.35"/>`,
    `<circle cx="127.9" cy="8" r="0.85" fill="${color}"/>`,
    `<ellipse cx="112.1" cy="8" rx="3.1" ry="3.2" fill="${innerBg}" stroke="${color}" stroke-width="1.35"/>`,
    `<circle cx="112.1" cy="8" r="0.85" fill="${color}"/>`,

    // Top & bottom bridge diamonds hugging the center rosette
    `<polygon points="120,2.2 121.6,3.7 120,5.2 118.4,3.7" fill="${color}"/>`,
    `<polygon points="120,10.8 121.6,12.3 120,13.8 118.4,12.3" fill="${color}"/>`,

    // Center royal filigree rosette
    `<circle cx="120" cy="8" r="3.9" fill="${innerBg}" stroke="${color}" stroke-width="1.45"/>`,
    `<circle cx="120" cy="8" r="1.4" fill="${color}"/>`,
    // Corner accents framing the center rosette
    `<circle cx="116.1" cy="4.4" r="0.7" fill="${color}"/>`,
    `<circle cx="123.9" cy="4.4" r="0.7" fill="${color}"/>`,
    `<circle cx="116.1" cy="11.6" r="0.7" fill="${color}"/>`,
    `<circle cx="123.9" cy="11.6" r="0.7" fill="${color}"/>`,
  ].join('');
}

export function getMottoDividerHtml(options: MottoDividerOptions = {}): string {
  const {
    width = 138,
    height = 9.2,
    color = MOTTO_DIVIDER_COLOR,
    innerBg = '#ffffff',
    marginTop = 12,
    marginBottom = 0,
  } = options;
  return `<div style="display:flex;justify-content:center;align-items:center;margin-top:${marginTop}px;margin-bottom:${marginBottom}px;line-height:0;"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 16" width="${width}" height="${height}" style="display:block;max-width:100%;" aria-hidden="true">${buildMottoDividerInnerPaths(color, innerBg)}</svg></div>`;
}

interface MottoDividerProps {
  width?: number;
  height?: number;
  color?: string;
  innerBg?: string;
  className?: string;
}

export const MottoDivider: React.FC<MottoDividerProps> = ({
  width = 160,
  height = 10.5,
  color = MOTTO_DIVIDER_COLOR,
  innerBg = '#ffffff',
  className = '',
}) => {
  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center leading-none ${className}`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 240 16"
        width={width}
        height={height}
        className="block max-w-full"
        aria-hidden="true"
      >
        {/* Right fading outer hairline */}
        <line x1="168.5" y1="8" x2="188" y2="8" stroke={color} strokeWidth="0.8" strokeLinecap="round" opacity="0.78" />
        <line x1="188" y1="8" x2="208" y2="8" stroke={color} strokeWidth="0.65" strokeLinecap="round" opacity="0.46" />
        <line x1="208" y1="8" x2="225" y2="8" stroke={color} strokeWidth="0.5" strokeLinecap="round" opacity="0.24" />
        <line x1="225" y1="8" x2="236" y2="8" stroke={color} strokeWidth="0.38" strokeLinecap="round" opacity="0.1" />
        {/* Left fading outer hairline */}
        <line x1="71.5" y1="8" x2="52" y2="8" stroke={color} strokeWidth="0.8" strokeLinecap="round" opacity="0.78" />
        <line x1="52" y1="8" x2="32" y2="8" stroke={color} strokeWidth="0.65" strokeLinecap="round" opacity="0.46" />
        <line x1="32" y1="8" x2="15" y2="8" stroke={color} strokeWidth="0.5" strokeLinecap="round" opacity="0.24" />
        <line x1="15" y1="8" x2="4" y2="8" stroke={color} strokeWidth="0.38" strokeLinecap="round" opacity="0.1" />

        {/* Outer solid diamond beads */}
        <polygon points="166,6.1 168.1,8 166,9.9 163.9,8" fill={color} />
        <polygon points="74,6.1 76.1,8 74,9.9 71.9,8" fill={color} />

        {/* Outer hairline dashes */}
        <line x1="158.2" y1="8" x2="162.8" y2="8" stroke={color} strokeWidth="0.85" strokeLinecap="round" opacity="0.85" />
        <line x1="81.8" y1="8" x2="77.2" y2="8" stroke={color} strokeWidth="0.85" strokeLinecap="round" opacity="0.85" />

        {/* Double vertical colon dots */}
        <circle cx="156.2" cy="5.9" r="0.85" fill={color} />
        <circle cx="156.2" cy="10.1" r="0.85" fill={color} />
        <circle cx="153.2" cy="6.6" r="0.65" fill={color} />
        <circle cx="153.2" cy="9.4" r="0.65" fill={color} />
        <circle cx="83.8" cy="5.9" r="0.85" fill={color} />
        <circle cx="83.8" cy="10.1" r="0.85" fill={color} />
        <circle cx="86.8" cy="6.6" r="0.65" fill={color} />
        <circle cx="86.8" cy="9.4" r="0.65" fill={color} />

        {/* Triple horizontal flared wing rays (right) */}
        <line x1="142.2" y1="8" x2="154.6" y2="8" stroke={color} strokeWidth="0.95" strokeLinecap="round" />
        <path d="M142.6 5.9 Q147.8 5.5 151.8 6.7" fill="none" stroke={color} strokeWidth="0.78" strokeLinecap="round" />
        <path d="M142.6 10.1 Q147.8 10.5 151.8 9.3" fill="none" stroke={color} strokeWidth="0.78" strokeLinecap="round" />
        {/* Triple horizontal flared wing rays (left) */}
        <line x1="97.8" y1="8" x2="85.4" y2="8" stroke={color} strokeWidth="0.95" strokeLinecap="round" />
        <path d="M97.4 5.9 Q92.2 5.5 88.2 6.7" fill="none" stroke={color} strokeWidth="0.78" strokeLinecap="round" />
        <path d="M97.4 10.1 Q92.2 10.5 88.2 9.3" fill="none" stroke={color} strokeWidth="0.78" strokeLinecap="round" />

        {/* Curved scalloped collars */}
        <path d="M140.4 4.1 Q142.5 5.9 141.1 8 Q142.5 10.1 140.4 11.9" fill="none" stroke={color} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M99.6 4.1 Q97.5 5.9 98.9 8 Q97.5 10.1 99.6 11.9" fill="none" stroke={color} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="143.6" cy="4.2" r="0.6" fill={color} />
        <circle cx="143.6" cy="11.8" r="0.6" fill={color} />
        <circle cx="96.4" cy="4.2" r="0.6" fill={color} />
        <circle cx="96.4" cy="11.8" r="0.6" fill={color} />

        {/* Solid lotus-bud / arrowhead petals */}
        <path d="M131.6 8 C133.4 4.4 136.4 4.7 139.2 8 C136.4 11.3 133.4 11.6 131.6 8 Z" fill={color} />
        <path d="M108.4 8 C106.6 4.4 103.6 4.7 100.8 8 C103.6 11.3 106.6 11.6 108.4 8 Z" fill={color} />
        <circle cx="131.2" cy="4.1" r="0.72" fill={color} />
        <circle cx="131.2" cy="11.9" r="0.72" fill={color} />
        <circle cx="108.8" cy="4.1" r="0.72" fill={color} />
        <circle cx="108.8" cy="11.9" r="0.72" fill={color} />

        {/* Flanking hollow interlocking rings */}
        <ellipse cx="127.9" cy="8" rx="3.1" ry="3.2" fill={innerBg} stroke={color} strokeWidth="1.35" />
        <circle cx="127.9" cy="8" r="0.85" fill={color} />
        <ellipse cx="112.1" cy="8" rx="3.1" ry="3.2" fill={innerBg} stroke={color} strokeWidth="1.35" />
        <circle cx="112.1" cy="8" r="0.85" fill={color} />

        {/* Top & bottom bridge diamonds */}
        <polygon points="120,2.2 121.6,3.7 120,5.2 118.4,3.7" fill={color} />
        <polygon points="120,10.8 121.6,12.3 120,13.8 118.4,12.3" fill={color} />

        {/* Center royal filigree rosette */}
        <circle cx="120" cy="8" r="3.9" fill={innerBg} stroke={color} strokeWidth="1.45" />
        <circle cx="120" cy="8" r="1.4" fill={color} />
        <circle cx="116.1" cy="4.4" r="0.7" fill={color} />
        <circle cx="123.9" cy="4.4" r="0.7" fill={color} />
        <circle cx="116.1" cy="11.6" r="0.7" fill={color} />
        <circle cx="123.9" cy="11.6" r="0.7" fill={color} />
      </svg>
    </div>
  );
};
