DESIGN.md — HeatWatch Ahmedabad

Concept: a municipal heat bulletin for people who must act on it. The map and day scrubber are the one memorable thing. Everything else is quiet and plain.

COLOURS (use only these)
Ink #22303A text | Paper #F2F4F3 page | River #C9D6DB borders, quiet panels | Slate #5E7079 secondary text
Risk scale (used ONLY for risk): Low #BFD8D2, Moderate #F2C75C, High #E07B39, Extreme #A4243B
Put these in tailwind.config as named colours: ink, paper, river, slate, risk-low, risk-moderate, risk-high, risk-extreme. No other colours.

TYPE
Headings and big scores: Bricolage Grotesque. Interface text: Public Sans. Advisory previews: Noto Sans Gujarati and Noto Sans Devanagari. Tabular numerals (font-variant-numeric: tabular-nums) on every number in tables and scores. Sentence case everywhere.

LAYOUT
Full-height map. Slim left nav rail with no card styling, just a 1px River right border. Ward sheet slides in from the right. Scrubber docked at the bottom of the map. Plain-text status line at top: "Forecast issued 6:00 am, covers Sat 28 Nov to Wed 2 Dec". Left-align everything. No centred hero sections.

HARD RULES
- No gradients, glass blur, glow, shadows heavier than none, or grids of identical rounded cards.
- One 6px border radius, on controls only (buttons, inputs). Panels and tables are square with 1px River rules.
- Dashboard = ruled table and large figures, not cards.
- Icons: Lucide only, one stroke width (1.75), no emoji.
- No tracked all-caps labels above headings. No "A · B · C" meta strings. No arrows added to button text.
- No scroll-in animations. Motion only answers a user action: ward colours fade 250ms on day change, ward sheet slides in on click.
- Copy is plain and specific: "12 wards at High or Extreme today", "Approve and send". Errors say what happened and what to do next.
- Level is always shown as text as well as colour.
- Visible keyboard focus (2px Ink outline, 2px offset). Readable on a projector.
- Basemap: CARTO Positron. Ward outline 1px River, selected ward 3px Ink, fill opacity 0.75.
- Dates look like "Sat 28 Nov". Ward ids are zero-padded strings "01" to "48".