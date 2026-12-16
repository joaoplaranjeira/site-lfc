import { useEffect, useRef, useState } from 'react';
import './christmas.css';

import { raffleApi, raffleErrorMessage, readRaffleParticipant, readRaffleSession, saveRaffleParticipant, saveRaffleSession } from './raffleApi';
import { POSTCARD_HEIGHT, POSTCARD_SIGNATURE_LIMIT, POSTCARD_WIDTH, createPostcardPng, drawPostcard, preparePostcard } from './postcard';

const FOUNDATION_LIGHTS = 1912;
const MAX_LIGHTS = 2026;
const CLUB_LIGHT_POINTS = 1088;
const slideLabels = ['Início', 'Acender', 'Postal', 'Desejo', 'Conclusão'];
const slideHashes = ['inicio', 'acender', 'postal', 'desejos', 'conclusao'];

function entryNumber(participation, series) {
  return participation?.entries?.find((entry) => entry.series === series)?.number;
}

function formatDate(value, timeZone) {
  if (!value) return '';
  return new Intl.DateTimeFormat('pt-PT', {
    dateStyle: 'long', timeStyle: 'short', timeZone: timeZone || 'Europe/Lisbon'
  }).format(new Date(value));
}

function PrizeImage({ path, alt, access }) {
  const [image, setImage] = useState(null);

  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    let objectUrl;
    async function loadImage() {
      try {
        const blob = await raffleApi.image(path, access, controller.signal);
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setImage({ path, access, objectUrl });
      } catch {
        // O título do prémio continua visível se a imagem estiver indisponível.
      }
    }
    loadImage();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, access]);

  return image && image.path === path && image.access === access
    ? <img className="christmas-raffle-prize-image" src={image.objectUrl} alt={alt || ''} />
    : null;
}

const CARD_THEMES = {
  chocolate: { label: 'Casa de Chocolate', className: 'is-chocolate' },
  stadium: { label: 'Estádio', className: 'is-stadium' },
  emblem: { label: 'Símbolo do Leça', className: 'is-emblem' }
};

