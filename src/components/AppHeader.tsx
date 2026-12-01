import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import seiiLogo from "@/assets/seii-transparent.png";
import { ProfileMenu } from './ProfileMenu';
import { AppearanceMenu } from './AppearanceMenu';

export function AppHeader() {
  const [admin, setAdmin] = useState(false);
  const [adminUnidade, setAdminUnidade] = useState(false);
  const [nome, setNome] = useState("");
  useEffect(() => { supabase.from("user_roles").select("role").then(async ({ data }) => {
    const roles = (data ?? []).map(r => r.role as string);
    setAdmin(roles.includes("admin"));
    let completo = roles.includes("admin") ? "Asafe Felix" : roles.includes("pedagogica") ? "Nubia Andrade" : roles.includes("administrativa") ? "Adriana Domingues" : "";
    const { data: u } = await supabase.auth.getUser();
    const { data: p } = await supabase.from("paineis").select("nome,pode_emitir,ativo,admin_unidade,unidade_id").eq("user_id", u.user?.id ?? "").maybeSingle();
    if (!roles.includes("admin")) completo = p?.nome ?? completo;
    setAdminUnidade(Boolean(p?.admin_unidade && p?.unidade_id && p?.ativo !== false));
    const partes = completo.trim().split(/\s+/).filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    setNome(partes.length > 1 ? `${partes[0]} ${partes[partes.length - 1]}` : partes[0] ?? "");
  }); }, []);
  const [pendentes, setPendentes] = useState(0);
  useEffect(() => {
    const contar = async () => {
      const { data: u } = await supabase.auth.getUser();
      const id = u.user?.id; if (!id) return;
      const { data: r } = await supabase.from("user_roles").select("role");
      const alvos = [`user:${id}`, ...(r ?? []).map(x => x.role as string)];
      const { count } = await supabase.from("solicitacoes_assinatura").select("id", { count: "exact", head: true }).in("gestora", alvos).is("assinado_em", null);
      setPendentes(count ?? 0);
    };
    contar();
    const t = setInterval(contar, 30_000);
    return () => clearInterval(t);
  }, []);
  return <header className="sticky top-0 z-20 border-b bg-primary text-primary-foreground">
    <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-3 sm:gap-3 sm:px-4">
      <Link to="/home" className="mr-auto flex items-center gap-2" aria-label="SEII GCM — início"><img src={seiiLogo} alt="seii! Sistema eletrônico interno de informações do CEM XXXIII" className="h-8 w-auto object-contain" /></Link>
      <nav className="flex items-center flex-wrap justify-end gap-0.5 text-xs sm:gap-1 sm:text-sm">
        <Link to="/home" className="rounded-md px-2 py-1.5 hover:bg-primary-foreground/10" activeProps={{ className: "bg-primary-foreground/15" }}>Home</Link>
        <Link to="/historico" className="rounded-md px-2 py-1.5 hover:bg-primary-foreground/10" activeProps={{ className: "bg-primary-foreground/15" }}>Docs</Link>
        <Link to="/processos" className="rounded-md px-2 py-1.5 hover:bg-primary-foreground/10" activeProps={{ className: "bg-primary-foreground/15" }}>Processos</Link>
        <Link to="/painel" className="relative rounded-md px-2 py-1.5 hover:bg-primary-foreground/10" activeProps={{ className: "bg-primary-foreground/15" }} aria-label={pendentes ? `${admin ? "Admin" : "Painel"} — ${pendentes} para assinar` : undefined}>
          {admin ? "Admin" : "Painel"}{pendentes > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{pendentes > 9 ? "9+" : pendentes}</span>}
        </Link>
        <AppearanceMenu admin={admin} adminUnidade={adminUnidade} /><ProfileMenu />
      </nav>
    </div><p className="sr-only">{nome ? `Olá! ${nome}` : ""}</p>
  </header>;
}

export function AppFooter() {
  return <footer className="mt-auto px-4 py-8 text-center text-xs text-foreground/75"><p>Desenvolvido por:</p><p className="font-bold">Grupamento de Comunicação e mídia do CEM XXXIII</p><p className="mt-2 border-t border-foreground/20 pt-2">S.E.I.I GCM CEMXXXIII © - todos os direitos reservados</p></footer>;
}
