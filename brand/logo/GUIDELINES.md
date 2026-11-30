# ARAL logo — usage guide

## The idea
The logo is the word **aral** in a custom geometric lowercase. The first **a** wears a graduation cap: *aral* means "lesson" or "study". The counter (the hole) of the second **a** holds a
**40% wedge**: a share of working time, which is what ARAL estimates. The wedge is the only accent; everything else is ink.

## Files (`brand/logo/`)
| Use | File |
|---|---|
| Primary logo (light backgrounds) | `final/aral-wordmark.svg` |
| Primary logo (dark backgrounds) | `final/aral-wordmark-reversed.svg` |
| One colour | `final/aral-wordmark-black.svg`, `final/aral-wordmark-white.svg` |
| Stacked (splash, cover, square spaces) | `final/aral-stacked.svg`, `final/aral-stacked-reversed.svg` |
| Symbol (the single **a**) | `final/aral-symbol.svg`, `-reversed`, `-black`, `-white`, `-mono-0e7c70` |
| Small-size symbol (under 32 px) | `final/aral-symbol-small.svg` (wedge fills the counter, no gap) |
| App icon / tile | `final/aral-app-icon.svg`, `final/aral-symbol-on-tile.svg` |
| Web icons | `web/` — favicon.ico, favicon.svg, PNGs, `site.webmanifest`, `head-snippet.html` |
| PNG exports | `png/` (1200 px, transparent) |
| Presentation | `presentation.html`, `slides/*.png` |

## Colour
| Name | HEX | RGB | CMYK (approx.) | Pantone (nearest, verify on swatch) | Use |
|---|---|---|---|---|---|
| Ink | `#0F0F10` | 15 15 16 | 0 0 0 94 | Black 6 C | Letters on light; tile background |
| Paper | `#EDEDED` | 237 237 237 | 0 0 0 7 | Cool Gray 1 C | Letters on dark |
| Teal | `#2FC4B2` | 47 196 178 | 76 0 9 23 | 3265 C | Wedge on dark (8.8:1 on Ink) |
| Deep teal | `#0E7C70` | 14 124 112 | 89 0 10 51 | 7716 C | Wedge on light (5.1:1 on white) |

Do not use the bright Teal on white: it has only 2.2:1 contrast. Use Deep teal there instead.
Teal matches the app's `--color-accent` and the `e1` exposure colour in the charts.

## Clear space and minimum size
- **Clear space:** keep a margin equal to the **diameter of the a's counter** (the white circle) on every side.
- **Minimum size:** wordmark 64 px / 15 mm wide; symbol 32 px; below 32 px, use `aral-symbol-small.svg` (16 px minimum).

## Type
The wordmark is drawn as outlines; it is not a font. For text beside it, use **Geist** (already used in the app;
SIL Open Font License), medium for headings and regular for body.

## Don't
- Change the share in the wedge, animate it as a real value, or put a different number in it. The logo is a sign, not a chart.
- Recolour the letters teal, or the wedge any colour other than Teal / Deep teal / the letter colour.
- Retype "aral" in a font, uppercase it, stretch it, add effects, shadows or outlines.
- Place the colour logo on busy photos or mid-tones; use the one-colour version instead.
- Use the stacked lockup and the wordmark together on the same surface.

## Handover notes
- Tested: 16/24/32/64 px, one colour, reversed, mirror/rotate (no unwanted readings found); SVG audit clean (paths only, no live text).
- Changes from the concept round: the counter fill became a pie wedge instead of a level line (no smile reading), and the first a now wears a graduation cap (base follows the curve of the bowl, whole cap tilted 8° to the left, tassel on the low side). The symbol (second a) has no cap.
- Open items: trademark search before public use; check Pantone matches with a physical swatch book; the generated
  PNGs in `png/` are square-canvas renders. Export wide PNGs from the SVGs if you need tight crops.
