# Daily Silver visual direction

## North star

An isolated, moonlit pass on Mt. Silver that fills the whole window. The stage carries the drama; the interface floats over it, calm and legible.

## Stage

- WebGL2 draws the terrain, sky, aurora, weather, lit sprites, reflections and bloom. A 2D canvas path covers browsers without WebGL2.
- Crystal sprites stay pixel-sharp and are lit by the scene: moonlight, the active move's type colour and impact flashes. Highlights are compressed so bright moves keep their hue instead of clipping to white.
- Weather builds through four stages as Red's team falls: Stillness, Rising Wind, Whiteout and Last Light. Victory brings dawn, defeat brings the storm's aftermath.
- The camera frames the battle inside whatever space the controls leave free. Phones held upright, phones held sideways and wide screens each get their own formation.

## Interface

- One typeface, Saira, condensed and heavy for titles. Navy glass surfaces, one gold accent for the main action, type colours only where they carry meaning.
- Moves are the largest controls in battle and show type, category, power, PP and matchup. Details sit behind the info button.
- Type advantage and estimated damage are always shown separately, with estimates as ranges.
- Controls are at least 43px tall and layouts hold down to 320px wide.

## Motion

- Each action runs as anticipation, release, contact and resolution from one cancellable timeline. Impacts are specific to the move's type.
- The player is never made to wait: input queues during a turn, holding fast-forwards, and skipping settles to the true battle state.
- Misses, immunity and protection never show an impact. Healing never looks like damage.
- Reduced motion, visual intensity, high contrast and speed are separate settings.

## Audio

Original synthesis only. Music layers follow the encounter without restarting, impacts differ by category and type, and interface sounds stay quiet enough not to duck the music.