function seededRandom(seed) {
  let value = seed % 2147483647;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function shuffleLights(points, seed) {
  const random = seededRandom(seed);
  const shuffled = [...points];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}

function selectEvenLights(candidates, total, seed) {
  const shuffled = shuffleLights(candidates, seed);
  for (const minimumDistance of [12, 10, 8, 6, 4]) {
    const cellSize = minimumDistance / 1000;
    const buckets = new Map();
    const selected = [];
    for (const candidate of shuffled) {
      const cellX = Math.floor(candidate.x / cellSize);
      const cellY = Math.floor(candidate.y / cellSize);
      let tooClose = false;
      for (let offsetY = -1; offsetY <= 1 && !tooClose; offsetY += 1) {
        for (let offsetX = -1; offsetX <= 1 && !tooClose; offsetX += 1) {
          const neighbours = buckets.get(`${cellX + offsetX}:${cellY + offsetY}`) || [];
          tooClose = neighbours.some((point) => Math.hypot(point.x - candidate.x, point.y - candidate.y) < cellSize);
        }
      }
      if (tooClose) continue;
      selected.push(candidate);
      const key = `${cellX}:${cellY}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(candidate);
      if (selected.length === total) return selected;
    }
  }
  return shuffled.slice(0, total);
}

function sampleTextLights(context, text, options) {
  const { y, font, total, color, seed } = options;
  context.clearRect(0, 0, 1000, 1000);
  context.fillStyle = '#fff';
  context.font = font;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 500, y);

  const pixels = context.getImageData(0, 0, 1000, 1000).data;
  const candidates = [];
  for (let pixelY = 0; pixelY < 1000; pixelY += 4) {
    for (let pixelX = 0; pixelX < 1000; pixelX += 4) {
      if (pixels[(pixelY * 1000 + pixelX) * 4 + 3] > 100) {
        candidates.push({ x: pixelX / 1000, y: pixelY / 1000, color });
      }
    }
  }
  if (candidates.length >= total) return selectEvenLights(candidates, total, seed);
  return Array.from({ length: total }, (_, index) => candidates[index % candidates.length]);
}

let christmasMessageDrawingCache = null;

function createChristmasMessageDrawing() {
  if (christmasMessageDrawingCache) return christmasMessageDrawingCache;
  const surface = document.createElement('canvas');
  surface.width = 1000;
  surface.height = 1000;
  const context = surface.getContext('2d', { willReadFrequently: true });

  const greetingPoints = [
    ...sampleTextLights(context, 'FELIZ', { y: 210, font: '900 240px Poppins, Arial, sans-serif', total: 800, color: 'warm', seed: 21 }),
    ...sampleTextLights(context, 'NATAL', { y: 490, font: '900 270px Poppins, Arial, sans-serif', total: 1112, color: 'warm', seed: 25 })
  ];
  const clubPoints = sampleTextLights(context, 'LFC', { y: 950, font: '900 220px Poppins, Arial, sans-serif', total: CLUB_LIGHT_POINTS, color: 'gold', seed: 30 });
  const greetingSequence = shuffleLights(greetingPoints.map((_, index) => index), FOUNDATION_LIGHTS);
  const greetingActivation = new Array(greetingPoints.length);
  greetingSequence.forEach((pointIndex, rank) => { greetingActivation[pointIndex] = rank; });
  const clubSequence = shuffleLights(clubPoints.map((_, index) => index), MAX_LIGHTS);
  const clubActivation = new Array(clubPoints.length);
  clubSequence.forEach((pointIndex, rank) => {
    clubActivation[pointIndex] = FOUNDATION_LIGHTS + Math.floor(rank * (MAX_LIGHTS - FOUNDATION_LIGHTS) / CLUB_LIGHT_POINTS);
  });
  christmasMessageDrawingCache = [
    ...greetingPoints.map((point, index) => ({ ...point, activation: greetingActivation[index] })),
    ...clubPoints.map((point, index) => ({ ...point, activation: clubActivation[index] }))
  ];
  return christmasMessageDrawingCache;
}

function ChristmasMessageLightsCanvas({ count, milestone }) {
  const canvasRef = useRef(null);
  const displayedCountRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const context = canvas.getContext('2d');
    const drawing = createChristmasMessageDrawing();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fromCount = displayedCountRef.current;
    const targetCount = Math.min(count, MAX_LIGHTS);
    const transitionDuration = reducedMotion ? 0 : Math.min(700, 180 + Math.abs(targetCount - fromCount) * .45);
    let transitionStart = null;
    let frame = 0;
    let stopped = false;
    const animatePoints = !reducedMotion && count <= 600;

    const draw = (time = 0) => {
      if (stopped) return;
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(rect.width * ratio));
      const height = Math.max(1, Math.round(rect.height * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.clearRect(0, 0, width, height);
      const random = seededRandom(1912);
      if (transitionStart === null) transitionStart = time;
      const transitionProgress = transitionDuration === 0 ? 1 : Math.min((time - transitionStart) / transitionDuration, 1);
      const easedProgress = 1 - Math.pow(1 - transitionProgress, 3);
      const visibleLights = Math.round(fromCount + (targetCount - fromCount) * easedProgress);
      displayedCountRef.current = visibleLights;
      const scale = Math.min(width, height);
      const radiusBase = 1.7 * ratio;

      for (let index = 0; index < drawing.length; index += 1) {
        const point = drawing[index];
        const x = width / 2 + (point.x - .5) * scale;
        const y = height / 2 + (point.y - .5) * scale;
        const isLit = point.activation < visibleLights;
        const phase = random() * Math.PI * 2;
        const isRecent = point.activation >= Math.max(0, visibleLights - 80) && point.activation < visibleLights;
        const pulse = isLit ? (animatePoints && isRecent ? .62 + Math.sin(time / 700 + phase) * .24 : milestone ? .98 : .86) : .12;
        const radius = isLit ? radiusBase : .72 * ratio;
        const colors = {
          gold: ['248,211,123', '#f6ce70'],
          warm: ['255,238,190', '#ffe2a0'],
          mint: ['155,241,211', '#64e5b7']
        };
        const [rgb, glow] = colors[point.color] || colors.gold;
        context.beginPath();
        context.fillStyle = `rgba(${rgb},${pulse})`;
        context.shadowColor = isLit ? glow : 'transparent';
        context.shadowBlur = isLit ? (index % 9 === 0 ? (milestone ? 10 : 7) : milestone ? 3 : 1.5) * ratio : 0;
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
      }

      if (transitionProgress < 1 || animatePoints) frame = window.requestAnimationFrame(draw);
    };

    draw(performance.now());
    const resizeObserver = new ResizeObserver(() => draw(performance.now()));
    resizeObserver.observe(canvas);
    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
    };
  }, [count, milestone]);

  return <canvas ref={canvasRef} className="christmas-village-lights" aria-hidden="true" />;
}

function createWishStarPoints(count) {
  const random = seededRandom(2027);
  return Array.from({ length: count }, (_, index) => ({
    index,
    x: 0.04 + random() * 0.92,
    y: 0.08 + random() * 0.86,
    phase: random() * Math.PI * 2,
    warm: random() > 0.72,
    brightness: random()
  }));
}

function WishStarsCanvas({ count, highlightedIndices, onSelect, selectedIndex }) {
  const canvasRef = useRef(null);
  const pointsRef = useRef([]);
  const [hoveredIndex, setHoveredIndex] = useState(null);
  const highlightedKey = highlightedIndices.join(':');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const context = canvas.getContext('2d');
    const points = createWishStarPoints(count);
    const highlighted = new Set(highlightedIndices);
    pointsRef.current = points;
    const animate = count > 0 && count <= 180 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let stopped = false;

    function draw(time = 0) {
      if (stopped) return;
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(rect.width * ratio));
      const height = Math.max(1, Math.round(rect.height * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.clearRect(0, 0, width, height);
      const radius = (count < 80 ? 1.8 : count < 500 ? 1.25 : count < 1500 ? 0.9 : 0.62) * ratio;

      for (const point of points) {
        const x = point.x * width;
        const y = point.y * height;
        const pulse = animate ? 0.38 + (Math.sin(time / 850 + point.phase) + 1) * 0.26 : 0.62 + point.brightness * 0.28;
        const isSelected = point.index === selectedIndex;
        const isHovered = point.index === hoveredIndex;
        const isOwned = highlighted.has(point.index);
        const isHighlighted = isSelected || isHovered || isOwned;
        context.beginPath();
        context.fillStyle = isOwned ? '#fff1bd' : point.warm ? `rgba(244,211,126,${isHighlighted ? 1 : pulse})` : `rgba(225,255,245,${isHighlighted ? 1 : pulse})`;
        context.shadowColor = isHighlighted ? '#f4d681' : 'transparent';
        context.shadowBlur = isSelected ? 16 * ratio : isHovered ? 11 * ratio : isOwned ? 8 * ratio : 0;
        const emphasis = isSelected ? 2.4 : isHovered ? 1.8 : isOwned ? 1.55 : 1;
        context.arc(x, y, isHighlighted ? Math.max(radius * emphasis, isOwned ? 2.6 * ratio : 3 * ratio) : radius, 0, Math.PI * 2);
        context.fill();
      }
      if (animate) frame = window.requestAnimationFrame(draw);
    }

    draw();
    const resizeObserver = new ResizeObserver(() => draw());
    resizeObserver.observe(canvas);
    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
    };
  }, [count, highlightedKey, hoveredIndex, selectedIndex]);

  function findNearestStar(event) {
    if (!count) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const clickY = event.clientY - rect.top;
    let nearest = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const point of pointsRef.current) {
      const distance = Math.hypot(point.x * rect.width - clickX, point.y * rect.height - clickY);
      if (distance < nearestDistance) {
        nearest = point.index;
        nearestDistance = distance;
      }
    }
    const hitRadius = count > 1000 ? 10 : count > 180 ? 13 : 18;
    return nearest !== null && nearestDistance <= hitRadius ? nearest : null;
  }

  function selectNearestStar(event) {
    const nearest = findNearestStar(event);
    if (nearest !== null) onSelect(nearest);
  }

  return (
    <canvas
      ref={canvasRef}
      className="christmas-wish-stars-canvas"
      role={count ? 'button' : undefined}
      tabIndex={count ? 0 : -1}
      aria-label={count ? `Campo com ${count.toLocaleString('pt-PT')} estrelas. Seleciona uma estrela para descobrir o desejo.${highlightedIndices.length ? ' A tua estrela está mais brilhante.' : ''}` : undefined}
      aria-hidden={!count}
      style={{ cursor: hoveredIndex === null ? 'default' : 'pointer' }}
      onClick={selectNearestStar}
      onPointerMove={(event) => setHoveredIndex(findNearestStar(event))}
      onPointerLeave={() => setHoveredIndex(null)}
      onKeyDown={(event) => {
        if ((event.key === 'Enter' || event.key === ' ') && count) {
          event.preventDefault();
          onSelect(selectedIndex === null ? 0 : (selectedIndex + 1) % count);
        }
      }}
    />
  );
}

function Skyline() {
  return (
    <div className="christmas-skyline" aria-hidden="true">
      <span className="christmas-moon" />
      <span className="christmas-star star-one" />
      <span className="christmas-star star-two" />
      <span className="christmas-star star-three" />
      <span className="christmas-lighthouse"><i /></span>
      <span className="christmas-buildings building-one" />
      <span className="christmas-buildings building-two" />
      <span className="christmas-buildings building-three" />
      <span className="christmas-sea"><i /></span>
    </div>
  );
}

function FestiveDecor() {
  return (
    <div className="christmas-festive-decor" aria-hidden="true">
      <div className="christmas-pine christmas-pine-left">
        {Array.from({ length: 8 }, (_, index) => <i key={index} style={{ '--sprig': index }} />)}
        <span className="christmas-berry berry-one" /><span className="christmas-berry berry-two" /><span className="christmas-berry berry-three" />
      </div>
      <div className="christmas-pine christmas-pine-right">
        {Array.from({ length: 8 }, (_, index) => <i key={index} style={{ '--sprig': index }} />)}
        <span className="christmas-berry berry-one" /><span className="christmas-berry berry-two" /><span className="christmas-berry berry-three" />
      </div>
      <div className="christmas-light-string">
        {Array.from({ length: 15 }, (_, index) => <i key={index} style={{ '--bulb': index }} />)}
      </div>
      <div className="christmas-snowfall">
        {Array.from({ length: 26 }, (_, index) => (
          <i key={index} style={{
            '--flake-left': `${(index * 37) % 101}%`,
            '--flake-size': `${2 + (index % 3)}px`,
            '--flake-duration': `${9 + (index % 5) * 2}s`,
            '--flake-delay': `${index * -0.72}s`,
            '--flake-drift': `${index % 2 ? 34 : -24}px`
          }} />
        ))}
      </div>
    </div>
  );
}

function Icon({ children }) {
  return <span className="christmas-icon" aria-hidden="true">{children}</span>;
}

function ParticipationPanel({ stage, setStage, participant, setParticipant, onCreate, onLight, onReturnHome, busy, error }) {
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef(null);

  function stopHolding() {
    setHolding(false);
    window.clearTimeout(holdTimer.current);
  }

  function startHolding() {
    if (holding || busy) return;
    setHolding(true);
    holdTimer.current = window.setTimeout(() => {
      setHolding(false);
      onLight();
    }, 1600);
  }

  useEffect(() => {
    if (stage !== 'ignite') setHolding(false);
    return () => window.clearTimeout(holdTimer.current);
  }, [stage]);

  if (stage === 'closed') return null;

  return (
    <div className="christmas-panel-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) setStage('closed');
    }}>
      <section className="christmas-panel" role="dialog" aria-modal="true" aria-labelledby="participation-title">
        <button className="christmas-panel-close" type="button" onClick={() => setStage('closed')} aria-label="Fechar">×</button>
        <p className="christmas-kicker">Experiência de Natal</p>
        {stage === 'form' && (
          <>
            <div className="christmas-step"><span>1</span><i /><span>2</span></div>
            <h2 id="participation-title">Esta luz começa em ti.</h2>
            <p className="christmas-panel-copy">Usaremos o teu e-mail para te contactar se ganhares um prémio.</p>
            <form onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              onCreate({ name: fields.get('name').trim(), email: fields.get('email').trim() });
            }}>
              <label>Como te devemos chamar?
                <input name="name" required maxLength={200} disabled={busy} value={participant.name} onChange={(event) => setParticipant({ ...participant, name: event.target.value })} placeholder="O teu nome" autoComplete="name" />
              </label>
              <label>E-mail
                <input name="email" required type="email" maxLength={320} disabled={busy} value={participant.email} onChange={(event) => setParticipant({ ...participant, email: event.target.value })} placeholder="nome@exemplo.pt" autoComplete="email" />
              </label>
              <button className="christmas-primary-button" type="submit" disabled={busy}>{busy ? 'A guardar…' : 'Preparar a minha luz'} <span>→</span></button>
            </form>
          </>
        )}
        {stage === 'existing' && (
          <div className="christmas-existing-participation">
            <h2 id="participation-title">Já tens uma participação</h2>
            <p className="christmas-panel-copy" role="status">Este e-mail já foi usado e não é possível continuar. Abre a página no navegador ou no separador onde começaste. Se a sessão ainda estiver guardada, vais ver «Retomar a experiência» na página inicial.</p>
            <button className="christmas-primary-button" type="button" onClick={onReturnHome}>Voltar ao início <span aria-hidden="true">→</span></button>
            <button className="christmas-text-button christmas-edit-participant" type="button" onClick={() => setStage('form')}>Corrigir o e-mail</button>
          </div>
        )}
        {stage === 'ignite' && (
          <div className="christmas-ignite-step">
            <div className="christmas-step"><span className="is-done">✓</span><i className="is-done" /><span>2</span></div>
            <h2 id="participation-title">{participant.name || 'Leceiro'}, chegou o teu momento.</h2>
            <p className="christmas-panel-copy">Carrega no círculo e mantém pressionado até o anel ficar completo.</p>
            <button
              className={`christmas-hold-button${holding ? ' is-holding' : ''}`}
              type="button"
              disabled={busy}
              onPointerDown={startHolding}
              onPointerUp={stopHolding}
              onPointerLeave={stopHolding}
              onPointerCancel={stopHolding}
              onClick={(event) => { if (event.detail === 0) onLight(); }}
            >
              <span className="christmas-hold-ring"><i /></span>
              <strong>{busy ? 'A acender a tua luz…' : holding ? 'Continua a pressionar…' : 'Acender a minha luz'}</strong>
            </button>
          </div>
        )}
        {error && stage !== 'existing' && <p className="christmas-panel-error" role="alert">{error}</p>}
      </section>
    </div>
  );
}

function Milestone({ onClose }) {
  return (
    <section className="christmas-milestone" role="dialog" aria-modal="true" aria-labelledby="milestone-title">
      <div className="christmas-milestone-particles" aria-hidden="true">
        {Array.from({ length: 24 }, (_, index) => <i key={index} style={{ '--particle': index }} />)}
      </div>
      <div className="christmas-milestone-content">
        <img src="/images/leca.png" alt="Símbolo do Leça Futebol Clube" />
        <p>As luzes do Leça completaram os votos de Natal.</p>
        <strong className="christmas-year">1912</strong>
        <h2 id="milestone-title">O ano em que começou<br />a nossa luz.</h2>
        <div className="christmas-founder-line"><span /><i>114 anos de paixão leceira</i><span /></div>
        <p className="christmas-milestone-message">1.912 não é o limite. <strong>É o começo.</strong></p>
        <button type="button" onClick={onClose}>Ver as luzes <span>→</span></button>
      </div>
    </section>
  );
}

function copyRenderedStyles(source, target) {
  const computed = window.getComputedStyle(source);
  for (const property of computed) target.style.setProperty(property, computed.getPropertyValue(property), computed.getPropertyPriority(property));
  Array.from(source.children).forEach((child, index) => copyRenderedStyles(child, target.children[index]));
}

async function collectPageStyles() {
  const fontStyles = `@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@1,600&family=Poppins:wght@400;500;600;700;800;900&display=swap');`;
  const decorationStyles = `
    .christmas-prize-card::before { position:absolute; top:-80px; right:-70px; width:240px; height:240px; border:1px solid rgba(232,197,117,.14); border-radius:50%; content:''; box-shadow:0 0 0 28px rgba(232,197,117,.025),0 0 0 55px rgba(232,197,117,.018); }
  `;

  return `${fontStyles}\n${decorationStyles}`;
}

/* Mantém cada exportação visualmente idêntica ao componente renderizado. */
async function collectRenderedMarkup(element) {
  const bounds = element.getBoundingClientRect();
  const clone = element.cloneNode(true);
  copyRenderedStyles(element, clone);

  const originalImages = Array.from(element.querySelectorAll('img'));
  const clonedImages = Array.from(clone.querySelectorAll('img'));
  await Promise.all(originalImages.map(async (image, index) => {
    try {
      if (!image.complete) await image.decode();
      const imageCanvas = document.createElement('canvas');
      imageCanvas.width = image.naturalWidth;
      imageCanvas.height = image.naturalHeight;
      imageCanvas.getContext('2d').drawImage(image, 0, 0);
      clonedImages[index].src = imageCanvas.toDataURL('image/png');
    } catch {
      clonedImages[index].src = image.src;
    }
  }));

  clone.style.margin = '0';
  clone.style.width = `${bounds.width}px`;
  clone.style.height = `${bounds.height}px`;
  const css = (await collectPageStyles()).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const markup = new XMLSerializer().serializeToString(clone);
  return {
    bounds,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.width}" height="${bounds.height}" viewBox="0 0 ${bounds.width} ${bounds.height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml"><style>${css}</style>${markup}</div></foreignObject></svg>`
  };
}

async function downloadRenderedElement(element, filename) {
  if (!element) throw new Error('Elemento para exportação indisponível.');
  await document.fonts?.ready;
  const { svg } = await collectRenderedMarkup(element);
  const downloadUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  const link = document.createElement('a');
  link.download = filename;
  link.href = downloadUrl;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

function PostcardStudio({ participant, onDownload, completed, busy, canWrite, error }) {
  const postcardRef = useRef(null);
  const [theme, setTheme] = useState('chocolate');
  const [draftSignature, setSignature] = useState(null);
  const configuration = participant.steps?.find((step) => step.key === 'postcard')?.configuration;
  const signatureField = configuration ? configuration.field : 'signature';
  const signatureLimit = Math.min(POSTCARD_SIGNATURE_LIMIT, configuration?.maxLength ?? POSTCARD_SIGNATURE_LIMIT);
  const savedSignature = participant.progress?.steps?.postcard?.data?.[signatureField];
  const signature = draftSignature ?? savedSignature ?? (participant.name || '').slice(0, signatureLimit);
  const [notice, setNotice] = useState('');
  const [postcardImages, setPostcardImages] = useState(null);
  const [assetError, setAssetError] = useState(false);
  const [assetRetry, setAssetRetry] = useState(0);
  const [pendingSignature, setPendingSignature] = useState(null);
  const [png, setPng] = useState(null);
  const [pngError, setPngError] = useState(false);
  const [pngRetry, setPngRetry] = useState(0);
  const [openedSignature, setOpenedSignature] = useState(null);

  useEffect(() => {
    let active = true;
    preparePostcard().then((images) => {
      if (active) setPostcardImages(images);
    }).catch(() => {
      if (active) setAssetError(true);
    });
    return () => { active = false; };
  }, [assetRetry]);

  const printedSignature = signature.trim() || 'Família Leceira';
  const pngUrl = png?.theme === theme && png.signature === printedSignature ? png.url : null;
  const canSave = completed || (canWrite && Boolean(signature.trim()));
  useEffect(() => {
    if (!postcardImages) return undefined;
    let active = true;
    let url;
    setPng(null);
    setPngError(false);
    async function prepareImage() {
      try {
        const canvas = postcardRef.current;
        drawPostcard(canvas, { theme, signature: printedSignature, images: postcardImages });
        const blob = await createPostcardPng(canvas);
        if (!active) return;
        url = URL.createObjectURL(blob);
        setPng({ url, theme, signature: printedSignature });
      } catch {
        if (active) setPngError(true);
      }
    }
    prepareImage();
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [theme, printedSignature, postcardImages, pngRetry]);

  async function registerDownload(downloadedSignature) {
    setPendingSignature(downloadedSignature);
    setNotice('');
    const data = signatureField ? { [signatureField]: downloadedSignature } : {};
    if (await onDownload(data)) {
      setPendingSignature(null);
      setOpenedSignature(null);
      setNotice('Postal registado. Já podes avançar.');
    }
  }

  function onPngDownload(event) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!completed && window.matchMedia('(any-pointer: coarse)').matches) {
      // O gestor de descargas pode suspender a página. O registo é feito no regresso.
      setOpenedSignature(printedSignature);
      return;
    }
    // O navegador abre a ligação de download antes de a interface mudar de estado.
    window.setTimeout(() => {
      if (completed) setNotice('Se o download não abrir, usa «Abrir imagem» para guardar o postal.');
      else registerDownload(printedSignature);
    }, 0);
  }

  return (
    <section className="christmas-section christmas-studio" id="postal" aria-labelledby="studio-title">
      <div className="christmas-studio-grid">
        <div className="christmas-studio-intro">
          <div className="christmas-section-heading">
            <div><p className="christmas-kicker">O teu postal</p><h2 id="studio-title">Leva esta luz contigo.</h2></div>
            <p>Cria uma memória digital da tua participação e partilha-a com quem faz parte do teu Natal.</p>
          </div>
          <div className="christmas-controls">
            <fieldset>
              <legend>Escolhe um ambiente</legend>
              <div className="christmas-theme-options">
                {Object.entries(CARD_THEMES).map(([key, item]) => (
                  <button key={key} type="button" className={theme === key ? 'is-active' : ''} onClick={() => setTheme(key)}>
                    <span className={`theme-swatch ${item.className}`} /><strong>{item.label}</strong>
                  </button>
                ))}
              </div>
            </fieldset>
            <label>Assinatura do postal
              <input maxLength={signatureLimit} value={signature} aria-describedby="postcard-signature-length" onChange={(event) => setSignature(event.target.value)} />
              <small id="postcard-signature-length">{signature.length}/{signatureLimit} caracteres</small>
            </label>
            <div className="christmas-postcard-actions">
              {pngUrl && !busy && canSave ? (
                <a className="christmas-primary-button" href={pngUrl} download="postal-natal-leca-2026.png" onClick={onPngDownload}>Descarregar postal em PNG <span aria-hidden="true">↓</span></a>
              ) : (
                <button className="christmas-primary-button" type="button" disabled>{busy ? 'A registar a descarga…' : 'Descarregar postal em PNG'} <span aria-hidden="true">↓</span></button>
              )}
              {pngUrl && <a className="christmas-text-button christmas-postcard-preview" href={pngUrl} target="_blank" rel="noopener" onClick={() => setOpenedSignature(canSave && !completed ? printedSignature : null)}>Abrir imagem</a>}
              {openedSignature && !completed && !pendingSignature && canWrite && !busy && <button className="christmas-primary-button" type="button" onClick={() => registerDownload(openedSignature)}>Já guardei o postal <span aria-hidden="true">✓</span></button>}
              {openedSignature && !completed && !pendingSignature && <p className="christmas-postcard-save-tip">Se o PNG não aparecer nas descargas, usa «Abrir imagem» para o guardar. Depois, confirma aqui.</p>}
            </div>
            {assetError && <button className="christmas-text-button" type="button" onClick={() => {
              setAssetError(false);
              setAssetRetry((value) => value + 1);
            }}>Voltar a preparar a imagem</button>}
            {pngError && <button className="christmas-text-button" type="button" onClick={() => setPngRetry((value) => value + 1)}>Voltar a gerar o PNG</button>}
            {!assetError && !pngError && !pngUrl && <p className="christmas-form-notice" role="status">A preparar o postal…</p>}
            {!completed && pendingSignature && !busy && canWrite && <button className="christmas-primary-button" type="button" onClick={() => registerDownload(pendingSignature)}>Tentar registar novamente</button>}
            <p className="christmas-form-notice" role="status">{notice}</p>
            {error && <p className="christmas-form-notice" role="alert">{error}</p>}
          </div>
        </div>
        <div className="christmas-postcard-frame">
          <canvas ref={postcardRef} className="christmas-postcard" width={POSTCARD_WIDTH} height={POSTCARD_HEIGHT}
            role="img" aria-label={`Postal de Natal do Leça Futebol Clube, modelo ${CARD_THEMES[theme].label}. São os votos de ${printedSignature}.`} />
        </div>
      </div>
    </section>
  );
}

function WishWall({ participant, completed, onComplete, assigned, active, access, busy, canWrite, submissionError }) {
  const revealRef = useRef(null);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [wall, setWall] = useState({ items: [], totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [wish, setWish] = useState('');
  const [selectedWish, setSelectedWish] = useState(null);
  const ownWishId = participant.progress?.steps?.wish?.data?.wishId;
  const finalized = participant.participantStatus === 'Finalized';
  const wishLimit = Math.min(200, participant.steps?.find((step) => step.key === 'wish')?.configuration?.maxLength ?? 200);
  const ownIndex = wall.items.findIndex((item) => item.id === ownWishId);
  const selectedEntry = wall.items[selectedWish];

  useEffect(() => {
    if (!active) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    raffleApi.wishes(access, page, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      setWall({ items: response.content, totalPages: response.totalPages });
      setSelectedWish(null);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(raffleErrorMessage(failure));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [access, active, page, retry, finalized]);

  useEffect(() => {
    if (selectedWish === null) return undefined;

    function closeOnOutsideClick(event) {
      if (!revealRef.current?.contains(event.target)) setSelectedWish(null);
    }

    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [selectedWish]);

  async function submitWish(event) {
    event.preventDefault();
    if (completed || !wish.trim()) return;
    if (await onComplete(wish.trim())) {
      setWish('');
      setPage(1);
    }
  }

  return (
    <section className="christmas-wishes" id="desejos" aria-labelledby="wishes-title">
      <div className="christmas-wish-intro">
        <p className="christmas-kicker">Um céu feito de desejos</p>
        <h2 id="wishes-title">O que desejas para 2027?</h2>
        <p>Escreve algo para o Clube, para a vila ou para alguém que caminha contigo.</p>
        <form onSubmit={submitWish}>
          <label className="sr-only" htmlFor="wish-text">O teu desejo</label>
          <textarea id="wish-text" maxLength={wishLimit} value={wish} onChange={(event) => setWish(event.target.value)} placeholder="Em 2027, desejo que…" disabled={completed || busy || !canWrite} aria-describedby={submissionError ? 'wish-rules wish-error' : 'wish-rules'} />
          <p id="wish-rules" className="christmas-form-notice">O mural aceita referências ao Leça Futebol Clube. Se mencionares cores, usa branco e verde.</p>
          <div className="christmas-wish-meta"><span>{wish.length}/{wishLimit}</span><strong>✦ Em nome de {participant.name}</strong></div>
          <button className="christmas-primary-button" type="submit" disabled={completed || busy || !canWrite || !wish.trim()}>{completed ? 'Desejo entregue ✓' : busy ? 'A guardar…' : 'Entregar ao céu'} {!completed && <span>↑</span>}</button>
          {completed && <p className="christmas-form-notice" role="status">{ownIndex >= 0 ? 'O teu desejo está destacado nesta página do mural.' : finalized ? 'O teu desejo fica visível no mural após aprovação.' : 'Desejo guardado. Finaliza a participação para entrar no sorteio. O desejo fica visível no mural após aprovação.'}</p>}
          {submissionError && <p id="wish-error" className="christmas-form-notice" role="alert">{submissionError}</p>}
        </form>
      </div>
      <div className="christmas-wish-sky" aria-label="Desejos da comunidade">
        <WishStarsCanvas count={wall.items.length} highlightedIndices={ownIndex < 0 ? [] : [ownIndex]} selectedIndex={selectedWish} onSelect={setSelectedWish} />
        <p className="christmas-sky-hint"><span>✦</span> {assigned.toLocaleString('pt-PT')} estrelas atribuídas · Seleciona uma estrela para ler o desejo</p>
        <div className="christmas-wish-pages" aria-live="polite">
          {loading && <span>A carregar desejos…</span>}
          {!loading && error && <><span>{error}</span><button type="button" onClick={() => setRetry(retry + 1)}>Tentar novamente</button></>}
          {!loading && !error && !wall.items.length && <span>Ainda não há desejos publicados.</span>}
          {!error && wall.totalPages > 1 && <>
            <button type="button" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
            <span>{page} / {wall.totalPages}</span>
            <button type="button" disabled={loading || page >= wall.totalPages} onClick={() => setPage(page + 1)}>Seguinte</button>
          </>}
        </div>
        {selectedEntry && (
          <article ref={revealRef} className="christmas-wish-reveal" aria-live="polite">
            <button type="button" onClick={() => setSelectedWish(null)} aria-label="Fechar desejo">×</button>
            <span aria-hidden="true">✦</span>
            <p>“{selectedEntry.text}”</p>
            {selectedEntry.displayName && <small>— {selectedEntry.displayName}</small>}
            {selectedEntry.isDecorative && <small>Estrela decorativa</small>}
          </article>
        )}
      </div>
    </section>
  );
}

function DrawResultsPage({ result, campaign, access, onReturn }) {
  return (
    <main className="christmas-page christmas-draw-page">
      <header className="christmas-header">
        <a href="/" className="christmas-brand" aria-label="Leça Futebol Clube — página inicial"><img src="/images/leca.png" alt="" /><span>LEÇA FUTEBOL CLUBE</span></a>
      </header>
      <section className="christmas-draw-screen" aria-labelledby="draw-title">
        <FestiveDecor />
        <div className="christmas-draw-screen-copy">
          <p className="christmas-kicker"><span /> Resultados publicados · {formatDate(result.publishedAt, campaign.timeZone)}</p>
          <h1 id="draw-title">JÁ TEMOS<br /><em>VENCEDORES.</em></h1>
          <p>{result.publicationNotice || 'Os titulares dos números sorteados serão contactados através do e-mail indicado na participação.'}</p>
        </div>
        <div className="christmas-draw-winners" aria-label="Resultados do sorteio" aria-live="polite">
          {result.results.map((winner) => (
            <article key={`${winner.winningSeries}-${winner.winningNumber}-${winner.prizeTitle}-${winner.place}`}>
              <span>{winner.winningSeries === 'light' ? 'Luz vencedora' : winner.winningSeries === 'star' ? 'Estrela vencedora' : 'Número vencedor'}</span>
              <strong>#{winner.winningNumber.toLocaleString('pt-PT')}</strong>
              <p>{winner.prizeTitle}</p>
              {winner.prizeDescription && <p>{winner.prizeDescription}</p>}
              <PrizeImage path={winner.imageUrl} alt={winner.prizeImageAltText} access={access} />
            </article>
          ))}
        </div>
        <button className="christmas-draw-return" type="button" onClick={onReturn}>Voltar ao início da experiência <span>↺</span></button>
        <div className="christmas-season-ribbon" aria-hidden="true"><span>Leça Futebol Clube</span><i>✦</i><span>1912</span><i>✦</i><span>Leça da Palmeira</span></div>
      </section>
    </main>
  );
}

function JourneyIntro({ campaign, access, participation, result, resultError, onStart, onResults, canWrite }) {
  const finalized = participation?.participantStatus === 'Finalized';
  const actionLabel = result ? 'Ver resultados do sorteio'
    : finalized ? 'Ver a minha participação'
      : participation ? 'Retomar a experiência' : 'Começar a experiência';
  return (
    <section className="christmas-journey-intro" id="inicio" aria-labelledby="journey-title">
      <FestiveDecor />
      <div className="christmas-journey-intro-copy">
        <p className="christmas-kicker"><span /> Natal 2026 · Leça Futebol Clube</p>
        <p className="christmas-season-script">Boas Festas</p>
        <h1 id="journey-title">ESTE NATAL,<br /><em>O LEÇA BRILHA CONTIGO.</em></h1>
        {(result || canWrite || finalized) && <button className="christmas-primary-button christmas-intro-action" type="button" onClick={result ? onResults : onStart}>
          {actionLabel} <span aria-hidden="true">→</span>
        </button>}
        <p>Cada leceiro deixa uma luz, leva uma memória e entrega um desejo ao universo leceiro. No final, a tua luz e a tua estrela dão-te duas oportunidades de ganhar.</p>
        {campaign.participationOpenAt && campaign.participationCloseAt && <p>Participações de {formatDate(campaign.participationOpenAt, campaign.timeZone)} a {formatDate(campaign.participationCloseAt, campaign.timeZone)}.</p>}
        {!canWrite && !result && <p>{campaign.remaining === 0 && campaign.isParticipationOpen ? 'Limite de participações atingido.' : campaign.status === 'Open' ? 'As participações ainda não abriram.' : 'Participações encerradas. A aguardar publicação dos resultados.'}</p>}
        {resultError && <p role="status">{resultError}</p>}
      </div>
      <div className="christmas-journey-map" aria-label="A experiência tem quatro passos">
        <article><Icon>01</Icon><div><h2>Acender</h2><p>Acende uma luz e recebe o teu primeiro número.</p></div></article>
        <article><Icon>02</Icon><div><h2>Personalizar</h2><p>Cria o teu cartão de Boas Festas e descarrega-o para partilhar.</p></div></article>
        <article><Icon>03</Icon><div><h2>Desejar</h2><p>Entrega um desejo e recebe o número da tua estrela.</p></div></article>
        <article><Icon>04</Icon><div><h2>Premiar</h2><p>{campaign.scheduledDrawAt ? `Extração prevista para ${formatDate(campaign.scheduledDrawAt, campaign.timeZone)}.` : 'Os números das participações finalizadas entram no sorteio.'}</p>{campaign.prizes.map((prize) => <div className="christmas-raffle-prize" key={prize.id}><PrizeImage path={prize.imageUrl} alt={prize.imageAltText} access={access} /><p>{prize.title}</p></div>)}</div></article>
      </div>
      <div className="christmas-season-ribbon" aria-hidden="true"><span>Leça Futebol Clube</span><i>✦</i><span>1912</span><i>✦</i><span>Leça da Palmeira</span></div>
    </section>
  );
}

function ExperienceComplete({ participation, session, campaign, onReturn }) {
  const lightCardRef = useRef(null);
  const starCardRef = useRef(null);
  const [cards, setCards] = useState(null);
  const [cardError, setCardError] = useState('');
  const [retry, setRetry] = useState(0);
  const [downloadNotice, setDownloadNotice] = useState('');
  const participant = cards ?? participation;
  const lightNumber = entryNumber(participant, 'light') ?? entryNumber(participant, 'general');
  const starNumber = entryNumber(participant, 'star');
  const lightPrize = campaign.prizes.find((prize) => prize.eligibleSeries === 'light' || prize.eligibleSeries === 'general');
  const starPrize = campaign.prizes.find((prize) => prize.eligibleSeries === 'star');

  useEffect(() => {
    const controller = new AbortController();
    setCardError('');
    raffleApi.cards(session, controller.signal).then((value) => {
      if (!controller.signal.aborted) setCards(value);
    }).catch((failure) => {
      if (!controller.signal.aborted) setCardError(raffleErrorMessage(failure));
    });
    return () => controller.abort();
  }, [session, retry]);

  async function downloadCard(kind) {
    const isLight = kind === 'light';
    try {
      await downloadRenderedElement(
        isLight ? lightCardRef.current : starCardRef.current,
        isLight ? `cartao-luz-${lightNumber}-lfc.svg` : `cartao-estrela-${starNumber}-lfc.svg`
      );
      setDownloadNotice(`Cartão da ${isLight ? 'luz' : 'estrela'} descarregado com sucesso.`);
    } catch (error) {
      console.error('Falha ao exportar o cartão do sorteio.', error);
      setDownloadNotice(`Não foi possível descarregar o cartão da ${isLight ? 'luz' : 'estrela'}. Tenta novamente.`);
    }
  }

  return (
    <section className="christmas-experience-complete" id="conclusao" aria-labelledby="complete-title">
      <FestiveDecor />
      <div className="christmas-complete-copy">
        <p className="christmas-kicker"><span /> Participação concluída</p>
        <h1 id="complete-title">A tua experiência<br /><em>ficou completa.</em></h1>
        <p>{participant.name}, guarda {starNumber != null ? 'os teus números' : 'o teu número'} para o sorteio.{campaign.scheduledDrawAt && <> Extração prevista para <strong>{formatDate(campaign.scheduledDrawAt, campaign.timeZone)}</strong>.</>}</p>
        <button className="christmas-text-button" type="button" onClick={onReturn}>Voltar ao início <span>↺</span></button>
      </div>
      <div className="christmas-prize-grid">
        {lightNumber != null && <article ref={lightCardRef} className="christmas-prize-card">
          <div className="christmas-entry-number"><span>{entryNumber(participant, 'light') == null ? 'O TEU NÚMERO' : 'A TUA LUZ'}</span><strong>#{lightNumber.toLocaleString('pt-PT')}</strong></div>
          <div className="christmas-prize-participant"><strong>{participant.name || 'Leceiro'}</strong><span>{participant.email}</span></div>
          <p>{entryNumber(participant, 'light') == null ? 'SORTEIO' : 'SORTEIO DA LUZ'}</p>
          <h2>{lightPrize?.title}</h2>
          <small>O teu número dá-te acesso a este sorteio.</small>
          <button type="button" disabled={!cards} onClick={() => downloadCard('light')}>Descarregar cartão <span>↓</span></button>
        </article>}
        {starNumber != null && <article ref={starCardRef} className="christmas-prize-card">
          <div className="christmas-entry-number"><span>A TUA ESTRELA</span><strong>#{starNumber.toLocaleString('pt-PT')}</strong></div>
          <div className="christmas-prize-participant"><strong>{participant.name || 'Leceiro'}</strong><span>{participant.email}</span></div>
          <p>SORTEIO DA ESTRELA</p>
          <h2>{starPrize?.title}</h2>
          <small>A estrela que inseriste dá-te acesso a este sorteio.</small>
          <button type="button" disabled={!cards} onClick={() => downloadCard('star')}>Descarregar cartão <span>↓</span></button>
        </article>}
      </div>
      {cardError && <p role="alert">{cardError} <button type="button" onClick={() => setRetry(retry + 1)}>Tentar novamente</button></p>}
      {!cards && !cardError && <p role="status">A preparar os cartões…</p>}
      <p className="christmas-complete-notice" role="status">{downloadNotice}</p>
      <div className="christmas-season-ribbon" aria-hidden="true"><span>Leça Futebol Clube</span><i>✦</i><span>1912</span><i>✦</i><span>Leça da Palmeira</span></div>
    </section>
  );
}

function ChristmasAccessGate({ onAccess, notice, hasParticipation }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submitAccessCode(event) {
    event.preventDefault();
    const cleanCode = code.trim();
    if (!cleanCode) {
      setError('Introduz o código de acesso.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const grant = await raffleApi.access(cleanCode);
      onAccess(grant);
    } catch (failure) {
      setError(raffleErrorMessage(failure));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="christmas-access-gate">
      <section className="christmas-access-card" aria-labelledby="christmas-access-title">
        <div className="christmas-access-heading">
          <img src="/images/leca.png" alt="Leça FC" className="christmas-access-logo" />
          <h1 id="christmas-access-title">Área Reservada</h1>
          <p>{hasParticipation ? 'Já começaste a experiência neste navegador. Introduz o código de acesso para a retomar.' : 'Introduz o teu código de acesso para entrar na área reservada do Universo Leça.'}</p>
        </div>
        <form className="christmas-access-form" onSubmit={submitAccessCode} noValidate>
          <label className="sr-only" htmlFor="christmas-access-code">Código de acesso</label>
          <input
            id="christmas-access-code"
            className="christmas-access-input"
            type="text"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            maxLength="20"
            autoComplete="off"
            spellCheck="false"
            autoFocus
            aria-describedby={error ? 'christmas-access-error' : undefined}
            aria-invalid={Boolean(error)}
            placeholder="Código de acesso"
          />
          {notice && <p role="status">{notice}</p>}
          {error && <p id="christmas-access-error" className="christmas-access-error" role="alert">{error}</p>}
          <button className="christmas-access-submit" type="submit" disabled={loading}>{loading ? 'A verificar…' : 'Entrar'}</button>
        </form>
      </section>
    </main>
  );
}

function nextSlideFor(participation) {
  if (participation?.participantStatus === 'Finalized') return 4;
  return { light: 1, postcard: 2, wish: 3 }[participation?.nextStep] ?? (participation?.canFinalize ? 3 : 1);
}

function activeGrant() {
  const grant = readRaffleSession('access');
  return grant && Date.parse(grant.expiresAt) > Date.now() ? grant : null;
}

export default function ChristmasPage() {
  const [grant, setGrant] = useState(activeGrant);
  const [session, setSession] = useState(() => readRaffleParticipant()?.participantToken);
  const [campaign, setCampaign] = useState(null);
  const [requiresAccess, setRequiresAccess] = useState(false);
  const [campaignError, setCampaignError] = useState('');
  const [result, setResult] = useState(null);
  const [resultError, setResultError] = useState('');
  const [showResults, setShowResults] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [participation, setParticipation] = useState(null);
  const [pending, setPending] = useState(() => readRaffleSession('pending'));
  const [draft, setDraft] = useState(() => pending?.body ?? { name: '', email: '' });
  const [restoring, setRestoring] = useState(Boolean(session));
  const [restoreError, setRestoreError] = useState('');
  const [stage, setStage] = useState('closed');
  const [activeSlide, setActiveSlide] = useState(0);
  const [showMilestone, setShowMilestone] = useState(false);
  const [accessNotice, setAccessNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const resyncingStep = useRef(false);
  const touchStartX = useRef(null);
  const previousVisualTotal = useRef(null);
  const access = grant?.accessToken;

  const participant = participation ?? draft;
  const lightNumber = entryNumber(participation, 'light');
  const participationLights = campaign?.seriesCounts?.find((item) => item.series === 'light')?.assigned ?? 0;
  const decorativeLights = campaign?.decorativeLightCount ?? 0;
  const lightCount = participationLights + decorativeLights;
  const starCount = campaign?.seriesCounts?.find((item) => item.series === 'star')?.assigned ?? 0;
  const lightStep = (participation?.steps ?? campaign?.steps)?.find((step) => step.key === 'light');
  const [foundation = FOUNDATION_LIGHTS, fullyLit = MAX_LIGHTS] = lightStep?.configuration?.visualMilestones ?? [];
  const milestone = lightCount >= foundation;
  const drawingCount = lightCount >= fullyLit ? MAX_LIGHTS : milestone
    ? FOUNDATION_LIGHTS + (MAX_LIGHTS - FOUNDATION_LIGHTS) * (lightCount - foundation) / (fullyLit - foundation)
    : FOUNDATION_LIGHTS * lightCount / foundation;
  const completed = participation?.completedSteps ?? [];
  const finalized = participation?.participantStatus === 'Finalized';
  // A API calcula este estado com o período da campanha e o relógio do servidor.
  const canWrite = campaign?.isParticipationOpen === true;
  const canStart = canWrite && (campaign.remaining !== 0 || Boolean(pending));
  const canEnterSlide = canStart || Boolean(participation && (canWrite || finalized));
  const maxAccessibleSlide = finalized ? 4 : completed.includes('postcard') ? 3 : completed.includes('light') ? 2 : canEnterSlide ? 1 : 0;
  const currentStepComplete = activeSlide === 0 ? canEnterSlide
    : activeSlide === 1 ? completed.includes('light')
    : activeSlide === 2 ? completed.includes('postcard')
    : activeSlide === 3 && (finalized || (canWrite && participation?.canFinalize));

  function goToSlide(index) {
    const next = Math.min(maxAccessibleSlide, Math.max(0, index));
    setActiveSlide(next);
    window.history.replaceState(null, '', `#${slideHashes[next]}`);
  }

  function expireAccess() {
    saveRaffleSession('access', null);
    setGrant(null);
    setCampaign(null);
    setResult(null);
    setShowResults(true);
    setRequiresAccess(true);
    setAccessNotice('Valida novamente o código de acesso.');
  }

  function clearParticipant(failure) {
    saveRaffleParticipant(null);
    setSession(undefined);
    setParticipation(null);
    setStage('closed');
    setActiveSlide(0);
    setError(raffleErrorMessage(failure));
  }

  useEffect(() => {
    document.documentElement.lang = 'pt';
    document.body.dataset.designMode = 'christmas';
    document.body.dataset.page = 'christmas';
    let robotsMeta = document.querySelector('meta[name="robots"]');
    const previousRobotsContent = robotsMeta?.getAttribute('content') || null;
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = 'noindex, nofollow, noarchive';
    return () => {
      delete document.body.dataset.designMode;
      delete document.body.dataset.page;
      if (previousRobotsContent === null) robotsMeta.remove();
      else robotsMeta.content = previousRobotsContent;
    };
  }, []);

  useEffect(() => {
    document.title = campaign?.title || 'Acesso reservado · Universo Leça';
  }, [campaign?.title]);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function loadCampaign() {
      if (loading) return;
      loading = true;
      try {
        const value = await raffleApi.campaign(access, controller.signal);
        if (controller.signal.aborted) return;
        setCampaign(value);
        setRequiresAccess(false);
        setCampaignError('');
        try {
          const published = await raffleApi.results(access, controller.signal);
          if (!controller.signal.aborted) {
            setResult(published);
            setResultError('');
          }
        } catch (failure) {
          if (controller.signal.aborted) return;
          if (failure.code === 'ACCESS_CODE_REQUIRED') throw failure;
          setResultError(failure.code === 'RESULTS_NOT_PUBLISHED' ? '' : raffleErrorMessage(failure));
        }
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (failure.code === 'ACCESS_CODE_REQUIRED') {
          if (access) expireAccess();
          else setRequiresAccess(true);
        } else {
          setCampaignError(raffleErrorMessage(failure));
        }
      } finally {
        loading = false;
      }
    }
    loadCampaign();
    const timer = window.setInterval(loadCampaign, 45000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [access, refresh]);

  useEffect(() => {
    if (!grant) return undefined;
    const timer = window.setTimeout(expireAccess, Math.max(0, Date.parse(grant.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [grant]);

  useEffect(() => {
    if (!session || !restoring) return undefined;
    const controller = new AbortController();
    raffleApi.me(session, controller.signal).then((value) => {
      if (controller.signal.aborted) return;
      setParticipation(value);
      if (resyncingStep.current) {
        setActiveSlide(nextSlideFor(value));
        resyncingStep.current = false;
      }
      setRestoring(false);
      setRestoreError('');
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      if (['PARTICIPANT_SESSION_INVALID', 'PARTICIPANT_SESSION_EXPIRED'].includes(failure.code)) {
        clearParticipant(failure);
        setRestoring(false);
      } else {
        setRestoreError(raffleErrorMessage(failure));
      }
    });
    return () => controller.abort();
  }, [session, restoring, refresh]);

  useEffect(() => {
    if (campaign && !canWrite && !finalized) {
      setStage('closed');
      setActiveSlide(0);
    }
  }, [campaign, canWrite, finalized]);

  useEffect(() => {
    if (!campaign) return;
    const previous = previousVisualTotal.current;
    previousVisualTotal.current = lightCount;
    if (activeSlide === 1 && previous !== null && previous < foundation && milestone) {
      setShowMilestone(true);
    }
  }, [campaign, activeSlide, lightCount, foundation, milestone]);

  async function perform(action) {
    if (writing.current) return false;
    writing.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      return true;
    } catch (failure) {
      setError(raffleErrorMessage(failure));
      if (failure.code === 'ACCESS_CODE_REQUIRED') expireAccess();
      if (['PARTICIPANT_SESSION_INVALID', 'PARTICIPANT_SESSION_EXPIRED'].includes(failure.code)) clearParticipant(failure);
      if (['STEP_OUT_OF_ORDER', 'REQUIRED_STEPS_INCOMPLETE'].includes(failure.code)) {
        resyncingStep.current = true;
        setRestoring(true);
      }
      if (['RAFFLE_CLOSED', 'RAFFLE_NOT_OPEN', 'PARTICIPANT_LIMIT_REACHED'].includes(failure.code)) {
        setRefresh((value) => value + 1);
      }
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function resumeParticipation(value) {
    const next = nextSlideFor(value);
    setActiveSlide(next);
    setStage(next === 1 ? 'ignite' : 'closed');
    window.history.replaceState(null, '', `#${slideHashes[next]}`);
  }

  function createParticipant(body) {
    return perform(async () => {
      setDraft(body);
      const sameSubmission = pending?.body.name === body.name && pending.body.email === body.email;
      const key = sameSubmission ? pending.key : crypto.randomUUID();
      const request = { key, body };
      setPending(request);
      saveRaffleSession('pending', request);
      let response;
      try {
        response = await raffleApi.create(access, campaign.mode, body, key);
      } catch (failure) {
        if (failure.status >= 400 && failure.status < 500 &&
            ![401, 403, 408, 429].includes(failure.status)) {
          saveRaffleSession('pending', null);
          setPending(null);
        }
        if (failure.code === 'EMAIL_ALREADY_REGISTERED') {
          const saved = readRaffleParticipant();
          const existing = saved ? await raffleApi.me(saved.participantToken).catch(() => null) : null;
          if (existing?.email?.toLowerCase() === body.email.toLowerCase()) {
            setSession(saved.participantToken);
            setParticipation(existing);
            resumeParticipation(existing);
          } else {
            setStage('existing');
          }
          return;
        }
        throw failure;
      }
      saveRaffleParticipant({ participantToken: response.participantToken, expiresAt: response.expiresAt });
      saveRaffleSession('pending', null);
      setPending(null);
      setSession(response.participantToken);
      setParticipation(response.participation);
      resumeParticipation(response.participation);
      setRefresh((value) => value + 1);
    });
  }

  function saveStep(step, data) {
    return perform(async () => {
      let value;
      try {
        value = await raffleApi.step(session, step, data);
      } catch (failure) {
        const uncertain = !failure.status || failure.status >= 500 || failure.status === 408;
        if (step !== 'postcard' || !uncertain) throw failure;
        value = await raffleApi.me(session).catch(() => null);
        if (!value?.completedSteps?.includes(step)) throw failure;
      }
      setParticipation(value);
      if (step === 'light') {
        setStage('closed');
      }
      setRefresh((current) => current + 1);
    });
  }

  function forward() {
    if (activeSlide !== 3 || finalized) {
      goToSlide(activeSlide + 1);
      return;
    }
    if (!participation?.canFinalize || !canWrite) return;
    perform(async () => {
      const value = await raffleApi.finalize(session);
      setParticipation(value);
      if (value.participantStatus !== 'Finalized') throw new Error('Finalização pendente');
      setActiveSlide(4);
      window.history.replaceState(null, '', '#conclusao');
      setRefresh((current) => current + 1);
    });
  }

  if (!campaign && requiresAccess && !access) {
    return <ChristmasAccessGate notice={accessNotice || error} hasParticipation={Boolean(session)} onAccess={(value) => {
      saveRaffleSession('access', value);
      setCampaignError('');
      setGrant(value);
    }} />;
  }

  if (!campaign || restoring) {
    const loadError = campaignError || restoreError;
    return (
      <main className="christmas-access-gate">
        <section className="christmas-access-card christmas-raffle-status" aria-labelledby="christmas-loading-title">
          <img className="christmas-raffle-status-logo" src="/images/leca.png" alt="Leça Futebol Clube" />
          <h1 id="christmas-loading-title">Experiência de Natal</h1>
          <p role={loadError ? 'alert' : 'status'}>
            {!loadError && <span className="christmas-raffle-spinner" aria-hidden="true" />}
            {loadError || 'A carregar…'}
          </p>
          {loadError && <button className="christmas-access-submit" type="button" onClick={() => {
            setCampaignError('');
            setRestoreError('');
            setRefresh((value) => value + 1);
          }}>Tentar novamente</button>}
        </section>
      </main>
    );
  }

  if (result && showResults) {
    return <DrawResultsPage result={result} campaign={campaign} access={access} onReturn={() => {
      setShowResults(false);
      goToSlide(0);
    }} />;
  }

  return (
    <main className={`christmas-page${milestone ? ' has-milestone' : ''}`}>
      <header className="christmas-header">
        <a href="/" className="christmas-brand" aria-label="Leça Futebol Clube — página inicial"><img src="/images/leca.png" alt="" /><span>LEÇA FUTEBOL CLUBE</span></a>
        <nav className="christmas-journey-nav" aria-label="Navegação da experiência">
          {slideLabels.map((label, index) => <button key={label} type="button" className={activeSlide === index ? 'is-active' : ''} disabled={index > maxAccessibleSlide || busy || (index !== 0 && !canWrite && !finalized)} onClick={() => goToSlide(index)} aria-label={index > maxAccessibleSlide ? `${label} — bloqueado` : label}><span>{index === 0 ? 'I' : `0${index}`}</span>{label}</button>)}
        </nav>
      </header>

      <div
        className="christmas-carousel"
        role="region"
        aria-roledescription="carrossel"
        aria-label="Experiência de Natal do Leça"
        onKeyDown={(event) => {
          if (event.target.closest('input, textarea, button')) return;
          if (event.key === 'ArrowLeft') goToSlide(activeSlide - 1);
          if (event.key === 'ArrowRight' && activeSlide !== 3 && currentStepComplete) forward();
        }}
        onTouchStart={(event) => { touchStartX.current = event.touches[0].clientX; }}
        onTouchEnd={(event) => {
          if (touchStartX.current === null) return;
          const distance = touchStartX.current - event.changedTouches[0].clientX;
          if (distance < -55) goToSlide(activeSlide - 1);
          if (distance > 55 && activeSlide !== 3 && currentStepComplete) forward();
          touchStartX.current = null;
        }}
      >
        <div className="christmas-carousel-track" style={{ transform: `translateX(-${activeSlide * 100}%)` }}>
          <div className="christmas-carousel-slide" aria-hidden={activeSlide !== 0} inert={activeSlide !== 0}>
            <JourneyIntro campaign={campaign} access={access} participation={participation} result={result} resultError={resultError || campaignError} canWrite={canStart || Boolean(participation && canWrite)} onStart={() => participation ? resumeParticipation(participation) : goToSlide(1)} onResults={() => setShowResults(true)} />
          </div>
          <div className="christmas-carousel-slide" aria-hidden={activeSlide !== 1} inert={activeSlide !== 1}>
      <section className="christmas-hero christmas-village-hero" id="acender" aria-labelledby="christmas-title">
        <FestiveDecor />
        <div
          className="christmas-village-scene"
          aria-label={`${lightCount.toLocaleString('pt-PT')} luzes acesas`}
        >
          <ChristmasMessageLightsCanvas count={drawingCount} milestone={milestone} />
          <div className={`christmas-new-year-reveal${milestone ? ' is-visible' : ''}`} aria-hidden={!milestone}>
            <span>E BOM ANO</span>
            <strong>2027</strong>
          </div>
        </div>
        <div className="christmas-hero-copy">
          <p className="christmas-kicker"><span /> Natal 2026 · Leça Futebol Clube</p>
          <p className="christmas-season-script">Boas Festas</p>
          <h1 id="christmas-title">ACENDE<br />A LUZ <em>DO LEÇA</em></h1>
          <p>Há coisas que não se embrulham. Sentem-se. Este Natal, cada leceiro acende uma parte de nós.</p>
          <div className="christmas-hero-actions">
            <button className="christmas-primary-button" type="button" onClick={() => setStage(participation ? 'ignite' : 'form')} disabled={busy || !canWrite || lightNumber != null}>{lightNumber != null ? `Luz ${lightNumber.toLocaleString('pt-PT')} acesa ✓` : 'Acender a minha luz'} {lightNumber == null && <span>→</span>}</button>
          </div>
        </div>

        <div className="christmas-counter christmas-village-counter" aria-live="polite">
          <span>{lightCount >= fullyLit ? 'LFC totalmente iluminado' : milestone ? 'A iluminar o LFC' : 'Luzes acesas'}</span>
          <strong>{lightCount.toLocaleString('pt-PT')}</strong>
          {!!decorativeLights && <small>{participationLights.toLocaleString('pt-PT')} de participação · {decorativeLights.toLocaleString('pt-PT')} decorativas</small>}
          <small>{lightCount >= fullyLit
            ? 'O Leça brilha por inteiro'
            : milestone
              ? `${(fullyLit - lightCount).toLocaleString('pt-PT')} luzes para completar o LFC`
              : 'Cada luz aproxima-nos da mensagem completa'}</small>
        </div>
        <div className="christmas-season-ribbon" aria-hidden="true"><span>Leça Futebol Clube</span><i>✦</i><span>1912</span><i>✦</i><span>Leça da Palmeira</span></div>
      </section>
          </div>
          <div className="christmas-carousel-slide" aria-hidden={activeSlide !== 2} inert={activeSlide !== 2}>
            <PostcardStudio participant={participant} completed={completed.includes('postcard')} busy={busy} canWrite={canWrite} error={activeSlide === 2 ? error : ''} onDownload={(data) => saveStep('postcard', data)} />
          </div>
          <div className="christmas-carousel-slide" aria-hidden={activeSlide !== 3} inert={activeSlide !== 3}>
            <WishWall participant={participant} completed={completed.includes('wish')} assigned={starCount} active={activeSlide === 3} access={access} busy={busy} canWrite={canWrite} submissionError={activeSlide === 3 ? error : ''} onComplete={(wish) => saveStep('wish', { text: wish })} />
          </div>
          <div className="christmas-carousel-slide" aria-hidden={activeSlide !== 4} inert={activeSlide !== 4}>
            {finalized && <ExperienceComplete participation={participation} session={session} campaign={campaign} onReturn={() => goToSlide(0)} />}
          </div>
        </div>

        <nav className="christmas-carousel-controls" aria-label="Controlos do carrossel">
          <button type="button" onClick={() => goToSlide(activeSlide - 1)} disabled={activeSlide === 0} aria-label="Etapa anterior">←</button>
          <div className="christmas-carousel-progress" aria-live="polite">
            <span>{activeSlide === 0 ? 'INÍCIO' : activeSlide === 4 ? 'CONCLUSÃO' : `PASSO 0${activeSlide}`}</span>
            <strong>{slideLabels[activeSlide]}</strong>
            {activeSlide === 3 && participation?.canFinalize && <small>Finaliza a participação para entrar no sorteio</small>}
            {activeSlide > 0 && activeSlide < 4 && !currentStepComplete && <small>Conclui este passo para avançar</small>}
            <i><b style={{ width: `${((activeSlide + 1) / slideLabels.length) * 100}%` }} /></i>
          </div>
          {activeSlide < slideLabels.length - 1
            ? <button type="button" onClick={forward} disabled={busy || !currentStepComplete} aria-label={activeSlide === 3 && !finalized ? 'Finalizar participação' : 'Etapa seguinte'}>{activeSlide === 3 && !finalized ? '✓' : '→'}</button>
            : <button type="button" onClick={() => goToSlide(0)} aria-label="Voltar ao início">↺</button>}
        </nav>
      </div>

      {error && stage === 'closed' && activeSlide < 2 && <p className="christmas-raffle-notice" role="alert">{error}</p>}
      <ParticipationPanel stage={stage} setStage={(next) => {
        setError('');
        setStage(next);
      }} participant={participant} setParticipant={setDraft} busy={busy} error={error} onCreate={createParticipant} onLight={() => saveStep('light', {})} onReturnHome={() => {
        setStage('closed');
        goToSlide(0);
      }} />
      {showMilestone && <Milestone onClose={() => { setShowMilestone(false); document.querySelector('.christmas-village-scene')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} />}
    </main>
  );
}
