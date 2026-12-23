import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/**
 * R6.2: criptografia em repouso pra `documento` (CPF/CNPJ) em `entidades` e
 * `contrapartes` — a única coluna sensível candidata identificada na
 * revisão de segurança (ver docs/SEGURANCA.md).
 *
 * `documento` é usado em comparação EXATA (unique(tenant_id, documento),
 * auto-link de contraparte com entidade própria) — cifra não-determinística
 * (AES-GCM com IV aleatório) não dá pra comparar direto nem indexar. Por
 * isso duas colunas por tabela:
 *   - `documento` continua guardando o valor, mas CIFRADO (AES-256-GCM,
 *     formato auto-descritivo abaixo) — isso é o que protege em repouso.
 *   - `documento_hash` guarda HMAC-SHA256 determinístico do valor em claro
 *     — usado só pra comparação exata/unique constraint, nunca decifrável
 *     de volta pro documento original sozinho.
 *
 * As duas chaves derivam de UMA env var (DOCUMENTO_CIFRA_CHAVE, 32 bytes
 * base64) via HKDF com labels diferentes — separação de domínio, sem
 * precisar gerenciar duas env vars pra uma coisa só.
 */

const ALGORITMO = "aes-256-gcm";
const TAMANHO_IV = 12; // padrão recomendado pro GCM

function chaveMestre(): Buffer {
  const b64 = process.env.DOCUMENTO_CIFRA_CHAVE;
  if (!b64) {
    throw new Error("DOCUMENTO_CIFRA_CHAVE não configurada — ver app/.env.example");
  }
  const chave = Buffer.from(b64, "base64");
  if (chave.length !== 32) {
    throw new Error("DOCUMENTO_CIFRA_CHAVE precisa decodificar pra exatamente 32 bytes (base64 de 256 bits).");
  }
  return chave;
}

function derivar(label: string): Buffer {
  return Buffer.from(hkdfSync("sha256", chaveMestre(), Buffer.alloc(0), label, 32));
}

/** Formato: "v1:<iv base64>:<authTag base64>:<ciphertext base64>". */
export function cifrarDocumento(documentoPlano: string): string {
  const chave = derivar("documento-cifra-v1");
  const iv = randomBytes(TAMANHO_IV);
  const cifra = createCipheriv(ALGORITMO, chave, iv);
  const cifrado = Buffer.concat([cifra.update(documentoPlano, "utf8"), cifra.final()]);
  const authTag = cifra.getAuthTag();
  return `v1:${iv.toString("base64")}:${authTag.toString("base64")}:${cifrado.toString("base64")}`;
}

export function decifrarDocumento(documentoCifrado: string): string {
  const partes = documentoCifrado.split(":");
  if (partes.length !== 4 || partes[0] !== "v1") {
    throw new Error("Formato de documento cifrado inválido (esperado v1:iv:authTag:ciphertext).");
  }
  const [, ivB64, authTagB64, cifradoB64] = partes;
  const chave = derivar("documento-cifra-v1");
  const decifra = createDecipheriv(ALGORITMO, chave, Buffer.from(ivB64, "base64"));
  decifra.setAuthTag(Buffer.from(authTagB64, "base64"));
  const plano = Buffer.concat([decifra.update(Buffer.from(cifradoB64, "base64")), decifra.final()]);
  return plano.toString("utf8");
}

/** HMAC-SHA256 determinístico — pra comparação exata/unique, nunca pra exibir. */
export function hashDocumento(documentoPlano: string): string {
  const chave = derivar("documento-hash-v1");
  return createHmac("sha256", chave).update(documentoPlano, "utf8").digest("hex");
}
