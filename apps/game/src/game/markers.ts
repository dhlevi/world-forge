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
