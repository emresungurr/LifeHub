# LifeHub design system

LifeHub uses the visual language of a personal organizer. Warm off-white and charcoal surfaces support the same hierarchy. Cobalt marks navigation and chart emphasis, while a mint-tinted reminder panel distinguishes the agenda. Use module colors to orient the user, with clear text labels for every module and status. Keep the same interaction patterns across Study, Finance and Vault.

## Typography

Use `system-ui, -apple-system, "Segoe UI", sans-serif`. Use native glyphs with Turkish character coverage and no downloaded fonts. Use tabular numerals for credits, amounts and other comparisons. Align numeric table cells to the end of the text direction.

| Role | Size | Line height | Weight |
| --- | ---: | ---: | ---: |
| Home title | 2.375–3.5rem | 1.075 | 690 |
| Page title | 1.875rem | 1.2 | 650 |
| Section title | 1.375rem | 1.3 | 650 |
| Item title | 1.0625rem | 1.45 | 600 |
| Body and controls | 1rem | 1.55 | 400–600 |
| Supporting text | 0.875rem | 1.5 | 400–600 |

Use the document's natural heading hierarchy. In reading views, keep long lines near 65 characters and let labels and buttons wrap. Preserve the browser's base font size and follow user zoom settings.

## Color and themes

Set `color-scheme` for native controls. Default to the system preference and store the user's explicit override in IndexedDB. Use the theme's background, surface or raised surface behind text and module/status accents. Use the action text color over the action fill.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `background` | `#F7F4EE` | `#161719` | Page background |
| `surface` | `#FFFDF9` | `#1F2126` | Primary panels |
| `surface-raised` | `#EFEDE7` | `#292C33` | Secondary panels and selection backgrounds |
| `text` | `#191C21` | `#F5F4F2` | Main text |
| `text-muted` | `#525660` | `#BDC1CC` | Secondary text |
| `border` | `#77777E` | `#818693` | Control and panel boundaries |
| `action` | `#2548CA` | `#AABAFF` | Primary button fill and underlined links |
| `action-text` | `#FFFDF9` | `#151C39` | Primary button text |
| `focus` | `#2548CA` | `#B3C3FF` | Outline with a surface-colored offset |
| `study` | `#57358D` | `#CBB2FF` | Study label or icon |
| `finance` | `#08634D` | `#81DCC0` | Finance label or icon |
| `vault` | `#8A440B` | `#FFC382` | Vault label or icon |
| `success` | `#16643B` | `#92D9AA` | Success indicator |
| `warning` | `#795000` | `#F3C96C` | Warning indicator |
| `danger` | `#9F3035` | `#FFA2A4` | Error indicator and destructive action text |

Use `selection-fill` (`#2548CA` in light, `#405DE0` in dark) with white text for the navigation selection and today’s highlight. Home panels use a 1.125rem radius and low-contrast dividers. Keep interactive boundaries and focus outlines distinct.

Target WCAG 2.2 AA. Use at least 4.5:1 for normal text and 3:1 for large text, relevant control boundaries, and focus indicators against adjacent colors. Pair error, active, overdue and success colors with readable text or another visual cue. Check rendered states including hover, pressed, focus and forced colors. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

## Spacing and responsive layout

- Use a four-pixel base with tokens `0.25rem`, `0.5rem`, `0.75rem`, `1rem`, `1.5rem`, `2rem` and `3rem`. Use `0.375rem` radius for controls and `0.75rem` for panels. Prefer visible edges and clear spacing over heavy shadows.
- Below `48rem`, use a single column with `1rem` page gutters and a labeled top navigation that wraps or expands on demand. Keep actions reachable without overlapping content or safe areas. From `48rem` through `69.99rem`, allow two columns when content fits. At `70rem` and above, position a left navigation beside flexible content with a `76rem` maximum content region and wider gutters.
- Home pairs a wide Finance chart with a narrower reminder agenda above the module summaries. Stack Finance and reminders when the viewport is below 63rem. Retain compact summary pairs where space allows and wrap translated labels. The desktop navigation can collapse to a 4.75rem rail.
- Verify single-column reflow at 320 CSS pixels, 200% text zoom, and keyboard focus visibility at narrow widths. Let long URLs and labels wrap and locally scroll tables when their row/column relationships need to be preserved. Keep headers and cells semantically associated.
- Aim for 44 by 44 CSS pixel touch targets for common controls. Use responsive layouts driven by content fit, especially with Turkish strings expanded and larger text enabled.

## Component behavior

| Component | Design and interaction |
| --- | --- |
| App shell and navigation | Use a skip link, header, labeled `nav` and one main landmark. Set the current route with `aria-current`. Keep accessible names and pointer labels on collapsed links. Expose the mobile menu’s expanded state and return focus to its toggle on Escape. On route changes, update the document title and move focus to the new view heading for keyboard navigation. |
| Buttons and links | Use a button for actions and a link for navigation. Give primary actions a filled style and supporting actions an outlined or text style. Retain a visible focus outline with `:focus-visible`. Name every icon-only action. |
| Home chart and agenda | Plot only recorded expenses in the ledger currency. Label each month and exact amount, support hover, focus and tap, and allow Escape to dismiss a tooltip. Show the selected range and use a text empty state without recorded expenses. The agenda marks today and dates with reminders and links to source records. |
| Lists and tables | Use lists for records individually actionable on mobile, tables for comparisons, and real header cells for tabular data. Place row actions near their record and keep their accessible names unambiguous. |
| Calendar and Tasks | Use a seven-column month grid, dated agenda headings and text status labels. Mark the selected date and today separately. Use real buttons for month and date selection. Provide the agenda as a list alternative to the compact grid on narrow screens. |
| Module visuals | Use the module accent for trend bars, rings and selected controls. Pair each visualization with the exact value or a readable count. Mark calendar event types with labeled colors and keep dates operable with arrow keys. Task completion motion follows a successful write. |
| Quick search | Use a modal with a labeled combobox, active list option and arrow-key navigation. Keep a path to full search and restore focus on dismissal. Show localized page shortcuts even before data loads. |
| Workspace links | Show local results and reminders as labeled record links. Put the module or status in supporting text. Focus the destination record after explicit navigation and retain the source view when a record disappears. |
| Forms | Use visible labels and group related inputs. Associate hints and errors with fields. Keep entered values after failed validation and focus the error summary or first invalid field on submit. |
| Dialogs | Use native `dialog` for confirmations such as replacing all data. Give it an accessible name, set initial focus deliberately, support Escape and restore focus to the trigger on close. Place initial focus on the safe action for destructive choices. |
| Empty and error states | Explain the current state and give an available next action. Distinguish an empty list, loading, an unavailable database and a successful save. Announce meaningful status using a polite live region and use urgent announcements for failures requiring immediate action. |
| Preferences | Use native controls for language and System, Light and Dark. Update the document language when switching locale. Label storage and backup actions with the operation they perform and show the scope of restore before confirmation. |

Keep animation short and optional. Honor `prefers-reduced-motion` by removing nonessential transitions and retain a usable forced-colors mode. Check English and Turkish copy for wrapping and locale-specific casing and formatting. Store translated messages as complete phrases with placeholders.
