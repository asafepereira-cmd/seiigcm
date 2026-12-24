const ITERACOES = 100_000;

function hex(bytes: Uint8Array) {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function deHex(texto: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(texto.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(texto.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

async function derivar(senha: string, salt: Uint8Array<ArrayBuffer>) {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERACOES }, chave, 256);
  return new Uint8Array(bits);
}

function iguais(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diferenca === 0;
}

/** A senha nunca é guardada: somente o resultado da derivação e o salt. */
export async function gerarHashSenha(senha: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { hash: hex(await derivar(senha, salt)), salt: hex(salt) };
}

export async function senhaConfere(senha: string, hash: string, salt: string) {
  if (!/^[0-9a-f]{64}$/.test(hash) || !/^[0-9a-f]{32}$/.test(salt)) return false;
  return iguais(await derivar(senha, deHex(salt)), deHex(hash));
}

/** Compara a chave enviada pelo Hub Studio com a chave configurada, sem vazar tempo. */
export async function chaveIntegracaoConfere(recebida: string | null, esperada: string | undefined) {
  if (!recebida || !esperada || esperada.length < 24) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(recebida)),
    crypto.subtle.digest('SHA-256', enc.encode(esperada)),
  ]);
  return iguais(new Uint8Array(a), new Uint8Array(b));
}

/** Confere e-mail e senha de uma conta do SEII e devolve o id da conta, sem manter sessão. */
export async function conferirAcessoSeii(email: string, senha: string) {
  const url = process.env['SUPABASE_URL']; const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!url || !key) return null;
  const { createClient } = await import('@supabase/supabase-js');
  const verifier = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => {
    const headers = new Headers(init?.headers); if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization');
    headers.set('apikey', key); return fetch(input, { ...init, headers });
  } } });
  const { data, error } = await verifier.auth.signInWithPassword({ email, password: senha });
  if (error || !data.user) return null;
  await verifier.auth.signOut({ scope: 'local' });
  return data.user.id;
}
