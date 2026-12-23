## Decisions
- **The computer searches, the assistant judges.** A model cannot find 30 values by looking. The look is measured (tones, tints of grays, color families, grain, corners), and a search renders with Chroma Lab until the measurements are closest. Then the assistant compares the pictures and corrects.
- **Grays count most.** Otherwise the search tints gray areas to reach the amount of color of the example.
- **Narrow limits for saturation, single colors and curves.** Photos have 8 bits per channel; more gives rings in skies.
- **Photographers are data, not memory of the model.** Facts have sources. The values of the looks are an interpretation by this project and say so.
- **Pictures are copies.** They are re-encoded without metadata, up to 1,600 pixels, never enter the library and go with "New chat".

## Limits
Motif, light, focus and depth of field cannot be transferred. Color tables (LUT) of Chroma Lab are not available in Arciva yet.
