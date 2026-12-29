/**
 * Designer's 04-map-pins spec (Dec 29 2026) — verbatim category palette, priority/zoom tiers,
 * and pixel-snapped SVG artwork from cto-ui-review-1229/04-map-pins/pins/*.svg.
 */

export type MapPinGlyphKey =
  | 'subway'
  | 'bus'
  | 'citibike'
  | 'transit-fallback'
  | 'grocery'
  | 'pharmacy'
  | 'laundry'
  | 'gym'
  | 'cafe'
  | 'food'
  | 'park'
  | 'vet'
  | 'dogpark'
  | 'fallback'
  | 'home'
  | 'hero-pi';

export type MapPinCategoryGroup =
  | 'transit'
  | 'grocery'
  | 'pharmacy'
  | 'laundry'
  | 'gym'
  | 'food'
  | 'parks'
  | 'pets'
  | 'fallback'
  | 'hero';

export interface MapPinPaletteEntry {
  fill: string;
  labelColor: string;
}

export const MAP_PIN_PALETTE: Record<MapPinCategoryGroup, MapPinPaletteEntry> = {
  transit:  { fill: '#4FB3F0', labelColor: '#0D5F91' },
  grocery:  { fill: '#5B8DEF', labelColor: '#1452CC' },
  pharmacy: { fill: '#F28FB0', labelColor: '#B21549' },
  laundry:  { fill: '#C8A27E', labelColor: '#765332' },
  gym:      { fill: '#A9A3EA', labelColor: '#3B4A9E' },
  food:     { fill: '#F6C445', labelColor: '#76570A' },
  parks:    { fill: '#2F7D3A', labelColor: '#2D672D' },
  pets:     { fill: '#5F7A22', labelColor: '#456321' },
  fallback: { fill: '#C9CDD3', labelColor: '#555C68' },
  hero:     { fill: '#FF5A4A', labelColor: '#111111' },
};

export const WALK_TIME_COLOR = '#5F6368';

export interface MapPinTierRule {
  priority: number;
  pinMinZoom: number;
  labelMinZoom: number;
  group: MapPinCategoryGroup;
}

/** Priority (lower number wins) and minimum zoom per tier, verbatim from MAP-PINS-SPEC.md §5. */
export const MAP_PIN_TIERS: Record<MapPinGlyphKey, MapPinTierRule> = {
  'hero-pi':          { priority: 0, pinMinZoom: 0,  labelMinZoom: 99, group: 'hero' },
  subway:             { priority: 2, pinMinZoom: 12, labelMinZoom: 15, group: 'transit' },
  bus:                { priority: 3, pinMinZoom: 14, labelMinZoom: 15, group: 'transit' },
  citibike:           { priority: 4, pinMinZoom: 15, labelMinZoom: 16, group: 'transit' },
  'transit-fallback': { priority: 4, pinMinZoom: 15, labelMinZoom: 16, group: 'transit' },
  grocery:            { priority: 5, pinMinZoom: 15, labelMinZoom: 16, group: 'grocery' },
  pharmacy:           { priority: 5, pinMinZoom: 15, labelMinZoom: 16, group: 'pharmacy' },
  laundry:            { priority: 5, pinMinZoom: 15, labelMinZoom: 16, group: 'laundry' },
  gym:                { priority: 6, pinMinZoom: 16, labelMinZoom: 17, group: 'gym' },
  cafe:               { priority: 6, pinMinZoom: 16, labelMinZoom: 17, group: 'food' },
  food:               { priority: 6, pinMinZoom: 16, labelMinZoom: 17, group: 'food' },
  park:               { priority: 7, pinMinZoom: 16, labelMinZoom: 17, group: 'parks' },
  vet:                { priority: 7, pinMinZoom: 16, labelMinZoom: 17, group: 'pets' },
  dogpark:            { priority: 7, pinMinZoom: 16, labelMinZoom: 17, group: 'pets' },
  fallback:           { priority: 7, pinMinZoom: 16, labelMinZoom: 17, group: 'fallback' },
  home:               { priority: 7, pinMinZoom: 16, labelMinZoom: 17, group: 'fallback' },
};

