// Prayer times from latitude and longitude (Muslim World League: Fajr 18, Isha 17, standard Asr).
// Calculated times, not an official timetable.
const R = Math.PI / 180;
const sin = (d) => Math.sin(d * R), cos = (d) => Math.cos(d * R), tan = (d) => Math.tan(d * R);
const acos = (x) => Math.acos(x) / R, asin = (x) => Math.asin(x) / R, atan2 = (y, x) => Math.atan2(y, x) / R;
const fix = (a, m) => a - m * Math.floor(a / m);

function julian(y, m, d) { // Julian day at 0h UT
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}
function sun(jd) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360);
  const q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * sin(g) + 0.020 * sin(2 * g), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = fix(atan2(cos(e) * sin(L), cos(L)), 360) / 15;
  return { decl: asin(sin(e) * sin(L)), eqt: q / 15 - RA > 12 ? q / 15 - RA - 24 : q / 15 - RA < -12 ? q / 15 - RA + 24 : q / 15 - RA };
}

export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const PRAYER_NAMES = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };

// Returns { fajr, dhuhr, asr, maghrib, isha } as Date (UTC instants) for the civil date 'YYYY-MM-DD', or null values where the sun never reaches the angle.
export function prayerTimes(date, lat, lng) {
  const [y, m, d] = date.split('-').map(Number);
  const jd0 = julian(y, m, d) - lng / 360;
  const base = Date.UTC(y, m - 1, d);
  const noonAt = (t) => 12 - sun(jd0 + t / 24).eqt - lng / 15;
  const ha = (alt, t) => { const s = sun(jd0 + t / 24); const c = (sin(alt) - sin(s.decl) * sin(lat)) / (cos(s.decl) * cos(lat)); return c < -1 || c > 1 ? NaN : acos(c) / 15; };
  const dhuhr = noonAt(12);
  const at = (alt, sign, guess) => { let t = guess; for (let i = 0; i < 3; i++) { const h = ha(alt, t); if (Number.isNaN(h)) return NaN; t = noonAt(t) + sign * h; } return t; };
  const decl = sun(jd0 + dhuhr / 24).decl;
  const asrAltitude = atan2(1, 1 + tan(Math.abs(lat - decl)));
  const out = {
    fajr: at(-18, -1, dhuhr - 6),
    dhuhr,
    asr: at(asrAltitude, 1, dhuhr + 3),
    maghrib: at(-0.833, 1, dhuhr + 6),
    isha: at(-17, 1, dhuhr + 7)
  };
  const res = {};
  for (const k of PRAYERS) res[k] = Number.isNaN(out[k]) ? null : new Date(base + Math.round(out[k] * 3600000));
  return res;
}
