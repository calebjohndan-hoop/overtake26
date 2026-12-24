# Makes the wall pictures of the city buildings (assets/city). Only needed to change them; the game ships the results.
#   1. get stable-diffusion.cpp (MIT), Z-Image-Turbo (Apache 2.0) and its text model Qwen3-4B, and start the server:
#      sd-server --diffusion-model z_image_turbo-Q4_0.gguf --vae vae.safetensors --llm Qwen3-4B-Q4_K_M.gguf --circular --steps 8 --cfg-scale 1
#   2. python make_walls.py ask <folder> [name[:seed] ...]     draws the pictures, a minute or more each on a 6 GB card
#   3. python make_walls.py cut <folder>                       cuts them into even windows and writes walls.jpg + walls_m.jpg
import base64, json, os, sys, time, urllib.request
F = "Orthographic straight-on architectural photograph of a repeating building facade filling the whole frame edge to edge, perfectly frontal, no perspective, no sky, no ground, no street, no people, no text, no signs. Even soft overcast daylight, no strong shadows, sharp focus, realistic photo, highly detailed. "
S = "Orthographic straight-on photograph of the ground floor of a city street, a row of shopfronts filling the whole frame from pavement line to the ledge above, perfectly frontal, no perspective, no sky, no road, no people, no cars, blank signs without any text or letters. Realistic photo, highly detailed. "
P = {
 'glassblue': (F+"Modern skyscraper glass curtain wall, regular grid of 4 columns and 4 floors of large blue-grey reflective glass panels, thin aluminium mullions, slim opaque spandrel band at each floor.", 'xy'),
 'glassbronze': (F+"Luxury hotel tower curtain wall, regular grid of 4 columns and 4 floors of bronze gold tinted reflective glass panels with thin dark bronze mullions and slim spandrel bands.", 'xy'),
 'glassfins': (F+"Contemporary office tower, 4 floors, floor-to-ceiling dark glass with slender white vertical metal fins at regular spacing and white floor slab edges.", 'xy'),
 'office': (F+"White precast concrete office building, 4 floors, regular grid of 4 columns of deep set rectangular windows with dark glass, clean pale concrete frames with weathering.", 'xy'),
 'condo': (F+"Modern white apartment tower, 4 floors, each floor with a full width balcony with clear glass railing in front of large sliding glass doors, white slab edges, regular repeating.", 'xy'),
 'hdb': (F+"Tropical residential apartment block, 4 floors, cream and white painted walls, regular grid of 4 columns of aluminium framed windows, air conditioner units on ledges, light grey stripes.", 'xy'),
 'riviera': (F+"French Riviera apartment house in Monaco, pale cream yellow stucco wall, 3 floors, regular grid of 4 columns of tall french windows with open blue-grey wooden louvered shutters and small black wrought iron balconettes.", 'xy'),
 'rivierapink': (F+"Mediterranean apartment house in Menton, faded salmon pink stucco wall, 3 floors, regular grid of 4 columns of tall windows with open green wooden louvered shutters and white stone window surrounds.", 'xy'),
 'belle': (F+"Belle Epoque grand hotel facade, white and pale cream carved stone, 3 floors, regular grid of 4 columns of tall windows with ornate pediments, stone balustrade balconies, pilasters and cornices.", 'xy'),
 'sandstone': (F+"Nineteenth century oil baron mansion in Baku, honey coloured carved limestone, 3 floors, regular grid of 4 columns of tall arched windows with carved ornament, pilasters and cornices.", 'xy'),
 'brick': (F+"Madrid residential apartment building, warm red brown brick, 4 floors, regular grid of 4 columns of windows with white roller blinds partly lowered and narrow balconies with dark metal railings.", 'xy'),
 'deco': (F+"Miami Beach style white stucco hotel, 3 floors, regular grid of 4 columns of wide windows with pastel turquoise trim, horizontal eyebrow ledges above the windows, smooth white walls.", 'xy'),
 'jeddah': (F+"Modern Saudi residential building, white and sand coloured plaster and pale stone cladding, 3 floors, regular grid of 4 columns of narrow windows with geometric patterned brown wooden mashrabiya screens.", 'xy'),
 'shopglass': (S+"Modern luxury boutiques with tall floor-to-ceiling glass display windows, warm interior lighting, dark metal frames, blank fascia band above, 4 bays.", 'x'),
 'shoparcade': (S+"Elegant pale stone arcade with 4 round arches, cafes and boutiques behind glass inside the arches, warm interior lighting, canvas awnings.", 'x'),
 'lobby': (S+"Modern hotel and office tower lobby, full height clear glass wall with polished stone columns between 4 bays, warm lit interior with plants, slim metal canopy band above.", 'x'),
}
# where to cut: x lines between the windows, (top, bottom) of each floor, both in pixels of the picture (over the edge wraps
# round), then the panes inside one window cell as (left, top, right, bottom) shares of it: one list for all floors, or one list per floor
CUT = {
 'riviera': ([-9, 215, 438, 668, 893], [(208, 395), (395, 590), (705, 890)], [(.38, .2, .65, .82)]),
 'belle': ([385, 528, 670, 812, 955], [(240, 395), (395, 585), (585, 765)], [[(.31, .21, .67, .68)], [(.31, .32, .67, .79)], [(.31, .22, .67, .67)]]),
 'glassbronze': ([608, 740, 872, 1010, 1148], [(202, 394), (394, 580), (580, 775), (775, 985)], [(.1, .05, .9, .95)]),
 'sandstone': ([234, 437, 640, 845, 1052], [(40, 385), (385, 730), (730, 1040)], [[(.25, .29, .77, .855)], [(.25, .29, .77, .855)], [(.25, .3, .77, .8)]]),
 'condo': ([194, 443, 690, 942, 1218], [(38, 207), (207, 376), (376, 547), (547, 720)], [(.17, .42, .95, .93)]),
 'office': ([97, 243, 390, 537, 685], [(30, 200), (200, 370), (370, 540), (540, 712)], [(.17, .24, .85, .8)]),
 'brick': ([-12, 226, 485], [(285, 445), (447, 616), (622, 796), (805, 980)], [(.155, .48, .4, .78), (.625, .48, .865, .78)]),
 'glassfins': ([36, 146, 255, 363, 471], [(40, 211), (211, 382), (382, 555), (555, 727)], [(.02, .15, .98, .93)]),
 'rivierapink': ([-14, 207, 430, 658, 892], [(147, 404), (404, 664), (664, 925)], [(.345, .25, .66, .79)]),
 'hdb': ([414, 692, 961, 1237], [(43, 210), (210, 381), (381, 556), (556, 729)], [(.08, .26, .91, .62)]),
 'deco': ([170, 425, 680, 937, 1194], [(200, 370), (370, 541), (541, 715), (715, 889)], [(.2, .25, .81, .77)]),
 'shoparcade': ([-3, 205, 395, 588, 810], [(58, 335)], [(.17, .24, .86, .78)]),
 'shopglass': ([8, 257, 512, 770, 1032], [(22, 512)], [(.08, .24, .935, .967)]),
 'jeddah': ([240, 386, 529, 682], [(198, 366), (366, 540), (540, 712), (712, 884)], [(.61, .4, .79, .69)]),
 'lobby': ([172, 410, 650, 949, 1196], [(43, 326)], [(.115, .2, .91, .82)]),
 'glassblue': ([250, 455, 763, 988, 1274], [(30, 222), (222, 398), (398, 562), (562, 732)], [(.03, .2, .97, .95)]),
}
ORDER = ['glassblue', 'glassbronze', 'glassfins', 'office', 'condo', 'hdb', 'riviera', 'rivierapink', 'belle', 'sandstone', 'brick', 'deco', 'jeddah', 'shopglass', 'shoparcade', 'lobby']   # as WALLS in p6o_buildings.js
S = 768

