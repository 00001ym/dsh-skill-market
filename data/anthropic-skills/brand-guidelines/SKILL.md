---
name: brand-guidelines
description: "Provides Anthropic's official brand colors and typography for projects that need to reflect Anthropic's visual identity. Use when the user asks for Anthropic's brand guidelines, brand colors, typography, or wants brand styling applied to a design or artifact."
license: Complete terms in LICENSE.txt
---

# Anthropic Brand Styling

> **DSH runtime note.** This skill comes from Anthropic's public skills repository and is redistributed with DSH-specific edits.
> DSH tool names are lowercase: `read`, `write`, `edit`, `glob`, `grep`, `pwsh`, `web_fetch`, `web_search`, `subagent`.
> Map Claude tool names in this document to the matching DSH tools. For a fresh-context delegation use `subagent`, not `subagent_fork`.
> Ask the user in plain text instead of `AskUserQuestion`. Paths such as `/mnt/skills/<skill>` mean this skill's folder;
> map `/mnt/user-data/...`, `/mnt/session/...` and other sandbox examples to the active workspace.
> Check that optional Python/Node packages are available before using a script; install only what the task needs.
> Never claim a script or test ran if it was not actually run.

## Overview

To access Anthropic's official brand identity and style resources, use this skill.

**Keywords**: branding, corporate identity, visual identity, post-processing, styling, brand colors, typography, Anthropic brand, visual formatting, visual design

## Brand Guidelines

### Colors

**Main Colors:**

- Dark: `#141413` - Primary text and dark backgrounds
- Light: `#faf9f5` - Light backgrounds and text on dark
- Mid Gray: `#b0aea5` - Secondary elements
- Light Gray: `#e8e6dc` - Subtle backgrounds

**Accent Colors:**

- Orange: `#d97757` - Primary accent
- Blue: `#6a9bcc` - Secondary accent
- Green: `#788c5d` - Tertiary accent

### Typography

- **Headings**: Poppins (with Arial fallback)
- **Body Text**: Lora (with Georgia fallback)
- **Note**: Fonts should be pre-installed in your environment for best results

## Features

### Smart Font Application

- Applies Poppins font to headings (24pt and larger)
- Applies Lora font to body text
- Automatically falls back to Arial/Georgia if custom fonts unavailable
- Preserves readability across all systems

### Text Styling

- Headings (24pt+): Poppins font
- Body text: Lora font
- Smart color selection based on background
- Preserves text hierarchy and formatting

### Shape and Accent Colors

- Non-text shapes use accent colors
- Cycles through orange, blue, and green accents
- Maintains visual interest while staying on-brand

## Technical Details

### Font Management

- Uses system-installed Poppins and Lora fonts when available
- Provides automatic fallback to Arial (headings) and Georgia (body)
- No font installation required - works with existing system fonts
- For best results, pre-install Poppins and Lora fonts in your environment

### Color Application

- Uses RGB color values for precise brand matching
- Applied via python-pptx's RGBColor class
- Maintains color fidelity across different systems
