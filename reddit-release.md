# Reddit Release Post

## Target: r/threejs
### Crosspost to: r/webgl, r/javascript, r/gamedev, r/proceduralgeneration

---

## Title

I built a procedurally generated driving world on the surface of a Rubik's cube

---

## Body

The premise sounds like a fever dream: a tiny car drives a road network that wraps across all six faces of a Rubik's cube, and the cube periodically performs actual Rubik's-style slice rotations that rearrange the world while you're watching.

That's Cube World. It runs entirely in the browser, no server, no install.

**Live demo:** https://paulrobello.github.io/cube-world/

**Source:** https://github.com/paulrobello/cube-world

---

### How the road generation works

The biggest technical challenge was building a road network that treats a cube surface as a connected traversable graph. Each face is a grid of tiles. Roads can exit one face and enter an adjacent face, but face-to-face transitions change the coordinate system — what's "forward" on one face becomes "left" on another depending on which edge you cross.

The path-finding algorithm encodes adjacency rules for all 24 possible face-edge combinations, so the road generator can snake across multiple faces and produce tile types (straight, turn, T-junction, crossroads) correctly oriented at every point including transitions.

---

### Slice rotations

This is where it gets weird. Periodically, the game performs a slice rotation — an entire row or column of tiles jumps to a different face. After a rotation, a tile that was on the top face might now be on a side face, rotated 90 degrees. The renderer has to reclassify tile orientations, building facing directions, and road entry/exit vectors. The car's position and heading also need adjusting if it was sitting on a tile that moved.

These rotations are instant — there's no animation of slices sliding. The world just shifts, and the car carries on from wherever it lands. If it lands on a non-road tile, it's a crash: a particle burst fires, the cube spins as a whole for a moment as a visual reset cue, and then the world regenerates from scratch.

---

### What's in the world

Scenery placement fills non-road tiles with randomized content: buildings, houses, schools, parks, farms, ponds with ducks, cemeteries, construction sites, golf courses, and a few others. Buildings orient themselves to face the nearest adjacent road. There's a day/night cycle with dynamic lighting, street lights, and glowing windows. Particle effects handle chimney smoke and fountain spray. Tiny people walk around.

Camera modes: follow, top-down, cinematic orbit, and a hood cam with an optional dangly air freshener.

---

### Stack

- Three.js r187
- TypeScript 7.0
- Vite 8
- GitHub Pages for hosting

The whole thing is client-side. No canvas 2D tricks — everything is Three.js geometry and materials.

---

Double-click the scene to regenerate a new world. Each generation is different.

Happy to answer questions about any of the technical bits.
