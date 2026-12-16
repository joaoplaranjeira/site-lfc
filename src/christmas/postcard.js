export const POSTCARD_WIDTH = 1754;
export const POSTCARD_HEIGHT = 2480;
export const POSTCARD_SIGNATURE_LIMIT = 24;

const VOTES_LABEL = 'SÃO OS VOTOS DE';
const VOTES_FONT = '"League Spartan", sans-serif';

const POSTCARD_ASSETS = {
  chocolate: '/images/christmas/casa-de-chocolate.png',
  stadium: '/images/christmas/estadio-snow-globe.png',
  emblem: '/images/christmas/simbolo-leca.png'
};

const PERSONALIZATION = {
  chocolate: { color: '#004232', rule: 'rgba(0,66,50,.34)' },
  stadium: { color: '#f5efdf', rule: 'rgba(245,239,223,.42)' },
  emblem: { color: '#004232', rule: 'rgba(0,66,50,.34)' }
};

let assetsPromise;

function loadImage(src) {
  const image = new Image();
  image.src = src;
  return image.decode().then(() => image);
}

export function preparePostcard() {
  assetsPromise ??= (async () => {
    const entries = await Promise.all(Object.entries(POSTCARD_ASSETS).map(async ([key, src]) => [key, await loadImage(src)]));
    await Promise.all([
      document.fonts?.load(`500 29px ${VOTES_FONT}`, VOTES_LABEL).catch(() => {}),
      document.fonts?.load(`600 58px ${VOTES_FONT}`, 'Família Leceira').catch(() => {})
    ]);
    return Object.fromEntries(entries);
  })().catch((error) => {
    assetsPromise = undefined;
    throw error;
  });
  return assetsPromise;
}

export function drawPostcard(canvas, { theme, signature, images }) {
  const ctx = canvas.getContext('2d');
  const image = images[theme];
  const personalization = PERSONALIZATION[theme];
  const middle = POSTCARD_WIDTH / 2;

  ctx.clearRect(0, 0, POSTCARD_WIDTH, POSTCARD_HEIGHT);
  ctx.drawImage(image, 0, 0, POSTCARD_WIDTH, POSTCARD_HEIGHT);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = personalization.color;
  ctx.font = `500 29px ${VOTES_FONT}`;
  ctx.fillText(VOTES_LABEL, middle, 2144, 1250);
  const signatureWidth = 1070;
  const signatureFont = (size) => `600 ${size}px ${VOTES_FONT}`;
  ctx.font = signatureFont(58);
  const measuredWidth = ctx.measureText(signature).width;
  if (measuredWidth > signatureWidth) {
    ctx.font = signatureFont(Math.floor(58 * signatureWidth / measuredWidth));
  }
  ctx.fillText(signature, middle, 2232, signatureWidth);

  ctx.strokeStyle = personalization.rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(310, 2085);
  ctx.lineTo(1444, 2085);
  ctx.moveTo(310, 2300);
  ctx.lineTo(1444, 2300);
  ctx.stroke();
}

export function createPostcardPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.size) resolve(blob);
      else reject(new Error('Não foi possível gerar a imagem do postal.'));
    }, 'image/png');
  });
}
