---
name: styling
description: Apply Tracking Food's agreed mobile-first visual and interaction style to pages and forms.
---

# Tracking Food styling

Read AGENTS.md, the confirmed ticket and both canonical specifications. Issue
#33 defines the current visual style. Use the concrete components and semantic
tokens in `src/app/globals.css` and the Radix dialog primitive.

- Use one system sans-serif stack. Titles are 30–34 px on phones and 32–36 px on
  desktop. Use 15–16 px for content, 12–13 px for metadata and tabular figures
  for dates, times and ratings. Use 4/8/12/16/24/32 px spacing and 12–16 px
  surface radii. Use consistent outline icons.
- Use cool slate/graphite surfaces, distinct surface and control borders and
  closely related blue/indigo accents. Use the section accent for selected
  navigation, dates and direct actions. Scores, success and errors have separate
  semantic tokens and visible text. Avoid decorative labels and oversized heroes.
- Light, Dark and System follow the browser preference contract. Apply the saved
  override before paint and keep OS changes live in System. Verify WCAG 2.2 AA
  text/control contrast, 2 px offset focus rings and 16 px editable input text.
- Below 1024 px use the icon-only floating bottom navigation with four accessible
  destinations and current-page state. Put a separate 54 px contextual + beside
  it on entry pages. Keep profile, theme and sign-out in the header. The AI pilot
  action sits beside profile and opens its form directly. Leave room after the
  last row and respect safe-area insets.
- From 1024 px use the inset 240 px sidebar with icons and labels, account controls
  below and direct actions in the page heading. Both navigations use translucent
  tint and blur with a solid fallback. Higher contrast, reduced transparency and
  forced colors use a solid surface. Honor reduced motion.
- Keep a desktop table and compact mobile rows for journals. Preserve ratings and
  coverage, ingredients, notes, edit and keyboard-accessible expansion. Use the
  same week strip, date picker, Today/All dates and local filters across widths.
- Use the Radix dialog for title/description, focus trap/restore and Escape.
  Forms fill the visible viewport below 768 px and on short touch viewports.
  Put Close and Save in the mobile header, with initial focus on the title.
  Desktop uses a centered dialog up to 560 px with footer Save and initial focus
  on the name. Keep the body scrollable and the focused field visible above the
  keyboard. Preserve autocomplete, dirty protection and save feedback.
- Verify light/dark at 360/390/768/1440 px and touch landscape, with long synthetic
  text, empty states, keyboard, safe area, scrolling behind the island and solid
  fallback. Capture actual renders and identify browser emulation and device
  limitations in the PR.
