export const POSTCARD_WIDTH = 1080;
export const POSTCARD_HEIGHT = 1350;

const GOLD = '#e8c575';
let assetsPromise;

export function preparePostcard() {
  assetsPromise ??= (async () => {
    const logo = new Image();
    logo.src = '/images/leca.png';
    await Promise.all([
      logo.decode(),
      document.fonts?.load('900 1em Poppins').catch(() => {}),
      document.fonts?.load('italic 600 1em "Cormorant Garamond"').catch(() => {}),
      document.fonts?.load('600 1em Poppins').catch(() => {})
    ]);
    return logo;
  })().catch((error) => {
    assetsPromise = undefined;
    throw error;
  });
  return assetsPromise;
}

export function drawPostcard(canvas, { theme, line, signature, logo }) {
  const ctx = canvas.getContext('2d');
  const w = POSTCARD_WIDTH;
  const h = POSTCARD_HEIGHT;
  const middle = w / 2;
  const background = ctx.createLinearGradient(0, 0, w, h);
  const colors = {
    classic: ['#031b17', '#086754'],
    football: ['#063b2e', '#021b16'],
    leca: ['#071f2b', '#031416']
  };
  colors[theme].forEach((color, index) => background.addColorStop(index, color));
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);
  if (theme === 'football') {
    ctx.fillStyle = 'rgba(255,255,255,.035)';
    for (let x = 0; x < w; x += 200) ctx.fillRect(x, 0, 100, h);
  } else if (theme === 'leca') {
    ctx.fillStyle = '#087167';
    ctx.fillRect(0, 820, w, 128);
  }

  const glow = ctx.createRadialGradient(745, 300, 12, 745, 300, 330);
  glow.addColorStop(0, 'rgba(232,197,117,.25)');
  glow.addColorStop(1, 'rgba(232,197,117,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 36; i += 1) {
    ctx.fillStyle = i % 4 === 0 ? 'rgba(232,197,117,.35)' : 'rgba(255,255,255,.13)';
    ctx.beginPath();
    ctx.arc(65 + (i * 181) % 950, 130 + (i * 97) % 900, i % 4 === 0 ? 3 : 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function rule(x1, y, x2) {
    ctx.strokeStyle = 'rgba(232,197,117,.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
  }

  function text(value, x, y, font, color, maxWidth) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, maxWidth);
  }

  ctx.strokeStyle = 'rgba(232,197,117,.57)';
  ctx.lineWidth = 2;
  ctx.strokeRect(40, 40, w - 80, h - 80);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  rule(70, 105, 300);
  rule(780, 105, 1010);
  text('LEÇA FUTEBOL CLUBE', middle, 105, '700 31px Poppins, sans-serif', GOLD, 450);
  text('FELIZ', middle, 305, '900 184px Poppins, sans-serif', '#ffffff', 860);
  text('NATAL', middle, 465, '900 184px Poppins, sans-serif', '#ffffff', 860);
  text('E UM', middle, 592, '700 34px Poppins, sans-serif', '#ffffff', 300);
  text('BOM ANO', middle, 700, 'italic 600 132px "Cormorant Garamond", Georgia, serif', GOLD, 880);
  text('2027', middle, 852, 'italic 600 202px "Cormorant Garamond", Georgia, serif', GOLD, 880);
  text(line, middle, 980, '500 24px Poppins, sans-serif', '#e3ece8', 900);
  rule(70, 1031, 1010);

  const logoHeight = 120;
  const logoWidth = logo.naturalWidth * logoHeight / logo.naturalHeight;
  ctx.drawImage(logo, 82, 1060, logoWidth, logoHeight);
  const captionX = 113 + logoWidth;
  ctx.textAlign = 'left';
  text('VEM VIVER O LEÇA CONNOSCO.', captionX, 1075, '700 22px Poppins, sans-serif', GOLD, 960 - captionX);
  text('SÃO OS VOTOS DE', captionX, 1120, '500 20px Poppins, sans-serif', '#c4d5ce', 960 - captionX);
  text(signature, captionX, 1169, '600 35px Poppins, sans-serif', '#ffffff', 960 - captionX);
  ctx.textAlign = 'center';
  rule(70, 1264, 225);
  rule(855, 1264, 1010);
  text('Uma cidade. Um clube. Um Natal Leceiro.', middle, 1264, '500 20px Poppins, sans-serif', '#c4d5ce', 600);
}

export function createPostcardPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob?.size) resolve(blob);
      else reject(new Error('Não foi possível gerar a imagem do postal.'));
    }, 'image/png');
  });
}
