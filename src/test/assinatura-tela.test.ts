import { describe, expect, it } from "vitest";
import { dataHoraSegundos, nomeCurtoEmissor } from "@/lib/assinaturas-eletronicas";

describe("identificação do emissor na tela de assinatura", () => {
  it("mostra data e horário com segundos no fuso de Boa Vista", () => {
    expect(dataHoraSegundos("2026-12-24T01:58:49Z")).toEqual({ data: "23/12/2026", hora: "21:58:49" });
  });
  it("abrevia o nome do emissor sem partículas", () => {
    expect(nomeCurtoEmissor("ASAFE PEREIRA DA SILVA FELIX")).toBe("Asafe Pereira");
    expect(nomeCurtoEmissor("Maria da Silva")).toBe("Maria Silva");
  });
});
