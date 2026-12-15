# Liquid glass: how to use it

`liquid-glass.js` is one self-contained file with no libraries. It draws an area's background on a
WebGL2 canvas and refracts it through every element marked `data-glass`.

## On the Regent site (plain HTML/CSS)

Already wired in on branch `claude/project-thread-9k83yz` (PR 5):

- **Home hero:** the two route cards and the live console are glass over the drafting-table photo.
- **Footer:** the panel is glass over the London skyline, on every page.
- **Header and expertise tabs:** these use CSS frosted glass. They float over page text, which a
  canvas cannot see, so WebGL refraction is not possible there.

## Add it to any other area

1. Load the script before your own code.

   ```html
   <script src="/assets/liquid-glass.js" defer></script>
   ```

2. Mark the glass elements, and give them a CSS frosted style as the fallback.

   ```html
   <section class="my-area">
     <div class="card" data-glass>…</div>
   </section>
   ```

   ```css
   [data-glass]{background:rgba(255,255,255,.08);backdrop-filter:blur(18px) saturate(1.6);box-shadow:inset 0 1px 0 rgba(255,255,255,.22)}
   .lg-area{position:relative;isolation:isolate}
   .lg-canvas{position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none}
   .lg-live [data-glass]{background:transparent;backdrop-filter:none;box-shadow:none}
   .lg-live{background-image:none} /* the canvas now draws the background */
   ```

3. Start it once the page has loaded.

   ```js
   const glass = LiquidGlass(document.querySelector('.my-area'), {
     background: { image: 'assets/photo.webp', position: [0.5, 0.5] }, // or omit image for an animated glow
     tint: 0.4,                                                          // darkens the glass so text stays readable
   });
   glass.set({ bend: 1.2 }); // change options live
   glass.refresh();          // after you change the layout yourself
   glass.destroy();          // removes the canvas and all listeners
   ```

## Options and defaults

| Option | Default | What it does |
|---|---|---|
| `rimWidth` | 38 | Width of the curved edge, in px |
| `bend` | 1.4 | How far the edge bends the background |
| `dispersion` | 0.22 | Rainbow split of red and blue at the edge |
| `zoom` | 1.06 | Magnification in the middle |
| `highlight` | 0.9 | Edge highlight that follows the pointer |
| `tint` | 0 | Mix toward the base colour, for text contrast |
| `shadow` | 0.28 | Soft shadow under each shape |
| `maxDpr` | 1.5 | Pixel-ratio cap |
| `allowSoftware` | false | Run even when the browser has no GPU |
| `background` | glow | `{ color, image, left, fade, opacity, position, glow }` |

## Built-in safeguards

- Up to 12 glass shapes per area.
- The script renders only while the area is on screen and the tab is visible.
- With an image background, it skips frames when nothing moved.
- With reduced motion turned on, the background stays still.
- With reduced transparency turned on, the Regent site does not start the glass.
- Without WebGL2, or on a computer with no graphics card, the CSS frosted glass stays in place.

## In a component framework

Start the glass when the component mounts, and call `destroy()` when it unmounts. In React:

```js
useEffect(() => { const g = LiquidGlass(ref.current, opts); return () => g.destroy(); }, []);
```
