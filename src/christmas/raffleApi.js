const local = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const origin = (import.meta.env.VITE_RAFFLE_API_ORIGIN ??
  (local ? '' : 'https://otw-clevvo-api-events-b91905bb79ee.herokuapp.com')).replace(/\/$/, '');
const code = import.meta.env.VITE_RAFFLE_CODE || 'NATAL-LECA-2026';
const campaignPath = `/api/Raffles/public/${encodeURIComponent(code)}`;
const participantPath = '/api/RaffleParticipation/me';
const storagePrefix = `lfc:raffle:${origin}:${code}:`;

export function readRaffleSession(key) {
  try {
    return JSON.parse(sessionStorage.getItem(storagePrefix + key));
  } catch {
    return null;
  }
}

export function saveRaffleSession(key, value) {
  try {
    if (value === null) sessionStorage.removeItem(storagePrefix + key);
    else sessionStorage.setItem(storagePrefix + key, JSON.stringify(value));
  } catch {
    // O fluxo continua no separador atual se o browser bloquear o armazenamento.
  }
}

export function readRaffleParticipant() {
  const legacy = readRaffleSession('participant');
  if (legacy?.participantToken && Date.parse(legacy.expiresAt) > Date.now()) {
    saveRaffleParticipant(legacy);
    return legacy;
  }
  try {
    const stored = JSON.parse(localStorage.getItem(storagePrefix + 'participant'));
    if (stored?.participantToken && Date.parse(stored.expiresAt) > Date.now()) return stored;
    if (stored) localStorage.removeItem(storagePrefix + 'participant');
  } catch {
    // O armazenamento persistente pode estar bloqueado neste browser.
  }
  return null;
}

export function saveRaffleParticipant(value) {
  saveRaffleSession('participant', value);
  try {
    if (value) localStorage.setItem(storagePrefix + 'participant', JSON.stringify(value));
    else localStorage.removeItem(storagePrefix + 'participant');
  } catch {
    // A sessão do separador continua a servir de alternativa.
  }
}

async function request(path, { method, body, access, session, key, signal, image = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (access) headers['X-Raffle-Access'] = access;
  if (session) headers['X-Raffle-Session'] = session;
  if (key) headers['Idempotency-Key'] = key;
  const response = await fetch(origin + path, {
    method, headers, signal, body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (image && response.ok) return response.blob();
  const envelope = await response.json().catch(() => null);
  if (!response.ok || envelope?.success !== true) {
    throw Object.assign(new Error('Pedido do sorteio sem sucesso'), {
      status: response.status, code: envelope?.errorCode
    });
  }
  return envelope;
}

export const raffleApi = {
  access: async (accessCode) => (await request(`${campaignPath}/access`, {
    method: 'POST', body: { accessCode }
  })).content,
  campaign: async (access, signal) => (await request(campaignPath, { access, signal })).content,
  results: async (access, signal) => (await request(`${campaignPath}/results`, { access, signal })).content,
  wishes: (access, page, signal) => request(`${campaignPath}/wishes?page=${page}&pageSize=25`, { access, signal }),
  create: async (access, mode, body, key) => (await request(`${campaignPath}/${mode === 'Simple' ? 'submit' : 'participants'}`, {
    method: 'POST', access, body, key
  })).content,
  me: async (session, signal) => (await request(participantPath, { session, signal })).content,
  step: async (session, step, data) => (await request(`${participantPath}/steps/${encodeURIComponent(step)}`, {
    method: 'PUT', session, body: { data }
  })).content,
  finalize: async (session) => (await request(`${participantPath}/finalize`, { method: 'POST', session })).content,
  cards: async (session) => (await request(`${participantPath}/cards`, { session })).content,
  image: (path, access, signal) => {
    if (!path?.toLowerCase().startsWith(`${campaignPath.toLowerCase()}/`)) {
      throw new Error('Imagem de prémio inválida');
    }
    return request(path, { access, signal, image: true });
  }
};

const errorMessages = {
  ACCESS_CODE_REQUIRED: 'Valida novamente o código de acesso.',
  INVALID_ACCESS_CODE: 'O código de acesso não foi aceite.',
  PARTICIPANT_SESSION_INVALID: 'Já não é possível retomar esta participação com a sessão guardada.',
  PARTICIPANT_SESSION_EXPIRED: 'A tua sessão de participação expirou.',
  RAFFLE_NOT_OPEN: 'A campanha ainda não aceita participações.',
  RAFFLE_CLOSED: 'O período de participação terminou.',
  RAFFLE_NOT_FOUND: 'Esta campanha ainda não está disponível.',
  PARTICIPANT_LIMIT_REACHED: 'Foi atingido o limite de participações.',
  EMAIL_ALREADY_REGISTERED: 'Já existe uma participação com este e-mail. Podes retomá-la no navegador onde começaste, se ainda tiveres a sessão guardada.',
  EMAIL_INVALID: 'Introduz um endereço de e-mail válido.',
  EMAIL_PLUS_ALIAS_NOT_ALLOWED: 'Usa o teu e-mail principal, sem + na parte antes do @.',
  STEP_OUT_OF_ORDER: 'Ainda há um passo por concluir.',
  STEP_NOT_FOUND: 'Esta fase não está disponível na tua participação.',
  REQUIRED_STEPS_INCOMPLETE: 'Conclui todos os passos obrigatórios.',
  STEP_DATA_INVALID: 'Verifica o campo preenchido e tenta novamente.',
  WISH_INAPPROPRIATE: 'Reformula o desejo com linguagem adequada ao mural.',
  WISH_OTHER_CLUB: 'O mural aceita apenas referências ao Leça Futebol Clube.',
  WISH_UNSUPPORTED_COLOR: 'As cores permitidas são o branco e o verde.',
  WISH_AI_UNAVAILABLE: 'O serviço de desejos está indisponível. Tenta novamente mais tarde.'
};

export function raffleErrorMessage(error) {
  if (errorMessages[error.code]) return errorMessages[error.code];
  if ([429, 503].includes(error.status)) return 'O serviço está temporariamente indisponível. Tenta novamente mais tarde.';
  if (error.status === 404) return 'Esta campanha ainda não está disponível.';
  return 'Não foi possível concluir o pedido. Tenta novamente.';
}
