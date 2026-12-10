export type Point = [number, number];
export type Style = 'solid' | 'dual' | 'stripe' | 'grid' | 'arch';
export type Finish = 'Matte' | 'Satin' | 'Gloss';
export interface Paint {
  color: string;
  secondary: string;
  opacity: number;
  style: Style;
  scale: number;
  colorId?: string;
  patternId?: string;
  finish?: Finish;
}
export interface Region extends Paint {
  mode: 'brush' | 'polygon' | 'erase';
  size: number;
  points: Point[];
}
export const defaultPaint: Paint = {
  color: '#9CA78D', secondary: '#DCCDBA', opacity: .72, style: 'solid', scale: 48, finish: 'Matte'
};

export class Renderer {
  private rendered?: Region[];
  private base = document.createElement('canvas');
  private paint = document.createElement('canvas');
  private geometry = document.createElement('canvas');
  private overlay = document.createElement('canvas');
  private ctx = this.paint.getContext('2d')!;
  private mask = this.overlay.getContext('2d')!;

  load(image: HTMLImageElement) {
    this.rendered = undefined;
    const {naturalWidth: width, naturalHeight: height} = image;
    for (const canvas of [this.base, this.paint, this.overlay, this.geometry]) {
      canvas.width = width;
      canvas.height = height;
    }
    this.base.getContext('2d')!.drawImage(image, 0, 0);
  }

  draw(canvas: HTMLCanvasElement, regions: Region[], comparison: number, outline: Point[] = []) {
    const {width, height} = this.base;
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const output = canvas.getContext('2d')!;
    if (this.rendered !== regions) {
      this.ctx.clearRect(0, 0, width, height);
      for (const region of regions) this.layer(region, width, height);
      this.rendered = regions;
    }

    output.drawImage(this.base, 0, 0);
    output.save();
    output.beginPath();
    output.rect(comparison * width, 0, width, height);
    output.clip();
    output.drawImage(this.paint, 0, 0);
    output.restore();

    if (!outline.length) return;
    output.save();
    output.beginPath();
    for (const [x, y] of outline) output.lineTo(x * width, y * height);
    output.lineWidth = Math.max(2, width / 450);
    output.strokeStyle = '#fff';
    output.setLineDash([7, 5]);
    output.stroke();
    output.setLineDash([]);
    for (const [x, y] of outline) {
      output.beginPath();
      output.arc(x * width, y * height, width / 180, 0, 2 * Math.PI);
      output.fillStyle = '#335b49';
      output.fill();
      output.stroke();
    }
    output.restore();
  }

  private layer(region: Region, width: number, height: number) {
    const {points, mode, color, secondary, opacity, style, size, scale} = region;
    if (!points.length) return;
    const ctx = this.mask;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x * width, y * height);
    const fillWidth = size * width;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    if (mode === 'polygon') {
      ctx.closePath();
      ctx.fill();
    } else if (points.length === 1) {
      ctx.beginPath();
      ctx.arc(points[0][0] * width, points[0][1] * height, fillWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.lineWidth = fillWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    if (mode !== 'erase') {
      ctx.globalCompositeOperation = 'source-atop';
      if (style === 'dual') {
        const ys = points.map(point => point[1] * height);
        const padding = mode === 'brush' ? fillWidth / 2 : 0;
        const split = (Math.min(...ys) + Math.max(...ys) + padding * .2) / 2;
        ctx.fillStyle = secondary;
        ctx.fillRect(0, split, width, height);
      } else if (style !== 'solid') {
        const tile = document.createElement('canvas');
        tile.width = tile.height = Math.max(8, Math.round(scale * width / 1200));
        const pattern = tile.getContext('2d')!;
        pattern.strokeStyle = '#ffffff66';
        pattern.lineWidth = Math.max(1, tile.width / 14);
        pattern.beginPath();
        if (style === 'arch') {
          pattern.arc(tile.width / 2, tile.height * .75, tile.width * .36, Math.PI, 2 * Math.PI);
        } else {
          pattern.moveTo(tile.width / 2, 0);
          pattern.lineTo(tile.width / 2, tile.height);
          if (style === 'grid') {
            pattern.moveTo(0, tile.height / 2);
            pattern.lineTo(tile.width, tile.height / 2);
          }
        }
        pattern.stroke();
        ctx.fillStyle = ctx.createPattern(tile, 'repeat')!;
        ctx.fillRect(0, 0, width, height);
      }
      // Keep the photo's lighting and texture in the paint layer.
      const geometry = this.geometry.getContext('2d')!;
      geometry.clearRect(0, 0, width, height);
      geometry.drawImage(this.overlay, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(this.base, 0, 0);
      ctx.restore();
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(this.geometry, 0, 0);
      this.ctx.globalCompositeOperation = 'destination-out';
      this.ctx.globalAlpha = 1;
      this.ctx.drawImage(this.overlay, 0, 0);
      this.ctx.globalCompositeOperation = 'source-over';
      this.ctx.globalAlpha = opacity;
    } else {
      this.ctx.globalCompositeOperation = 'destination-out';
      this.ctx.globalAlpha = 1;
    }
    this.ctx.drawImage(this.overlay, 0, 0);
    this.ctx.globalAlpha = 1;
    this.ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }
}
