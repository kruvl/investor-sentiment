export function mountChart({ canvas, tooltip, empty, formatDate, formatScore }) {
  const context = canvas.getContext("2d");
  const accent = "#48d9b8";
  const markerColor = "#a7b7c6";
  const font = '11px "Inter", "Segoe UI", system-ui, sans-serif';
  const unit = { left: 42, right: 18, top: 10, bottom: 24 };
  let series = [];
  let selected = -1;

  function geometry() {
    const { width, height } = canvas.getBoundingClientRect();
    const plotWidth = Math.max(1, width - unit.left - unit.right);
    const plotHeight = Math.max(1, height - unit.top - unit.bottom);
    return {
      width, height,
      x: index => unit.left + plotWidth * index / Math.max(1, series.length - 1),
      y: value => unit.top + plotHeight * (100 - value) / 200,
    };
  }

  function drawAxes({ width, height, x, y }) {
    context.font = font;
    context.textBaseline = "middle";
    context.textAlign = "right";
    for (const tick of [100, 50, 0, -50, -100]) {
      context.beginPath();
      context.strokeStyle = tick === 0 ? "#465e6e" : "#263747";
      context.setLineDash(tick === 0 ? [4, 4] : []);
      context.moveTo(unit.left, y(tick));
      context.lineTo(width - unit.right, y(tick));
      context.stroke();
      context.fillStyle = markerColor;
      context.fillText(tick > 0 ? "+" + tick : String(tick).replace("-", "−"), unit.left - 8, y(tick));
    }
    context.setLineDash([]);
    context.textAlign = "center";
    const maxLabels = Math.min(6, Math.max(2, Math.floor(width / 75)));
    const ticks = new Set(Array.from({ length: maxLabels }, (_, index) =>
      Math.round(index * (series.length - 1) / (maxLabels - 1))
    ));
    for (const index of ticks) {
      if (series[index]) context.fillText(formatDate(series[index].newest), x(index), height - 10);
    }
  }

  function drawSeries({ x, y }) {
    const segments = [];
    let segment = [];
    for (const [index, point] of series.entries()) {
      if (point.score === null) {
        if (segment.length) segments.push(segment);
        segment = [];
      } else {
        segment.push({ x: x(index), y: y(point.score) });
      }
    }
    if (segment.length) segments.push(segment);

    const fill = context.createLinearGradient(0, y(100), 0, y(-100));
    fill.addColorStop(0, "#48d9b860");
    fill.addColorStop(.5, "#48d9b81a");
    fill.addColorStop(1, "#48d9b83e");
    for (const points of segments) {
      const first = points[0];
      const last = points.at(-1);
      context.beginPath();
      context.moveTo(first.x, first.y);
      for (const point of points.slice(1)) context.lineTo(point.x, point.y);
      context.lineTo(last.x, y(0));
      context.lineTo(first.x, y(0));
      context.closePath();
      context.fillStyle = fill;
      context.fill();

      context.beginPath();
      context.moveTo(first.x, first.y);
      for (const point of points.slice(1)) context.lineTo(point.x, point.y);
      context.strokeStyle = accent;
      context.lineWidth = 2;
      context.lineJoin = "round";
      context.stroke();
      context.fillStyle = accent;
      for (const point of points) {
        context.beginPath();
        context.arc(point.x, point.y, 2.6, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawSelection({ width, x, y }) {
    const point = series[selected];
    tooltip.hidden = !point;
    if (!point) return;
    const horizontal = x(selected);
    context.beginPath();
    context.strokeStyle = markerColor;
    context.lineWidth = 1;
    context.setLineDash([3, 4]);
    context.moveTo(horizontal, y(100));
    context.lineTo(horizontal, y(-100));
    context.stroke();
    context.setLineDash([]);
    if (point.score !== null) {
      context.beginPath();
      context.arc(horizontal, y(point.score), 4.2, 0, Math.PI * 2);
      context.fillStyle = accent;
      context.fill();
    }
    const date = point.oldest === point.newest
      ? formatDate(point.newest)
      : formatDate(point.oldest) + " – " + formatDate(point.newest);
    const result = point.count ? formatScore(point.score) + " · " + point.count + (point.count === 1 ? " noticia" : " noticias") : "sin noticias";
    tooltip.textContent = date + " · " + result;
    tooltip.style.left = Math.max(0, Math.min(width - tooltip.offsetWidth, horizontal - tooltip.offsetWidth / 2)) + "px";
  }

  function draw() {
    if (!context) return;
    const dimensions = geometry();
    const resolution = window.devicePixelRatio || 1;
    canvas.width = Math.round(dimensions.width * resolution);
    canvas.height = Math.round(dimensions.height * resolution);
    context.setTransform(resolution, 0, 0, resolution, 0, 0);
    drawAxes(dimensions);
    drawSeries(dimensions);
    drawSelection(dimensions);
  }

  if (context) {
    new ResizeObserver(draw).observe(canvas);
    canvas.addEventListener("pointermove", event => {
      if (empty.hidden && series.length > 1) {
        const { x } = geometry();
        const localX = event.clientX - canvas.getBoundingClientRect().left;
        const step = x(1) - x(0);
        const nearest = Math.round((localX - x(0)) / step);
        const index = nearest >= 0 && nearest < series.length ? nearest : -1;
        if (index !== selected) {
          selected = index;
          draw();
        }
      }
    });
    canvas.addEventListener("pointerleave", () => {
      selected = -1;
      draw();
    });
  }

  return points => {
    series = points;
    selected = -1;
    empty.hidden = Boolean(context) && points.some(point => point.count);
    if (!context) empty.textContent = "Consulta los valores de la serie en «Ver datos».";
    draw();
  };
}
