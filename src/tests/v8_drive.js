// Drivetrain state -> V8 voice parameters. The 2026 power unit revs to ~12.9k; the V8 sound is scaled to ~15.7k
// (deeper than the 18k scream of the 2006-13 cars) so shifts keep their real ratios. Upshifts cut the ignition for a few milliseconds and
// downshifts blip the throttle, like the real gearbox and engine maps.
const V8_RPM = 1.22;
function v8Drive(st, rpm, thr, gear, revLimit) {
  const o = { rpm: rpm * V8_RPM, load: thr, lim: rpm > revLimit - 80 && thr > 0.5 };
  if (st.gear !== undefined && gear !== st.gear && gear > 0 && st.gear > 0) {
    if (gear > st.gear) o.cut = 0.028;
    else if (thr < 0.5) o.blip = 0.07;
  }
  st.gear = gear; return o;
}
// AI cars run a simplified model with no gearbox: derive revs from road speed with an auto-box and hysteresis.
function v8AiRpm(st, v, thr, sp) {
  const k = 30 / Math.PI / (sp.R || 0.36), r = g => v * sp.gears[g] * k;
  let g = st.g || 1;
  while (g < 8 && r(g) > sp.upshift) g++;
  while (g > 1 && r(g - 1) < sp.upshift - 900) g--;
  st.g = g;
  return Math.max(r(g), thr > 0.1 && g === 1 ? 5200 + 4800 * thr : sp.idle);
}
if (typeof module !== 'undefined') module.exports = { V8_RPM, v8Drive, v8AiRpm };
