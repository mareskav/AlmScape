// The pletna boats of Lake Bled: flat wooden boats under a coloured awning, rowed by one who stands at the stern.
// Where they row is given in the view's file as points of the picture, [across, up] from its lower left corner.

const PICTURE = 1.6;        // width / height of the pictures, as in shader.js

export const MOST_BOATS = 4;

const clamp = value => Math.min(Math.max(value, 0), 1);
const smoothstep = (from, to, value) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** The point of the lake seen at a point of the picture, in metres to the right of and ahead of the camera. */
export function onLake([u, v], { horizon, fov, height, lake }) {
  const across = 2 * Math.tan((fov * Math.PI) / 360);
  const ahead = ((height - lake) * PICTURE) / (across * (horizon - v));
  return [(u - 0.5) * across * ahead, ahead];
}

/** How much the boats are out, 0..1: by day, unless the weather keeps them at home or the lake is ice. */
export const out = ({ sunAltitude, rain, snow, storm = 0, wind, frozen }) => smoothstep(-4, 1, sunAltitude)
  * smoothstep(0.55, 0.3, rain) * smoothstep(0.4, 0.15, snow) * smoothstep(0.6, 0.3, storm)
  * smoothstep(32, 22, wind) * smoothstep(0.15, 0.02, frozen);

const REST = 40;    // seconds at either end of a crossing

/** Where every boat of the view is after so many seconds: {x, y, fx, fy, stroke, way}; fx, fy is where the bow points
 *  and way, 0..1, how fast it goes. */
export function boatsAt(time, camera) {
  return (camera.boats ?? []).slice(0, MOST_BOATS).map(({ from, to, speed, start = 0 }) => {
    const a = onLake(from, camera), b = onLake(to, camera);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const row = length / speed, leg = row + REST;
    const t = (time + start * 2 * leg) % (2 * leg);
    const back = t >= leg;
    const since = t % leg;
    // It gathers way and loses it again, and lies still while its passengers are ashore.
    const done = smoothstep(0, 1, clamp(since / row)) * 0.4 + clamp(since / row) * 0.6;
    const along = back ? 1 - done : done;
    // While it lies it turns round for the way back, on the side of the camera.
    const turn = Math.PI * smoothstep(row + 8, leg - 4, since);
    const heading = Math.atan2(b[1] - a[1], b[0] - a[0]) + (back ? Math.PI : 0) + turn;
    const way = since < row ? smoothstep(0, 12, since) * smoothstep(0, 12, row - since) : 0;
    return {
      x: a[0] + (b[0] - a[0]) * along,
      y: a[1] + (b[1] - a[1]) * along,
      fx: Math.cos(heading),
      fy: Math.sin(heading),
      stroke: (time / 3.2 + start) % 1,
      way,
    };
  });
}
