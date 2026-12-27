---
name: responsive-check
description: Checks a page on phone, tablet and computer widths, in English and in French. Use after any change to the interface of the public site, the dashboard or the admin panel, before the commit.
---

# Responsive check

The public site, the dashboard and the admin panel must work on a phone, a tablet and a computer. Check every page you change in a real browser, in English and in French, at 320, 768 and 1280 px wide:

- The page never scrolls sideways. A wide table scrolls inside its own container.
- No text is cut or overlaps, and every menu, form and button stays visible and easy to tap.
- Write styles for the phone first, then add the `sm:`, `md:` and `lg:` variants.

Fix what breaks before you commit, and say which pages and widths you checked.

A page behind sign-in needs an account: use the `test-user` skill.
