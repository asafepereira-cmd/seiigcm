import { describe, expect, it } from "vitest";
import { oauthReturnPath } from "./oauth-return-path";

describe("oauthReturnPath", () => {
  it("preserva rota de consentimento com query e fragmento", () => {
    expect(oauthReturnPath("/.lovable/oauth/consent?authorization_id=abc-123#step")).toBe(
      "/.lovable/oauth/consent?authorization_id=abc-123#step",
    );
  });

  it("rejeita redirecionamentos externos, barras duplas, contrabarras e caracteres de controle", () => {
    expect(oauthReturnPath("https://evil.example/steal")).toBe("/");
    expect(oauthReturnPath("//evil.example/steal")).toBe("/");
    expect(oauthReturnPath("/\\evil.example/steal")).toBe("/");
    expect(oauthReturnPath("/home\r\nSet-Cookie: a=1")).toBe("/");
    expect(oauthReturnPath(null)).toBe("/");
  });
});