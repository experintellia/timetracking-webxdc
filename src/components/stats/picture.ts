import {
  timeIn,
  type Period,
  type Slice,
  type Unit,
  type Work,
} from "../../core";
import { formatDuration } from "../../util";
import { barLabels, scaleTop } from "./Bars";
import { shade, weekday } from "./Heatmap";
import { colorOf } from "./Pie";

const HOUR = 3_600_000;
const WIDTH = 1080;
const MARGIN = 60;
const INNER = WIDTH - 2 * MARGIN;
const GAP = 60;

export type Picture = {
  title: string;
  period: string;
  total: string;
  details: string;
  bars?: {
    bars: Period[];
    times: number[];
    unit: Unit;
    /** the times of each slice */
    stacks: number[][];
    slices: Slice[];
  };
  slices?: Slice[];
  /** days of a whole year, for the heat map */
  year?: { days: Period[]; work: Work[] };
};

/** What the parts of the picture need: where to draw, and the colours of the app. */
type Pen = {
  ctx: CanvasRenderingContext2D;
  color: (css: string) => string;
  font: (size: number, bold?: boolean) => string;
  /** cuts the text when it does not fit */
  text: (
    text: string,
    x: number,
    y: number,
    size: number,
    options?: {
      bold?: boolean;
      color?: string;
      align?: CanvasTextAlign;
      max?: number;
    },
  ) => void;
};

/** A part of the picture with its height, so that the canvas can be made to fit. */
type Section = { height: number; draw: (pen: Pen, y: number) => void };

function heading(picture: Picture): Section {
  return {
    height: 290,
    draw({ text }, y) {
      text(picture.title, MARGIN, y + 45, 48, { bold: true, max: INNER });
      text(picture.period, MARGIN, y + 100, 36, {
        color: "var(--chart-muted)",
        max: INNER,
      });
      text(picture.total, MARGIN, y + 225, 110, { bold: true, max: INNER });
      text(picture.details, MARGIN, y + 285, 36, {
        color: "var(--chart-muted)",
        max: INNER,
      });
    },
  };
}

function columns({
  bars,
  times,
  unit,
  stacks,
  slices,
}: NonNullable<Picture["bars"]>): Section {
  const HEIGHT = 300;
  const LEFT = 90;
  return {
    height: HEIGHT + 45,
    draw({ ctx, color, text }, y) {
      const top = scaleTop(Math.max(...times));
      const bottom = y + HEIGHT;
      for (const part of [0, 0.5, 1]) {
        const lineY = bottom - part * HEIGHT;
        ctx.fillStyle = color("var(--chart-line)");
        ctx.fillRect(MARGIN + LEFT, lineY, INNER - LEFT, 2);
        if (part)
          text(`${top * part} h`, MARGIN + LEFT - 14, lineY + 9, 26, {
            color: "var(--chart-muted)",
            align: "right",
          });
      }
      const step = (INNER - LEFT) / bars.length;
      const width = Math.min(70, step - 6);
      const labels = barLabels(bars, unit);
      times.forEach((ms, i) => {
        if (!ms) return;
        const height = Math.max(4, (ms / HOUR / top) * HEIGHT);
        const x = MARGIN + LEFT + i * step + (step - width) / 2;
        const radius = Math.min(8, height, width / 2);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x, bottom);
        ctx.arcTo(x, bottom - height, x + width, bottom - height, radius);
        ctx.arcTo(x + width, bottom - height, x + width, bottom, radius);
        ctx.lineTo(x + width, bottom);
        ctx.clip();
        let from = bottom;
        slices.forEach((slice, s) => {
          const part = (stacks[s][i] / ms) * height;
          if (!part) return;
          ctx.fillStyle = color("var(--chart-surface)");
          ctx.fillRect(x, from - part, width, part);
          ctx.fillStyle = color(colorOf(slice.color));
          // a thin line between two of them
          const gap = from < bottom ? Math.min(2, part / 2) : 0;
          ctx.fillRect(x, from - part, width, part - gap);
          from -= part;
        });
        ctx.restore();
      });
      labels.forEach((label, i) =>
        text(label, MARGIN + LEFT + (i + 0.5) * step, bottom + 40, 26, {
          color: "var(--chart-muted)",
          align: "center",
        }),
      );
    },
  };
}

