# Banner artwork

Active asset: [rainbow-unicorns.png](rainbow-unicorns.png). The README banner shows two laptops exchanging notes carried by unicorns across a rainbow. It is decorative branding, not a technical security diagram.

Edited with the built-in image generation tool from the previous banner. The source PNG is intentionally excluded from the npm tarball. The previous asset remains recoverable through Git history.

## Final edit prompt

> Use case: precise-object-edit. Asset type: wide GitHub README banner. Input image 1 is the edit target. Change only the right-hand receiving device group: replace the smiling server tower and adjacent paper stack with a friendly open laptop, facing inward toward the left laptop, with an unmistakable screen and keyboard, resting on the same cloud. Its screen may show a happy face and a few simple note lines, without readable text. This must show laptop-to-laptop delivery: no server towers, racks, desktop towers or server hardware anywhere. Preserve the left laptop, all five varied unicorns and their poses/colors/paper notes, the broad rainbow bridge, clouds, sparkles, warm cream background, hand-drawn illustration style, overall wide 3:1 composition, and the exact existing title lettering "Stream of Trust". Do not add any labels, logos or words. Keep everything outside the right device group as close to the original as possible.

Visually checked: two open laptops, five unicorns, the original project title, rainbow and clouds; no tower or rack hardware.

## Inbox favicon

The favicon is a small code-native SVG in `src/http.js`, served at `/favicon.svg`. A rainbow and smiling cloud sit on a dark rounded tile for contrast in light and dark browser tabs. It contains only fixed vector shapes and a title; no scripts, embedded images or external resources. No image generator or additional runtime dependency is used for this icon.
