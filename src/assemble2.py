import base64, hashlib, json, os, re, sys
d = os.path.dirname(os.path.abspath(__file__))
r = lambda f: open(os.path.join(d, f), encoding='utf8').read()
json.loads(r('teams.json')); json.loads(r('calendar.json'))
head = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\nCSP_HERE\n<meta name="referrer" content="no-referrer">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>OVERTAKE 26 — Grand Prix Simulator</title>\n' + r('schema_comment.txt') + '\n'
parts = [head, r('p0_style.html'),
 '<script type="application/json" id="data-teams">\n' + r('teams.json') + '</script>\n',
 '<script type="application/json" id="data-calendar">\n' + r('calendar.json') + '</script>\n',
 "<script type=\"module\">\nimport * as THREE from 'three';\nimport { Sky } from 'three/addons/objects/Sky.js';\nimport { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';\n"]
parts.append("import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';\n")
parts.append("import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';\n")
parts.append("import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';\n")
for f in ['p1_core.js', 'p1a_guard.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p4a_pitdrive.js', 'p5_session.js', 'p6a_look.js', 'p6_render.js', 'p6h_body.js', 'p6i_cockpit.js', 'p6b_car.js', 'p6j_crew.js', 'p6k_garage.js', 'p6l_people.js', 'p6m_safetycar.js', 'p6c_ground.js', 'p6n_trees.js', 'p6d_side.js', 'p6e_weather.js', 'p6f_city.js', 'p6o_buildings.js', 'p6g_tv.js', 'p7_ui.js', 'p8_net.js', 'p9_menu.js']:
    parts.append(r(f) + '\n')
parts.append('</script>\n</body>\n</html>\n')
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(d, 'build.html')
page = ''.join(parts)
# Only our own two scripts (by fingerprint) and the two libraries may run; text that reaches the page can never become code.
own = ' '.join("'sha256-" + base64.b64encode(hashlib.sha256(s.encode('utf8')).digest()).decode() + "'" for s in re.findall(r'<script type="(?:importmap|module)">(.*?)</script>', page, re.S))
csp = '; '.join(["default-src 'none'", "script-src " + own + " blob: https://cdn.jsdelivr.net/npm/three@0.170.0/ https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js",
  "worker-src blob:", "style-src 'unsafe-inline' https://fonts.googleapis.com", "font-src https://fonts.gstatic.com", "img-src 'self' data: blob: https://dl.polyhaven.org",
  "connect-src 'self' https: wss: http://localhost:* ws://localhost:*",      # any https address: players may use their own PeerJS server
  "media-src blob: data:", "base-uri 'none'", "form-action 'none'", "object-src 'none'"])
assert page.count('CSP_HERE') == 1
page = page.replace('CSP_HERE', '<meta http-equiv="Content-Security-Policy" content="' + csp + '">')
open(out, 'w', encoding='utf8', newline='\n').write(page)
print('written', out, os.path.getsize(out), 'bytes')