function pieWithNames(slices: Slice[]): Section {
  const RADIUS = 160;
  const ROW = 56;
  const height = Math.max(2 * RADIUS, slices.length * ROW);
  const total = slices.reduce((sum, { ms }) => sum + ms, 0);
  return {
    height,
    draw({ ctx, color, font, text }, y) {
      const x = MARGIN + RADIUS;
      const middle = y + height / 2;
      let angle = -Math.PI / 2;
      slices.forEach((slice) => {
        const next = angle + (slice.ms / total) * 2 * Math.PI;
        ctx.beginPath();
        ctx.moveTo(x, middle);
        ctx.arc(x, middle, RADIUS, angle, next);
        ctx.closePath();
        ctx.fillStyle = color(colorOf(slice.color));
        ctx.fill();
        ctx.strokeStyle = color("var(--chart-surface)");
        ctx.lineWidth = 4;
        ctx.lineJoin = "round";
        ctx.stroke();
        angle = next;
      });

      const left = MARGIN + 2 * RADIUS + 40;
      const right = MARGIN + INNER;
      const first = middle - (slices.length * ROW) / 2;
      ctx.font = font(32);
      const widest = Math.max(
        ...slices.map(({ ms }) => ctx.measureText(formatDuration(ms)).width),
      );
      slices.forEach((slice, i) => {
        const base = first + i * ROW + 38;
        ctx.fillStyle = color(colorOf(slice.color));
        ctx.fillRect(left, base - 24, 26, 26);
        text(slice.name, left + 42, base, 32, {
          max: right - left - 42 - 95 - 20 - widest,
        });
        text(formatDuration(slice.ms), right - 95, base, 32, {
          align: "right",
        });
        text(`${Math.round((slice.ms / total) * 100)}%`, right, base, 32, {
          align: "right",
          color: "var(--chart-muted)",
        });
      });
    },
  };
}

function yearMap({ days, work }: NonNullable<Picture["year"]>): Section {
  const TOP = 34;
  const offset = weekday(days[0].from);
  const cell = INNER / Math.ceil((days.length + offset) / 7);
  return {
    height: TOP + 7 * cell,
    draw({ ctx, color, text }, y) {
      const times = timeIn(work, days);
      days.forEach(({ from }, i) => {
        const date = new Date(from);
        const x = MARGIN + Math.floor((i + offset) / 7) * cell;
        if (date.getDate() === 1)
          text(
            date.toLocaleDateString(undefined, { month: "short" }),
            x,
            y + 22,
            24,
            { color: "var(--chart-muted)" },
          );
        ctx.fillStyle = color(shade(times[i]));
        ctx.fillRect(x, y + TOP + weekday(from) * cell, cell - 3, cell - 3);
      });
    },
  };
}

/**
 * Draws the statistics as a PNG that is as wide as a phone screen, however large
 * the window is. The colours are those of `element`, which is on the page.
 */
export function drawPicture(element: Element, picture: Picture): Promise<Blob> {
  const chart = element.querySelector(".chart")!;
  const style = getComputedStyle(chart);
  const color = (css: string) => {
    const name = /^var\((.+)\)$/.exec(css)?.[1];
    return name ? style.getPropertyValue(name).trim() : css;
  };

  const sections = [
    heading(picture),
    picture.bars && columns(picture.bars),
    picture.year && yearMap(picture.year),
    picture.slices && pieWithNames(picture.slices),
  ].filter((section): section is Section => Boolean(section));

  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height =
    2 * MARGIN +
    (sections.length - 1) * GAP +
    Math.ceil(sections.reduce((sum, { height }) => sum + height, 0));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = color("var(--chart-surface)");
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const font: Pen["font"] = (size, bold) =>
    `${bold ? "bold " : ""}${size}px ${style.fontFamily}`;
  const text: Pen["text"] = (text, x, y, size, options = {}) => {
    ctx.font = font(size, options.bold);
    ctx.fillStyle = color(options.color ?? style.color);
    ctx.textAlign = options.align ?? "left";
    const fits = (t: string) =>
      !options.max || ctx.measureText(t).width <= options.max;
    let shown = text;
    if (!fits(text)) {
      const letters = Array.from(text);
      while (letters.length && !fits(letters.join("") + "…")) letters.pop();
      shown = letters.join("").trimEnd() + "…";
    }
    ctx.fillText(shown, x, y);
  };

  let y = MARGIN;
  for (const { height, draw } of sections) {
    draw({ ctx, color, font, text }, y);
    y += height + GAP;
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("no picture"))),
      "image/png",
    ),
  );
}
