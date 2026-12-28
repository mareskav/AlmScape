// Low-precision positions of the Sun and Moon (Astronomical Almanac approximations).
// Good to a fraction of a degree, which is plenty for a picture.

const RAD = Math.PI / 180;

const daysSinceJ2000 = date => date.getTime() / 86400000 - 10957.5;

function equatorial(lambda, beta, d) {
  const e = (23.439 - 0.0000004 * d) * RAD;
  return {
    ra: Math.atan2(Math.sin(lambda) * Math.cos(e) - Math.tan(beta) * Math.sin(e), Math.cos(lambda)),
    dec: Math.asin(Math.sin(beta) * Math.cos(e) + Math.cos(beta) * Math.sin(e) * Math.sin(lambda)),
  };
}

function sunEcliptic(d) {
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  return (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
}

function moonEcliptic(d) {
  const l = (218.316 + 13.176396 * d) * RAD;
  const m = (134.963 + 13.064993 * d) * RAD;
  const f = (93.272 + 13.229350 * d) * RAD;
  return { lambda: l + 6.289 * RAD * Math.sin(m), beta: 5.128 * RAD * Math.sin(f) };
}

// Altitude above the horizon and azimuth clockwise from north, in degrees.
function horizontal({ ra, dec }, d, latitude, longitude) {
  const hourAngle = (280.46061837 + 360.98564736629 * d + longitude) * RAD - ra;
  const phi = latitude * RAD;
  const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(hourAngle));
  const azimuth = Math.atan2(Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  return { altitude: altitude / RAD, azimuth: (azimuth / RAD + 540) % 360 };
}

const product = (a, b) => a.map(row => b[0].map((_, column) => row.reduce((sum, value, i) => sum + value * b[i][column], 0)));

// Rows of matrices for unit vectors to the stars, equatorial J2000: x to the equinox, z to the pole.

/** Turns J2000 coordinates to those of the date, about half a degree for our time (IAU 1976, linear part). */
export function precession(d) {
  const [zeta, z, theta] = [2306.2181, 2306.2181, 2004.3109].map(rate => (rate * d / 36525 / 3600) * RAD);
  const turn = angle => [[Math.cos(angle), -Math.sin(angle), 0], [Math.sin(angle), Math.cos(angle), 0], [0, 0, 1]];
  const tilt = [[Math.cos(theta), 0, -Math.sin(theta)], [0, 1, 0], [Math.sin(theta), 0, Math.cos(theta)]];
  return product(turn(z), product(tilt, turn(zeta)));
}

/** From equatorial coordinates of the date to east, north and up. */
export function horizon(d, latitude, longitude) {
  const sidereal = (280.46061837 + 360.98564736629 * d + longitude) * RAD;
  const [s, c, sinPhi, cosPhi] = [Math.sin(sidereal), Math.cos(sidereal), Math.sin(latitude * RAD), Math.cos(latitude * RAD)];
  return [[-s, c, 0], [-sinPhi * c, -sinPhi * s, cosPhi], [cosPhi * c, cosPhi * s, sinPhi]];
}

export function starMatrix(date, latitude, longitude) {
  const d = daysSinceJ2000(date);
  return product(horizon(d, latitude, longitude), precession(d));
}

// J2000 to galactic coordinates: x to the centre of the Milky Way, z to its north pole.
const GALACTIC = [
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.4448296300, 0.7469822445],
  [-0.8676661490, -0.1980763734, 0.4559837762],
];

/** From east, north and up to galactic coordinates. The inverse of a rotation is its transpose. */
export const galacticMatrix = stars => product(GALACTIC, stars[0].map((_, i) => stars.map(row => row[i])));

export function sunPosition(date, latitude, longitude) {
  const d = daysSinceJ2000(date);
  return horizontal(equatorial(sunEcliptic(d), 0, d), d, latitude, longitude);
}

export function moonPosition(date, latitude, longitude) {
  const d = daysSinceJ2000(date);
  const moon = moonEcliptic(d);
  return horizontal(equatorial(moon.lambda, moon.beta, d), d, latitude, longitude);
}

// Lit fraction of the Moon's disc: 0 at new moon, 1 at full moon.
export function moonIllumination(date) {
  const d = daysSinceJ2000(date);
  const moon = moonEcliptic(d);
  const elongation = Math.acos(Math.cos(moon.beta) * Math.cos(moon.lambda - sunEcliptic(d)));
  return (1 - Math.cos(elongation)) / 2;
}
