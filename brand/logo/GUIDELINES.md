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
| Symbol (the single **a**) | `final/aral-symbol.svg`, `-reversed`, `-black`, `-white`, `-mono-c15f3c` |
| Small-size symbol (under 32 px) | `final/aral-symbol-small.svg` (wedge fills the counter, no gap) |
| App icon / tile | `final/aral-app-icon.svg`, `final/aral-symbol-on-tile.svg` |
| Web icons | `web/` — favicon.ico, favicon.svg, PNGs, `site.webmanifest`, `head-snippet.html` |
| PNG exports | `png/` (1200 px, transparent) |
| Presentation | `presentation.html`, `slides/*.png` |

## Colour
| Name | HEX | RGB | CMYK (approx.) | Pantone (nearest, verify on swatch) | Use |
|---|---|---|---|---|---|
| Ink | `#1F1E1D` | 31 30 29 | 0 3 6 88 | Black 7 C | Letters on light; tile background |
| Paper | `#FAF9F5` | 250 249 245 | 0 0 2 2 | 11-0602 TCX (Snow White) | Letters on dark; app background |
| Clay | `#D97757` | 217 119 87 | 0 45 60 15 | 7416 C | Wedge on dark (5.3:1 on Ink) |
| Deep clay | `#C15F3C` | 193 95 60 | 0 51 69 24 | 7585 C | Wedge on light (4.2:1 on white) |

Do not use the bright Clay on white for small marks: it has only 3.1:1 contrast. Use Deep clay there instead.
Clay matches the `e1` exposure colour in the charts. App text and buttons use a slightly darker `#AE5230`
so small text reaches 4.5:1 on the cream background.

## Clear space and minimum size
- **Clear space:** keep a margin equal to the **diameter of the a's counter** (the white circle) on every side.
- **Minimum size:** wordmark 64 px / 15 mm wide; symbol 32 px; below 32 px, use `aral-symbol-small.svg` (16 px minimum).

## Type
The wordmark is drawn as outlines; it is not a font. For text beside it, use **Geist** (already used in the app;
SIL Open Font License), medium for headings and regular for body.

## Don't
- Change the share in the wedge, animate it as a real value, or put a different number in it. The logo is a sign, not a chart.
- Recolour the letters clay, or the wedge any colour other than Clay / Deep clay / the letter colour.
- Retype "aral" in a font, uppercase it, stretch it, add effects, shadows or outlines.
- Place the colour logo on busy photos or mid-tones; use the one-colour version instead.
- Use the stacked lockup and the wordmark together on the same surface.

## Handover notes
- Tested: 16/24/32/64 px, one colour, reversed, mirror/rotate (no unwanted readings found); SVG audit clean (paths only, no live text).
- Changes from the concept round: the counter fill became a pie wedge instead of a level line (no smile reading), and the first a now wears a graduation cap (base follows the curve of the bowl, whole cap tilted 8° to the left, tassel on the low side). The symbol (second a) has no cap.
- Open items: trademark search before public use; check Pantone matches with a physical swatch book; the generated
  PNGs in `png/` are square-canvas renders. Export wide PNGs from the SVGs if you need tight crops.