export interface PinSvgPath {
  d: string;
  fill?: string;
  fillRule?: 'evenodd' | 'nonzero';
  stroke?: string;
  strokeWidth?: number;
}

export interface PinSvgCircle {
  cx: number;
  cy: number;
  r: number;
  fill: string;
}

export interface PinSvgDescriptor {
  svg: string;
  width: number;
  height: number;
  outerCircles: PinSvgCircle[];
  heroPath?: PinSvgPath;
  glyphOffset: [number, number];
  glyphPaths: PinSvgPath[];
  glyphCircles: PinSvgCircle[];
}

export const MAP_PIN_SVGS: Record<MapPinGlyphKey, PinSvgDescriptor> = {
  "bus": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"bus pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#4FB3F0\"/><g transform=\"translate(6 6)\"><path d=\"M5 1H11A2 2 0 0 1 13 3V10A2 2 0 0 1 11 12H5A2 2 0 0 1 3 10V3A2 2 0 0 1 5 1ZM4.5 3H11.5V7H4.5ZM5 9H6.5V10.5H5ZM9.5 9H11.0V10.5H9.5Z\" fill=\"#111111\" fill-rule=\"evenodd\"/><path d=\"M4 12H6V14H4Z\" fill=\"#111111\"/><path d=\"M10 12H12V14H10Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#4FB3F0"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M5 1H11A2 2 0 0 1 13 3V10A2 2 0 0 1 11 12H5A2 2 0 0 1 3 10V3A2 2 0 0 1 5 1ZM4.5 3H11.5V7H4.5ZM5 9H6.5V10.5H5ZM9.5 9H11.0V10.5H9.5Z",
        "fill": "#111111",
        "fillRule": "evenodd"
      },
      {
        "d": "M4 12H6V14H4Z",
        "fill": "#111111"
      },
      {
        "d": "M10 12H12V14H10Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "cafe": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"cafe pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#F6C445\"/><g transform=\"translate(6 6)\"><path d=\"M3 5H9A2 2 0 0 1 11 7V11A2 2 0 0 1 9 13H3A2 2 0 0 1 1 11V7A2 2 0 0 1 3 5ZM11 6.5H12.5A2 2 0 0 1 12.5 10.5H11V9H12.2V8H11Z\" fill=\"#111111\" fill-rule=\"evenodd\"/><path d=\"M1 14H12V15.5H1Z\" fill=\"#111111\"/><path d=\"M4 1H5.5V4H4Z\" fill=\"#111111\"/><path d=\"M7 1H8.5V4H7Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#F6C445"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M3 5H9A2 2 0 0 1 11 7V11A2 2 0 0 1 9 13H3A2 2 0 0 1 1 11V7A2 2 0 0 1 3 5ZM11 6.5H12.5A2 2 0 0 1 12.5 10.5H11V9H12.2V8H11Z",
        "fill": "#111111",
        "fillRule": "evenodd"
      },
      {
        "d": "M1 14H12V15.5H1Z",
        "fill": "#111111"
      },
      {
        "d": "M4 1H5.5V4H4Z",
        "fill": "#111111"
      },
      {
        "d": "M7 1H8.5V4H7Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "citibike": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"citibike pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#4FB3F0\"/><g transform=\"translate(6 6)\"><path d=\"M0.5 11A3.5 3.5 0 1 0 7.5 11A3.5 3.5 0 1 0 0.5 11ZM2 11A2 2 0 1 0 6 11A2 2 0 1 0 2 11Z\" fill=\"#111111\" fill-rule=\"evenodd\"/><path d=\"M8.5 11A3.5 3.5 0 1 0 15.5 11A3.5 3.5 0 1 0 8.5 11ZM10 11A2 2 0 1 0 14 11A2 2 0 1 0 10 11Z\" fill=\"#111111\" fill-rule=\"evenodd\"/><path d=\"M4 10.3L6.5 5.5L10 5.5L12 10.3L10.7 11L9.2 7L7.4 7L5.3 11.3Z\" fill=\"#111111\"/><path d=\"M6 4H9V5.5H6Z\" fill=\"#111111\"/><path d=\"M9.5 3H12.5V4.5H9.5Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#4FB3F0"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M0.5 11A3.5 3.5 0 1 0 7.5 11A3.5 3.5 0 1 0 0.5 11ZM2 11A2 2 0 1 0 6 11A2 2 0 1 0 2 11Z",
        "fill": "#111111",
        "fillRule": "evenodd"
      },
      {
        "d": "M8.5 11A3.5 3.5 0 1 0 15.5 11A3.5 3.5 0 1 0 8.5 11ZM10 11A2 2 0 1 0 14 11A2 2 0 1 0 10 11Z",
        "fill": "#111111",
        "fillRule": "evenodd"
      },
      {
        "d": "M4 10.3L6.5 5.5L10 5.5L12 10.3L10.7 11L9.2 7L7.4 7L5.3 11.3Z",
        "fill": "#111111"
      },
      {
        "d": "M6 4H9V5.5H6Z",
        "fill": "#111111"
      },
      {
        "d": "M9.5 3H12.5V4.5H9.5Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "dogpark": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"dogpark pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#5F7A22\"/><g transform=\"translate(6 6)\"><path d=\"M2 6L2 2.5L5 5Z\" fill=\"#111111\"/><path d=\"M4.0 4.5H7.0A2.5 2.5 0 0 1 9.5 7.0V8.0A2.5 2.5 0 0 1 7.0 10.5H4.0A2.5 2.5 0 0 1 1.5 8.0V7.0A2.5 2.5 0 0 1 4.0 4.5Z\" fill=\"#111111\"/><path d=\"M8 6H14V8.5H8Z\" fill=\"#111111\"/><path d=\"M12.5 4H14.5V6.5H12.5Z\" fill=\"#111111\"/><path d=\"M3 10H5V14.5H3Z\" fill=\"#111111\"/><path d=\"M6.5 10H8.5V14.5H6.5Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#5F7A22"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M2 6L2 2.5L5 5Z",
        "fill": "#111111"
      },
      {
        "d": "M4.0 4.5H7.0A2.5 2.5 0 0 1 9.5 7.0V8.0A2.5 2.5 0 0 1 7.0 10.5H4.0A2.5 2.5 0 0 1 1.5 8.0V7.0A2.5 2.5 0 0 1 4.0 4.5Z",
        "fill": "#111111"
      },
      {
        "d": "M8 6H14V8.5H8Z",
        "fill": "#111111"
      },
      {
        "d": "M12.5 4H14.5V6.5H12.5Z",
        "fill": "#111111"
      },
      {
        "d": "M3 10H5V14.5H3Z",
        "fill": "#111111"
      },
      {
        "d": "M6.5 10H8.5V14.5H6.5Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "fallback": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"pin-fallback pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#C9CDD3\"/><g transform=\"translate(6 6)\"><path d=\"M5 8A3 3 0 1 0 11 8A3 3 0 1 0 5 8Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#C9CDD3"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M5 8A3 3 0 1 0 11 8A3 3 0 1 0 5 8Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "food": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"food pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#F6C445\"/><g transform=\"translate(6 6)\"><path d=\"M3 1H4.5V5.5H3Z\" fill=\"#111111\"/><path d=\"M5.5 1H7.0V5.5H5.5Z\" fill=\"#111111\"/><path d=\"M3.5 5H6.5A1 1 0 0 1 7.5 6V6A1 1 0 0 1 6.5 7H3.5A1 1 0 0 1 2.5 6V6A1 1 0 0 1 3.5 5Z\" fill=\"#111111\"/><path d=\"M4.25 7H5.75V15H4.25Z\" fill=\"#111111\"/><path d=\"M11.5 1L13 2.5L13 7.5L12.5 8L12.5 15L11 15L11 8L10.5 7.5L10.5 2.5Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#F6C445"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M3 1H4.5V5.5H3Z",
        "fill": "#111111"
      },
      {
        "d": "M5.5 1H7.0V5.5H5.5Z",
        "fill": "#111111"
      },
      {
        "d": "M3.5 5H6.5A1 1 0 0 1 7.5 6V6A1 1 0 0 1 6.5 7H3.5A1 1 0 0 1 2.5 6V6A1 1 0 0 1 3.5 5Z",
        "fill": "#111111"
      },
      {
        "d": "M4.25 7H5.75V15H4.25Z",
        "fill": "#111111"
      },
      {
        "d": "M11.5 1L13 2.5L13 7.5L12.5 8L12.5 15L11 15L11 8L10.5 7.5L10.5 2.5Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "grocery": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"grocery pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#5B8DEF\"/><g transform=\"translate(6 6)\"><path d=\"M1 5L15 5L13.5 11L2.5 11Z\" fill=\"#111111\"/><path d=\"M2 12H14V13.5H2Z\" fill=\"#111111\"/><path d=\"M4 14H6V16H4Z\" fill=\"#111111\"/><path d=\"M10 14H12V16H10Z\" fill=\"#111111\"/><path d=\"M5 5L6.5 1.5L8 2L6.7 5Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#5B8DEF"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M1 5L15 5L13.5 11L2.5 11Z",
        "fill": "#111111"
      },
      {
        "d": "M2 12H14V13.5H2Z",
        "fill": "#111111"
      },
      {
        "d": "M4 14H6V16H4Z",
        "fill": "#111111"
      },
      {
        "d": "M10 14H12V16H10Z",
        "fill": "#111111"
      },
      {
        "d": "M5 5L6.5 1.5L8 2L6.7 5Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "gym": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"gym pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#A9A3EA\"/><g transform=\"translate(6 6)\"><path d=\"M1 7H15V9H1Z\" fill=\"#111111\"/><path d=\"M2 4H4.5V12H2Z\" fill=\"#111111\"/><path d=\"M11.5 4H14.0V12H11.5Z\" fill=\"#111111\"/><path d=\"M4.5 5.5H6.0V10.5H4.5Z\" fill=\"#111111\"/><path d=\"M10 5.5H11.5V10.5H10Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#A9A3EA"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M1 7H15V9H1Z",
        "fill": "#111111"
      },
      {
        "d": "M2 4H4.5V12H2Z",
        "fill": "#111111"
      },
      {
        "d": "M11.5 4H14.0V12H11.5Z",
        "fill": "#111111"
      },
      {
        "d": "M4.5 5.5H6.0V10.5H4.5Z",
        "fill": "#111111"
      },
      {
        "d": "M10 5.5H11.5V10.5H10Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "hero-pi": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"40\" height=\"50\" viewBox=\"0 0 40 50\" role=\"img\" aria-label=\"Listing\"><path d=\"M20 49C20 49 37 31 37 19.5 37 10 29.4 2.5 20 2.5S3 10 3 19.5C3 31 20 49 20 49Z\" fill=\"#FF5A4A\" stroke=\"#FFFFFF\" stroke-width=\"2.5\"/><g transform=\"translate(10 9)\"><path d=\"M3 5H17V7.5H15V15.5H12.5V7.5H7.5V15.5H5V7.5H3Z\" fill=\"#111111\"/></g></svg>",
    "width": 40,
    "height": 50,
    "outerCircles": [],
    "heroPath": {
      "d": "M20 49C20 49 37 31 37 19.5 37 10 29.4 2.5 20 2.5S3 10 3 19.5C3 31 20 49 20 49Z",
      "fill": "#FF5A4A",
      "stroke": "#FFFFFF",
      "strokeWidth": 2.5
    },
    "glyphOffset": [
      10,
      9
    ],
    "glyphPaths": [
      {
        "d": "M3 5H17V7.5H15V15.5H12.5V7.5H7.5V15.5H5V7.5H3Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "home": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"home pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#C9CDD3\"/><g transform=\"translate(6 6)\"><path d=\"M8 2L15 8H13V14.5H9.5V10H6.5V14.5H3V8H1Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#C9CDD3"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M8 2L15 8H13V14.5H9.5V10H6.5V14.5H3V8H1Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "laundry": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"laundry pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#C8A27E\"/><g transform=\"translate(6 6)\"><path d=\"M4.5 1H11.5A1.5 1.5 0 0 1 13 2.5V13.5A1.5 1.5 0 0 1 11.5 15H4.5A1.5 1.5 0 0 1 3 13.5V2.5A1.5 1.5 0 0 1 4.5 1ZM4.5 9.5A3.5 3.5 0 1 0 11.5 9.5A3.5 3.5 0 1 0 4.5 9.5ZM6 9.5A2 2 0 1 0 10 9.5A2 2 0 1 0 6 9.5ZM4.5 2.5H7.0V4.0H4.5Z\" fill=\"#111111\" fill-rule=\"evenodd\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#C8A27E"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M4.5 1H11.5A1.5 1.5 0 0 1 13 2.5V13.5A1.5 1.5 0 0 1 11.5 15H4.5A1.5 1.5 0 0 1 3 13.5V2.5A1.5 1.5 0 0 1 4.5 1ZM4.5 9.5A3.5 3.5 0 1 0 11.5 9.5A3.5 3.5 0 1 0 4.5 9.5ZM6 9.5A2 2 0 1 0 10 9.5A2 2 0 1 0 6 9.5ZM4.5 2.5H7.0V4.0H4.5Z",
        "fill": "#111111",
        "fillRule": "evenodd"
      }
    ],
    "glyphCircles": []
  },
  "park": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"park pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#2F7D3A\"/><g transform=\"translate(6 6)\"><path d=\"M3.5 6A4.5 4.5 0 1 0 12.5 6A4.5 4.5 0 1 0 3.5 6Z\" fill=\"#111111\"/><path d=\"M7 9.5H9V15.0H7Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#2F7D3A"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M3.5 6A4.5 4.5 0 1 0 12.5 6A4.5 4.5 0 1 0 3.5 6Z",
        "fill": "#111111"
      },
      {
        "d": "M7 9.5H9V15.0H7Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "pharmacy": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"pharmacy pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#F28FB0\"/><g transform=\"translate(6 6)\"><path d=\"M6 1L10 1L10 6L15 6L15 10L10 10L10 15L6 15L6 10L1 10L1 6L6 6Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#F28FB0"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M6 1L10 1L10 6L15 6L15 10L10 10L10 15L6 15L6 10L1 10L1 6L6 6Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "subway": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"subway pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#4FB3F0\"/><g transform=\"translate(6 6)\"><path d=\"M5.5 1H10.5A2.5 2.5 0 0 1 13 3.5V9.5A2.5 2.5 0 0 1 10.5 12H5.5A2.5 2.5 0 0 1 3 9.5V3.5A2.5 2.5 0 0 1 5.5 1ZM5 3H11V7H5ZM5 9H6.5V10.5H5ZM9.5 9H11.0V10.5H9.5Z\" fill=\"#111111\" fill-rule=\"evenodd\"/><path d=\"M4.5 12L6.5 12L5 15L3 15Z\" fill=\"#111111\"/><path d=\"M11.5 12L9.5 12L11 15L13 15Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#4FB3F0"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M5.5 1H10.5A2.5 2.5 0 0 1 13 3.5V9.5A2.5 2.5 0 0 1 10.5 12H5.5A2.5 2.5 0 0 1 3 9.5V3.5A2.5 2.5 0 0 1 5.5 1ZM5 3H11V7H5ZM5 9H6.5V10.5H5ZM9.5 9H11.0V10.5H9.5Z",
        "fill": "#111111",
        "fillRule": "evenodd"
      },
      {
        "d": "M4.5 12L6.5 12L5 15L3 15Z",
        "fill": "#111111"
      },
      {
        "d": "M11.5 12L9.5 12L11 15L13 15Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "transit-fallback": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"transit-fallback pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#4FB3F0\"/><g transform=\"translate(6 6)\"><path d=\"M5 2H11A2 2 0 0 1 13 4V10A2 2 0 0 1 11 12H5A2 2 0 0 1 3 10V4A2 2 0 0 1 5 2ZM5 4H11V7.5H5Z\" fill=\"#111111\" fill-rule=\"evenodd\"/><path d=\"M4.5 12H6.5V14H4.5Z\" fill=\"#111111\"/><path d=\"M9.5 12H11.5V14H9.5Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#4FB3F0"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M5 2H11A2 2 0 0 1 13 4V10A2 2 0 0 1 11 12H5A2 2 0 0 1 3 10V4A2 2 0 0 1 5 2ZM5 4H11V7.5H5Z",
        "fill": "#111111",
        "fillRule": "evenodd"
      },
      {
        "d": "M4.5 12H6.5V14H4.5Z",
        "fill": "#111111"
      },
      {
        "d": "M9.5 12H11.5V14H9.5Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  },
  "vet": {
    "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"28\" height=\"28\" viewBox=\"0 0 28 28\" role=\"img\" aria-label=\"vet pin\"><circle cx=\"14\" cy=\"14\" r=\"14\" fill=\"#FFFFFF\"/><circle cx=\"14\" cy=\"14\" r=\"12\" fill=\"#5F7A22\"/><g transform=\"translate(6 6)\"><path d=\"M2.0 5.5A1.5 1.5 0 1 0 5.0 5.5A1.5 1.5 0 1 0 2.0 5.5Z\" fill=\"#111111\"/><path d=\"M5.0 3.5A1.5 1.5 0 1 0 8.0 3.5A1.5 1.5 0 1 0 5.0 3.5Z\" fill=\"#111111\"/><path d=\"M8.0 3.5A1.5 1.5 0 1 0 11.0 3.5A1.5 1.5 0 1 0 8.0 3.5Z\" fill=\"#111111\"/><path d=\"M11.0 5.5A1.5 1.5 0 1 0 14.0 5.5A1.5 1.5 0 1 0 11.0 5.5Z\" fill=\"#111111\"/><path d=\"M8 6.5C10.5 6.5 13 8.5 13 10.8C13 12.6 11.6 13.3 10.5 12.8C9.4 12.3 8.8 12.2 8 12.2C7.2 12.2 6.6 12.3 5.5 12.8C4.4 13.3 3 12.6 3 10.8C3 8.5 5.5 6.5 8 6.5Z\" fill=\"#111111\"/></g></svg>",
    "width": 28,
    "height": 28,
    "outerCircles": [
      {
        "cx": 14,
        "cy": 14,
        "r": 14,
        "fill": "#FFFFFF"
      },
      {
        "cx": 14,
        "cy": 14,
        "r": 12,
        "fill": "#5F7A22"
      }
    ],
    "glyphOffset": [
      6,
      6
    ],
    "glyphPaths": [
      {
        "d": "M2.0 5.5A1.5 1.5 0 1 0 5.0 5.5A1.5 1.5 0 1 0 2.0 5.5Z",
        "fill": "#111111"
      },
      {
        "d": "M5.0 3.5A1.5 1.5 0 1 0 8.0 3.5A1.5 1.5 0 1 0 5.0 3.5Z",
        "fill": "#111111"
      },
      {
        "d": "M8.0 3.5A1.5 1.5 0 1 0 11.0 3.5A1.5 1.5 0 1 0 8.0 3.5Z",
        "fill": "#111111"
      },
      {
        "d": "M11.0 5.5A1.5 1.5 0 1 0 14.0 5.5A1.5 1.5 0 1 0 11.0 5.5Z",
        "fill": "#111111"
      },
      {
        "d": "M8 6.5C10.5 6.5 13 8.5 13 10.8C13 12.6 11.6 13.3 10.5 12.8C9.4 12.3 8.8 12.2 8 12.2C7.2 12.2 6.6 12.3 5.5 12.8C4.4 13.3 3 12.6 3 10.8C3 8.5 5.5 6.5 8 6.5Z",
        "fill": "#111111"
      }
    ],
    "glyphCircles": []
  }
};

export function getPinLabelColor(glyph: MapPinGlyphKey): string {
  return MAP_PIN_PALETTE[MAP_PIN_TIERS[glyph].group].labelColor;
}

export function getPinFillColor(glyph: MapPinGlyphKey): string {
  return MAP_PIN_PALETTE[MAP_PIN_TIERS[glyph].group].fill;
}

/** Map LocationMiniMap PlaceCategory keys to Designer's glyph keys. */
export function placeCategoryToGlyph(category: string): MapPinGlyphKey {
  switch (category) {
    case 'restaurants':
    case 'bars':
      return 'food';
    case 'cafes':
      return 'cafe';
    case 'groceries':
      return 'grocery';
    case 'laundry':
      return 'laundry';
    case 'parks':
      return 'park';
    case 'dogparks':
      return 'dogpark';
    case 'vets':
      return 'vet';
    case 'pharmacy':
      return 'pharmacy';
    case 'gym':
      return 'gym';
    default:
      return 'fallback';
  }
}

export const PLACES_SEARCH_PLACEHOLDER = 'Neighborhood, address, or filters like “under 2k”';
