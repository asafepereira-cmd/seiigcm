import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listDocumentsTool from "./tools/listar-documentos";
import getDocumentTool from "./tools/obter-documento";
import listProcessesTool from "./tools/listar-processos";
import getProcessTool from "./tools/obter-processo";
import listPendingSignaturesTool from "./tools/listar-assinaturas-pendentes";
import listUnitsTool from "./tools/listar-unidades";

const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "seii-cemxxxiii",
  title: "SEII CEMXXXIII",
  version: "0.1.0",
  instructions:
    "Ferramentas autenticadas do SEII CEMXXXIII para consultar documentos, processos administrativos, assinaturas pendentes e unidades organizacionais respeitando as permissões da conta conectada.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [
    listDocumentsTool,
    getDocumentTool,
    listProcessesTool,
    getProcessTool,
    listPendingSignaturesTool,
    listUnitsTool,
  ],
});