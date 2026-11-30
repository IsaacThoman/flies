// Painted once into the shared atlas. The enamel is a marker on the mount,
// so the fly itself keeps the same warm cuticle and red eyes it has in play.
export function paintFlyPortrait(g: CanvasRenderingContext2D, width: number, height: number, mirrored: boolean) {
  const s = Math.min(width, height);
  const tau = Math.PI * 2;
  g.save();
  g.translate((width - s) / 2, (height - s) / 2);
  g.scale(s / 160, s / 160);

  const oval = (x: number, y: number, rx: number, ry: number, tilt = 0) => {
    g.beginPath();
    g.ellipse(x, y, rx, ry, tilt, 0, tau);
  };
  const light = g.createRadialGradient(54, 38, 6, 81, 79, 80);
  light.addColorStop(0, "#ffffff");
  light.addColorStop(0.67, "#f0f7ef");
  light.addColorStop(1, "#c5dcd9");
  oval(80, 80, 73, 73);
  g.fillStyle = light;
  g.fill();
  g.lineWidth = 1;
  g.strokeStyle = "#a9ccc8";
  g.stroke();
  oval(80, 80, 69, 69);
  g.strokeStyle = "rgba(255,255,255,0.82)";
  g.stroke();

  const marks = g.createRadialGradient(78, 83, 38, 78, 83, 68);
  marks.addColorStop(0, "rgba(69,111,118,0)");
  marks.addColorStop(1, "rgba(69,111,118,0.22)");
  g.lineWidth = 1;
  g.strokeStyle = marks;
  g.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24;
    const x = Math.cos(a);
    const y = Math.sin(a);
    const start = i % 6 === 0 ? 62 : 65;
    g.moveTo(80 + x * start, 80 + y * start);
    g.lineTo(80 + x * 68, 80 + y * 68);
  }
  g.stroke();

  g.translate(80, 80);
  g.scale(mirrored ? -1 : 1, 1);
  g.rotate(-0.4);
  const shade = g.createRadialGradient(2, 18, 4, 2, 18, 38);
  shade.addColorStop(0, "rgba(58,84,69,0.27)");
  shade.addColorStop(1, "rgba(58,84,69,0)");
  oval(2, 18, 34, 38);
  g.fillStyle = shade;
  g.fill();

  g.lineCap = "round";
  g.lineJoin = "round";
  const legs = [
    [-9, -9, -22, -19, -33, -16, -38, -7],
    [-10, 0, -26, 7, -36, 15, -41, 14],
    [-9, 8, -24, 23, -33, 33, -41, 36],
    [9, -8, 20, -18, 34, -21, 41, -18],
    [10, 1, 27, 5, 38, 2, 43, 5],
    [9, 8, 25, 19, 38, 24, 43, 31],
  ];
  for (const [x, y, kneeX, kneeY, ankleX, ankleY, footX, footY] of legs) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(kneeX, kneeY);
    g.lineTo(ankleX, ankleY);
    g.lineTo(footX, footY);
    g.lineWidth = 2.4;
    g.strokeStyle = "#644938";
    g.stroke();
    oval(kneeX, kneeY, 1.7, 1.7);
    g.fillStyle = "#ba885b";
    g.fill();
  }

  const cuticle = g.createLinearGradient(-12, -8, 13, 16);
  cuticle.addColorStop(0, "#efc57e");
  cuticle.addColorStop(0.48, "#b66f3c");
  cuticle.addColorStop(1, "#684029");
  oval(0, 20, 12.5, 23, -0.06);
  g.fillStyle = cuticle;
  g.fill();
  g.strokeStyle = "#79513a";
  g.lineWidth = 1.2;
  g.stroke();
  for (let i = 0; i < 4; i++) {
    const y = 17 + i * 5.8;
    const x = i > 2 ? 7 : 11;
    g.beginPath();
    g.moveTo(-x, y);
    g.quadraticCurveTo(0, y + 6, x, y - 1);
    g.strokeStyle = "rgba(85,43,30,0.65)";
    g.lineWidth = 2.2;
    g.stroke();
  }

  for (const side of [-1, 1]) {
    g.save();
    g.scale(side, 1);
    g.rotate(side === 1 ? -0.04 : 0.05);
    const wing = g.createLinearGradient(6, -5, 42, 47);
    wing.addColorStop(0, "rgba(218,241,237,0.98)");
    wing.addColorStop(0.43, "rgba(232,250,252,0.65)");
    wing.addColorStop(1, "rgba(255,255,255,0.86)");
    g.beginPath();
    g.moveTo(5, -2);
    g.bezierCurveTo(23, 0, 46, 22, 48, 39);
    g.bezierCurveTo(52, 59, 27, 52, 17, 29);
    g.quadraticCurveTo(11, 15, 5, -2);
    g.fillStyle = wing;
    g.fill();
    g.strokeStyle = "#8faeb6";
    g.lineWidth = 1;
    g.stroke();
    g.beginPath();
    g.moveTo(7, 1);
    g.quadraticCurveTo(23, 13, 39, 43);
    g.moveTo(23, 16);
    g.quadraticCurveTo(34, 22, 40, 25);
    g.moveTo(25, 24);
    g.quadraticCurveTo(25, 36, 33, 45);
    g.moveTo(32, 31);
    g.lineTo(45, 37);
    g.strokeStyle = "rgba(120,158,165,0.65)";
    g.lineWidth = 0.8;
    g.stroke();
    g.restore();
  }

  oval(0, -3, 14, 16);
  g.fillStyle = cuticle;
  g.fill();
  g.strokeStyle = "#855539";
  g.stroke();
  oval(-4, -9, 5, 8, 0.28);
  g.fillStyle = "rgba(255,223,149,0.35)";
  g.fill();
  oval(0, -19, 13.5, 11);
  g.fillStyle = "#c9955e";
  g.fill();
  g.strokeStyle = "#8a563d";
  g.stroke();

  for (const side of [-1, 1]) {
    const x = side * 9;
    const eye = g.createRadialGradient(x - 2, -24, 0, x, -20, 10);
    eye.addColorStop(0, "#f89a68");
    eye.addColorStop(0.36, "#cc523c");
    eye.addColorStop(1, "#6e2630");
    oval(x, -20, 8, 10.3, side * 0.24);
    g.fillStyle = eye;
    g.fill();
    g.strokeStyle = "#7d3030";
    g.stroke();
    oval(x - 2.1, -24.5, 2.1, 1.35, -0.55);
    g.fillStyle = "rgba(255,217,170,0.82)";
    g.fill();
    g.beginPath();
    g.moveTo(side * 3, -26);
    g.quadraticCurveTo(side * 5, -34, side * 10, -37);
    g.strokeStyle = "#674633";
    g.lineWidth = 1.4;
    g.stroke();
    oval(side * 10, -37, 1.8, 2);
    g.fillStyle = "#966446";
    g.fill();
  }
  g.restore();
}
