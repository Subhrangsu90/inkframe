# EditorLayout

The full editor on a desktop screen, built from the other components.

**Use it for** checking how bars, panels and the page fit together before building a screen.

- From top to bottom: `TitleBar`, `Toolbar`, then outline, page and side panel, then `StatusBar`.
- The page is the only bright surface. Bars and panels use `nib-panel`, the area around the page uses `nib-desk`.
- Close the outline by default under 1280px. Under 1024px the side panel covers the page instead of sitting beside it.
- Only Share uses the main button. Nothing else on this screen may.
