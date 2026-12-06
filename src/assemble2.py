import json, os, sys
d = os.path.dirname(os.path.abspath(__file__))
r = lambda f: open(os.path.join(d, f), encoding='utf8').read()
json.loads(r('teams.json')); json.loads(r('calendar.json'))
head = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>OVERTAKE 26 — Grand Prix Simulator</title>\n' + r('schema_comment.txt') + '\n'
parts = [head, r('p0_style.html'),
 '<script type="application/json" id="data-teams">\n' + r('teams.json') + '</script>\n',
 '<script type="application/json" id="data-calendar">\n' + r('calendar.json') + '</script>\n',
 "<script type=\"module\">\nimport * as THREE from 'three';\nimport { Sky } from 'three/addons/objects/Sky.js';\nimport { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';\nimport { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';\nimport { RenderPass } from 'three/addons/postprocessing/RenderPass.js';\nimport { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';\nimport { OutputPass } from 'three/addons/postprocessing/OutputPass.js';\n"]
parts.append("import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';\n")
parts.append("import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';\nimport { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';\n")
parts.append("import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';\n")
parts.append("import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';\nimport { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';\nimport { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';\n")
for f in ['p1_core.js', 'p2_track.js', 'p3_physics.js', 'p4_ai.js', 'p5_session.js', 'p6_render.js', 'p7_ui.js', 'p8_net.js', 'p9_menu.js']:
    parts.append(r(f) + '\n')
parts.append('</script>\n</body>\n</html>\n')
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(d, 'build.html')
open(out, 'w', encoding='utf8', newline='\n').write(''.join(parts))
print('written', out, os.path.getsize(out), 'bytes')
