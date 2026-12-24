## Why

Contrast check of 40 screens at 390×844 and 1440×900 in both themes:

- In the dark theme the tabs and cards of the adjustment panel stay light and carry light text (contrast 1.1 to 1.9). Eight color variables are used but never defined, so the light fallback is always taken.
- Error messages and "Delete" have a contrast of 3.0 to 3.5 on dark surfaces. Several messages use fixed light colors.
- The log in page keeps its light background in the dark theme, and its title cannot be read.
- On the start pages the only way to change the theme is a click on the logo, which nothing indicates.
- As soon as the device changes its theme once, the application stores that theme and no longer follows the device.
- Settings can be opened from the project overview only, not from the library, archive or trash.

## What Changes

- Every color is defined for both themes, and text has a contrast of at least 4.5.
- Settings offer "System", "Light" and "Dark". "System" follows the device.
- The logo is no longer a hidden switch.
- Settings open from every start page.
- The browser bar has the color of the header.

## Impact

- Affected specs: appearance (new)
- Affected code: color variables, theme provider, header, settings
