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
  lighting?: boolean;
  brightness?: number;
}
export interface Region extends Paint {
  wall?: string;
  mode: 'brush' | 'polygon' | 'erase';
  size: number;
  points: Point[];
}
export const defaultPaint: Paint = {
  color: '#9CA78D', secondary: '#DCCDBA', opacity: 1, style: 'solid', scale: 48, finish: 'Matte'
};

function adjustBrightness(hex: string, brightness = 0) {
  if (!brightness) return hex;
  const channels = [1, 3, 5].map(index => {
    const base = parseInt(hex.slice(index, index + 2), 16);
    const target = brightness > 0 ? 255 : 0;
    return Math.round(base + (target - base) * Math.abs(brightness));
  });
  return 'rgb(' + channels.join(',') + ')';
}

export class Renderer {
  private rendered?: Region[];
  private base = document.createElement('canvas');
  private paint = document.createElement('canvas');
  private lighting = document.createElement('canvas');
  private lit = document.createElement('canvas');
  private overlay = document.createElement('canvas');
  private ctx = this.paint.getContext('2d')!;
  private mask = this.overlay.getContext('2d')!;

  load(image: HTMLImageElement) {
    this.rendered = undefined;
    const {naturalWidth: width, naturalHeight: height} = image;
    for (const canvas of [this.base, this.paint, this.overlay, this.lit]) {
      canvas.width = width;
      canvas.height = height;
    }
    this.base.getContext('2d')!.drawImage(image, 0, 0);
    // Keep broad changes in illumination while discarding the wall's original detail and colour.
    this.lighting.width = 4;
    this.lighting.height = Math.max(3, Math.round(4 * height / width));
    const lighting = this.lighting.getContext('2d')!;
    lighting.drawImage(image, 0, 0, this.lighting.width, this.lighting.height);
    const pixels = lighting.getImageData(0, 0, this.lighting.width, this.lighting.height);
    for (let index = 0; index < pixels.data.length; index += 4) {
      const luminance = .2126 * pixels.data[index] + .7152 * pixels.data[index + 1] + .0722 * pixels.data[index + 2];
      const shade = 128 + (luminance - 128) * .48;
      pixels.data.fill(shade, index, index + 3);
    }
    lighting.putImageData(pixels, 0, 0);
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
      const wallExtents = new Map<string, [number, number]>();
      for (const region of regions) {
        if (!region.wall || region.style !== 'dual' || region.mode === 'erase') continue;
        const extent = wallExtents.get(region.wall) ?? [1, 0];
        const padding = region.mode === 'brush' ? region.size * width / height / 2 : 0;
        for (const [, y] of region.points) {
          extent[0] = Math.min(extent[0], Math.max(0, y - padding));
          extent[1] = Math.max(extent[1], Math.min(1, y + padding));
        }
        wallExtents.set(region.wall, extent);
      }
      for (const region of regions) {
        const extent = region.wall ? wallExtents.get(region.wall) : undefined;
        const split = extent && (extent[0] + extent[1]) / 2;
        this.layer(region, width, height, split);
      }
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

  private layer(region: Region, width: number, height: number, wallSplit?: number) {
    const {points, mode, color, secondary, opacity, style, size, scale} = region;
    if (!points.length) return;
    const ctx = this.mask;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x * width, y * height);
    const fillWidth = size * width;
    ctx.fillStyle = adjustBrightness(color, region.brightness);
    ctx.strokeStyle = ctx.fillStyle;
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

    let layer = this.overlay;
    if (mode !== 'erase') {
      ctx.globalCompositeOperation = 'source-atop';
      if (style === 'dual') {
        const ys = points.map(point => point[1] * height);
        const padding = mode === 'brush' ? fillWidth / 2 : 0;
        const split = wallSplit !== undefined ? wallSplit * height : (Math.min(...ys) + Math.max(...ys) + padding * .2) / 2;
        ctx.fillStyle = adjustBrightness(secondary, region.brightness);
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
      if (region.lighting !== false) {
        // Apply neutral lighting to the new paint before clipping it to the selection.
        const lit = this.lit.getContext('2d')!;
        lit.clearRect(0, 0, width, height);
        lit.drawImage(this.overlay, 0, 0);
        lit.save();
        lit.globalCompositeOperation = 'soft-light';
        lit.globalAlpha = region.finish === 'Gloss' ? .9 : region.finish === 'Satin' ? .72 : .55;
        lit.drawImage(this.lighting, 0, 0, width, height);
        lit.restore();
        lit.globalCompositeOperation = 'destination-in';
        lit.drawImage(this.overlay, 0, 0);
        lit.globalCompositeOperation = 'source-over';
        layer = this.lit;
      }
      this.ctx.globalCompositeOperation = 'destination-out';
      this.ctx.globalAlpha = 1;
      this.ctx.drawImage(layer, 0, 0);
      this.ctx.globalCompositeOperation = 'source-over';
      this.ctx.globalAlpha = opacity;
    } else {
      this.ctx.globalCompositeOperation = 'destination-out';
      this.ctx.globalAlpha = 1;
    }
    this.ctx.drawImage(layer, 0, 0);
    this.ctx.globalAlpha = 1;
    this.ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  }
}