def ask(folder, names):
    for a in names or P:
        n, _, sd = a.partition(':'); p, t = P[n]; f = os.path.join(folder, n + '.png'); t0 = time.time()
        if os.path.exists(f) and not sd: continue
        b = json.dumps(dict(prompt=p, width=1024, height=1024 if t == 'xy' else 512, steps=8, cfg_scale=1.0, seed=int(sd or 1))).encode()
        r = json.load(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8368/sdapi/v1/txt2img', b, {'Content-Type': 'application/json'}), timeout=900))
        open(f, 'wb').write(base64.b64decode(r['images'][0].split(',')[-1])); print(n, round(time.time() - t0), 's', flush=True)

def tile(im, cut):
    from PIL import Image, ImageDraw, ImageFilter
    X, Y, M = cut; nx, ny = len(X) - 1, len(Y); W, H = im.size; big = Image.new('RGB', (W * 3, H * 3)); out = Image.new('RGB', (S, S)); mask = Image.new('L', (S, S)); d = ImageDraw.Draw(mask)
    for a in range(3):
        for b in range(3): big.paste(im, (a * W, b * H))
    for j, (y0, y1) in enumerate(Y):
        for i in range(nx):
            c = [round(S * i / nx), round(S * j / ny), round(S * (i + 1) / nx), round(S * (j + 1) / ny)]; w, h = c[2] - c[0], c[3] - c[1]
            out.paste(big.resize((w, h), Image.LANCZOS, (X[i] + W, y0 + H, X[i + 1] + W, y1 + H)), c[:2])
            for l, t, r, b in (M[j] if isinstance(M[0], list) else M): d.rectangle([c[0] + l * w, c[1] + t * h, c[0] + r * w, c[1] + b * h], fill=255)
    return out, mask.filter(ImageFilter.GaussianBlur(1.2))

def cut(folder):
    from PIL import Image
    to = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'city'); os.makedirs(to, exist_ok=True); A = Image.new('RGB', (S * 4, S * 4), '#888'); B = Image.new('L', (S * 4, S * 4))
    for k, n in enumerate(ORDER):
        f = os.path.join(folder, n + '.png')
        if n not in CUT or not os.path.exists(f): print('missing', n); continue
        a, b = tile(Image.open(f).convert('RGB'), CUT[n]); at = (k % 4 * S, k // 4 * S); A.paste(a, at); B.paste(b, at)
    A.save(os.path.join(to, 'walls.jpg'), quality=86, optimize=True, progressive=True); B.resize((S * 2, S * 2), Image.LANCZOS).save(os.path.join(to, 'walls_m.jpg'), quality=85, optimize=True)
    print({n: os.path.getsize(os.path.join(to, n)) for n in os.listdir(to)})

if __name__ == '__main__':
    ask(sys.argv[2], sys.argv[3:]) if sys.argv[1] == 'ask' else cut(sys.argv[2])
