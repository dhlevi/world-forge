/**
 * The party's marker, the same on every map (docs/backlog.md, I3; from play, 29 November 2026): a
 * red pennant on a pole over a gold token, with a shadow, drawn at the party's feet. The city view
 * (screens/views/CityView.vue) and the travel map (components/WorldView.vue) both draw it.
 */
export function drawPennant(g: CanvasRenderingContext2D, x: number, y: number): void {
  g.save();
  g.beginPath();
  g.ellipse(x, y + 3, 11, 4.5, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(20, 14, 8, 0.35)';
  g.fill();
  g.lineCap = 'round';
  g.strokeStyle = '#2a2018';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y - 36);
  g.stroke();
  g.beginPath();
  g.moveTo(x + 1, y - 36);
  g.lineTo(x + 21, y - 30);
  g.lineTo(x + 1, y - 23);
  g.closePath();
  g.fillStyle = '#b8322a';
  g.fill();
  g.lineWidth = 1.2;
  g.stroke();
  g.beginPath();
  g.arc(x, y, 7.5, 0, Math.PI * 2);
  g.fillStyle = '#e0b25c';
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = '#2a2018';
  g.stroke();
  g.beginPath();
  g.arc(x, y, 2.5, 0, Math.PI * 2);
  g.fillStyle = '#2a2018';
  g.fill();
  g.restore();
}

/** A ship on the travel map (water.md, W4): a small wooden hull under a square sail, for the party at sea. */
export function drawShip(g: CanvasRenderingContext2D, x: number, y: number): void {
  g.save();
  g.beginPath();
  g.ellipse(x, y + 3, 14, 4, 0, 0, Math.PI * 2);
  g.fillStyle = 'rgba(20, 30, 40, 0.35)';
  g.fill();
  g.lineJoin = 'round';
  g.strokeStyle = '#2a1c10';
  g.lineWidth = 1.5;
  // The hull.
  g.beginPath();
  g.moveTo(x - 14, y - 6);
  g.lineTo(x + 14, y - 6);
  g.lineTo(x + 9, y + 2);
  g.lineTo(x - 9, y + 2);
  g.closePath();
  g.fillStyle = '#7a5230';
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(x - 12, y - 3);
  g.lineTo(x + 12, y - 3);
  g.strokeStyle = '#5a3a20';
  g.stroke();
  // The mast and its sail.
  g.strokeStyle = '#2a1c10';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x, y - 6);
  g.lineTo(x, y - 30);
  g.stroke();
  g.beginPath();
  g.moveTo(x - 9, y - 27);
  g.quadraticCurveTo(x - 1, y - 24, x + 9, y - 27);
  g.lineTo(x + 9, y - 11);
  g.quadraticCurveTo(x - 1, y - 8, x - 9, y - 11);
  g.closePath();
  g.fillStyle = '#efe2c2';
  g.fill();
  g.lineWidth = 1.2;
  g.stroke();
  // A pennant at the masthead.
  g.beginPath();
  g.moveTo(x, y - 30);
  g.lineTo(x + 8, y - 28);
  g.lineTo(x, y - 26);
  g.closePath();
  g.fillStyle = '#b8322a';
  g.fill();
  g.restore();
}
