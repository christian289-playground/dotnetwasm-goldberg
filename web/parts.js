// 부품 형상(Sculta-Pipe). x 오른쪽, z 위, y는 벽 쪽. 겉치수는 src/Machine.cs의 충돌 도형과 같다.
const wood = 'mat("wood", color=(0.50, 0.27, 0.13), roughness=0.55)';
const brass = 'mat("brass", color=(0.90, 0.62, 0.25), metallic=0.95, roughness=0.28)';
const steel = 'mat("steel", color=(0.62, 0.66, 0.74), metallic=0.95, roughness=0.3)';
const dark = 'mat("dark", color=(0.09, 0.09, 0.12), metallic=0.4, roughness=0.5)';
const violet = 'mat("violet", color=(0.36, 0.24, 0.86), metallic=0.1, roughness=0.32)';
const coral = 'mat("coral", color=(0.93, 0.24, 0.17), metallic=0.05, roughness=0.36)';
const mint = 'mat("mint", color=(0.13, 0.66, 0.50), metallic=0.1, roughness=0.34)';
const cream = 'mat("cream", color=(0.93, 0.88, 0.76), roughness=0.45)';

const n = v => v.toFixed(3);

export const parts = {
  ramp: length => `
L = ${n(length)}
deck = box(L, 0.9, 0.12) | bevel(all, 0.012) | cut(box(L - 0.36, 0.035, 0.3), at=[(0,-0.2,0), (0,0,0), (0,0.2,0)]) | ${wood}
rails = box(L, 0.05, 0.2, at=[(0,-0.475,0.03), (0,0.475,0.03)]) | bevel(all, 0.012) | ${mint}
pins = cyl(0.035, 1.04, axis=y, at=[(-L/2+0.12,0,0), (L/2-0.12,0,0)]) | ${brass}
arms = cyl(0.045, 0.62, axis=y, at=[(-L/4,0.8,0), (L/4,0.8,0)]) | ${steel}
feet = cyl(0.13, 0.05, axis=y, at=[(-L/4,1.09,0), (L/4,1.09,0)]) | ${brass}`,

  lever: length => `
L = ${n(length)}
beam = box(L, 0.76, 0.12) | bevel(all, 0.015) | cut(box(L/2 - 0.42, 0.34, 0.3), at=[(-L/4,0,0), (L/4,0,0)]) | ${violet}
plates = box(L/2 - 0.4, 0.36, 0.05, at=[(-L/4,0,0.03), (L/4,0,0.03)]) | ${cream}
caps = box(0.1, 0.8, 0.13, at=[(-L/2+0.045,0,0), (L/2-0.045,0,0)]) | bevel(all, 0.01) | ${brass}
hub = cyl(0.13, 0.86, axis=y) | cut(cyl(0.05, 1, axis=y)) | ${brass}`,

  mount: () => `
axle = cyl(0.05, 1.62, axis=y, at=(0,0.29,0)) | ${steel}
nut = cyl(0.095, 0.07, segs=6, axis=y, at=(0,-0.5,0)) | bevel(all, 0.01) | ${brass}
flange = cyl(0.22, 0.05, axis=y, at=(0,1.08,0)) | cut(cyl(0.025, 0.2, axis=y), at=[(0.15,1.08,0), (-0.15,1.08,0), (0,1.08,0.15), (0,1.08,-0.15)]) | ${brass}
collar = cyl(0.1, 0.12, axis=y, at=(0,1.0,0)) | ${dark}`,

  wheel: () => `
rim = revolve([(0.17,-0.09), (0.3,-0.09), (0.3,-0.06), (0.245,0), (0.3,0.06), (0.3,0.09), (0.17,0.09)], segs=48) | rot(90,0,0) | cut(cyl(0.05, 0.4, axis=y), at=[(0.15*cos(i*pi/3), 0, 0.15*sin(i*pi/3)) for i in range(6)]) | cut(cyl(0.05, 0.4, axis=y)) | ${violet}
hub = pipe(0.075, 0.05, 0.3) | rot(90,0,0) | ${steel}`,

  domino: height => `
H = ${n(height)}
body = box(0.16, 0.8, H) | bevel(all, 0.018, segs=2) | cut(box(0.02, 0.62, 0.02), at=[(-0.08,0,0), (0.08,0,0)]) | ${coral}
pips = cyl(0.045, 0.168, axis=x, at=[(0,-0.2,H*0.3), (0,0.2,H*0.3), (0,0,H*0.2), (0,-0.2,-H*0.18), (0,0.2,-H*0.18), (0,-0.2,-H*0.34), (0,0.2,-H*0.34)]) | ${cream}
edge = box(0.05, 0.804, H*0.62) | bevel(all, 0.012) | ${cream}`,

  block: size => `
S = ${n(size)}
body = box(S, S, S) | bevel(all, S*0.06, segs=2) | cut(cyl(S*0.33, 0.04, axis=y), at=[(0,-S/2,0), (0,S/2,0)]) | ${steel}
band = cyl(S*0.32, S - 0.03, axis=y) | ${dark}
label = text3d("${(7 * size * size).toFixed(1)}", height=S*0.24, depth=0.03) | rot(90,0,0) | align(x, center, 0) | align(z, center, 0) | align(y, min, -S/2 - 0.005) | ${brass}`,

  pad: width => `
W = ${n(width)}
top = box(W, 0.9, 0.07, at=(0,0,0.065)) | bevel(all, 0.02, segs=2) | ${coral}
base = box(W, 0.8, 0.05, at=(0,0,-0.075)) | bevel(all, 0.012) | ${dark}
coils = add([torus(0.1, 0.016, segs=20, rings=8, at=(x,y,z)) for x in [-W*0.34, 0, W*0.34] for y in [-0.24, 0.24] for z in [-0.035, 0, 0.03]]) | ${steel}
arm = cyl(0.05, 0.72, axis=y, at=(0,0.75,-0.075)) | ${steel}
foot = cyl(0.14, 0.05, axis=y, at=(0,1.09,-0.075)) | ${brass}`,

  star: () => `
star = extrude2d([((0.3 if i % 2 == 0 else 0.14)*sin(i*pi/5), (0.3 if i % 2 == 0 else 0.14)*cos(i*pi/5)) for i in range(10)], -0.06, 0.06, plane="xz") | bevel(all, 0.02, segs=2) | mat("gold", color=(1.0, 0.68, 0.16), metallic=0.7, roughness=0.25, emissive=(0.35, 0.18, 0.02))`,

  shelf: () => `
slab = box(1.34, 1.9, 0.12, at=(0,0.12,-0.06)) | bevel(all, 0.02) | ${wood}
trim = box(1.36, 0.05, 0.07, at=(0,-0.84,-0.06)) | ${brass}
gussets = extrude2d([(1.08,-0.12), (1.08,-0.95), (0.95,-0.95), (-0.5,-0.2), (-0.5,-0.12)], -0.04, 0.04, plane="yz") | move(-0.45,0,0) | array(2, (0.9,0,0)) | ${mint}`
};
