import type { CSSProperties } from 'react';

/** Tela azul com o anel de pontos, exibida enquanto uma página do sistema carrega. */
export function TelaCarregando() {
  return (
    <div role="status" aria-label="Carregando" className="tela-carregando">
      <span className="pontos-carregando" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--i': i } as CSSProperties} />)}
      </span>
    </div>
  );
}
