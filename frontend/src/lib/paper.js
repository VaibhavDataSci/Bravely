import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';

// An A4 page in centimetres, with room around it for its soft shadow.
const PAGE = [21, 29.7];
const EDGE = 4;
const PX = 22;
// Bars of text on a resume, from the top: width, thickness and the gap below, as parts of the page.
const LINES = [[0.42, 0.016, 0.022], [0.62, 0.006, 0.036], [0.24, 0.009, 0.018], [0.78, 0.005, 0.013], [0.72, 0.005, 0.013], [0.76, 0.005, 0.032], [0.3, 0.009, 0.018], [0.74, 0.005, 0.013], [0.79, 0.005, 0.013], [0.58, 0.005, 0.013], [0.7, 0.005, 0.032], [0.22, 0.009, 0.018], [0.66, 0.005, 0.013], [0.75, 0.005, 0.013]];

/** The page as the user sees it: the back of the sheet, with the print just showing through. */
function picture() {
  const c = document.createElement('canvas');
  const [w, h, e] = [PAGE[0] * PX, PAGE[1] * PX, EDGE * PX];
  c.width = w + e * 2; c.height = h + e * 2;
  const x = c.getContext('2d');
  x.translate(e, e);
  x.save();
  x.shadowColor = 'rgba(4, 14, 10, 0.55)'; x.shadowBlur = e * 0.8; x.shadowOffsetY = e * 0.15;
  x.fillStyle = '#EFEBE0'; x.fillRect(0, 0, w, h);
  x.restore();
  const light = x.createLinearGradient(0, 0, w, h * 0.5);
  light.addColorStop(0, '#FBF9F2'); light.addColorStop(0.55, '#F1EDE3'); light.addColorStop(1, '#DDD8CB');
  x.fillStyle = light; x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(40, 52, 46, 0.13)';
  let y = h * 0.055;
  // Seen from behind, so the lines start at the right.
  LINES.forEach(([wide, thick, gap]) => { x.fillRect(w * (0.9 - wide), y, w * wide, h * thick); y += h * (thick + gap); });
  return c;
}

/** A resume held up from the table. show: 0 is out of view, 1 is held where the interviewer reads it. */
export function createPaper() {
  const geometry = new PlaneGeometry(PAGE[0] + EDGE * 2, PAGE[1] + EDGE * 2, 16, 1);
  const at = geometry.attributes.position;
  // A held page bends a little from side to side.
  for (let i = 0; i < at.count; i += 1) at.setZ(i, -0.011 * at.getX(i) ** 2);
  const map = new CanvasTexture(picture());
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ map, transparent: true, depthTest: false, toneMapped: false }));
  mesh.renderOrder = 5;
  mesh.visible = false;
  return {
    mesh,
    tint: (color) => mesh.material.color.copy(color),
    place(show, { side = 0, breath = 0, twist = 0 }) {
      mesh.visible = show > 0.01;
      mesh.position.set(1.6 + side * 0.25, -22.6 - 17 * (1 - show) + breath * 0.3, 13);
      mesh.rotation.set(0.36 + 0.3 * (1 - show), twist * 0.4 - 0.05, 0.055 - side * 0.012);
    },
    dispose() { geometry.dispose(); map.dispose(); mesh.material.dispose(); },
  };
}
