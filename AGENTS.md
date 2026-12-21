<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Documents are generated client-side with jsPDF in `src/lib/pdf.ts`; the on-screen preview in `src/routes/index.tsx` must mirror it. Why: no server PDF runtime on Workers.
- Internal document process metadata is validated and snapshotted by salvar_documento; the shared identification helper drives PDF and preview. Why: process identity stays consistent across exports and archived versions.
- Document numbers, dates and hierarchical unit siglas are assigned atomically by salvar_documento per unit, type and year; reediting issued documents archives previous versions. Why: prevent manual identity changes and concurrent numbering collisions.
- All document types use the unified editor and shared type-and-year numbering helper; legacy terms navigation redirects to Documents. Why: avoid divergent creation workflows.
- The first shared administrator account uses `createFirstAccount` only when no auth users exist plus the `SETUP_TOKEN` secret; only authenticated administrators may create manager accounts through server functions, with roles in `user_roles`; the UI never calls signUp. Why: no public registration or client-controlled privileges.
- Optional document JSON fields remain backward compatible; shared identification drives edital qualifier/theme/date in PDF and preview. Why: archived documents retain consistent exports.
- PDF paragraph justification places words using measured widths, leaving each final line natural. Why: single-line jsPDF justification does not reliably expand word spacing.
- The main-body editor uses Tiptap with optional structured JSON alongside plain body text; shared rich-text helpers drive safe preview spans and styled PDF wrapping. Why: retain selection-level formatting without breaking older documents or sending markup to AI.
- Recover recognized client module-load failures with a session-scoped, rate-limited full reload and a manual retry fallback. Why: dependency updates can invalidate cached route modules, especially in Safari, and router invalidation alone reuses the failed import.
- Document lifecycle status is stored in the dedicated documentos.status column, not document JSON; list ordering and status validation live in a shared browser-safe helper. Why: editor saves must not overwrite independently updated lifecycle status.
- Interface branding uses a pixel-preserving transparent derivative of the supplied logo; PDF and document-preview branding keep their original assets. Why: remove background edges without changing official artwork.

- Panels use authenticated layouts and RLS; self-service identity changes bind to the caller, never permissions; email/password use user auth. Why: profile edits cannot grant access or bypass confirmation.
- Document dispatch and final signature status are atomic PostgreSQL functions locking the document row. Why: concurrent signatures must not leave the lifecycle status stale.
- Emission panels use a paineis identity for document defaults and dispatch their own documents directly through authenticated RPCs without administrator review; ownership and panel permissions remain enforced. Why: all authorized emitters have independent document workflows without widening access to other panels.
- Document comments and signature opening/analysis timestamps are persisted with RLS and authenticated RPCs; public token reads only record first opening. Why: approval progress remains auditable across panels.
- Assigned document SELECT policies include individual user signers as well as manager roles; panel queries refresh periodically and on focus/reconnection. Why: custom emission panels must receive pending signatures without broadening edit permissions or requiring manual refresh.

- Shared DocumentViewer controls authorized content, versioned records, comments and PDF exports across panels; sector exports require signed status. Why: keep all viewing paths aligned with shared-panel restrictions.
- Received document cards derive membership from explicit recipients/current-version signature assignments, and never expose mutation controls, even to administrators. Why: received navigation is read/comment/sign/export only.
- Shared signature identity resolves manager roles for legacy/user links and PDF stamps; managers skip manual identification, other sectors retain it, and account passwords stay required. Why: sector-style manager panels must sign with the correct identity.
- In-app completion notices are user subscriptions in documento_avisos read against the current document lifecycle. Why: every current-version signature must finish before presenting download readiness.
- Filing validates ownership, process and recipient access; issued content stays unchanged, drafts snapshot process identity. Why: moves preserve signatures and recipient visibility.
- Author signing uses server password checks and a service-only atomic RPC; edited author-signed content is versioned. Why: prevent impersonation and preserve signatures.
- Author identity prefers the document's institutional position and rejects technical role labels, including in blocks. Why: access roles are not signature titles.
- ProcessTree shares RLS-scoped navigation in processes and editor. Why: retain process context without widening access.
- Unit templates are account-scoped through RLS, including shared sector accounts, and copy content only. Why: reuse text without copying identities, numbers or signatures.
- Signature blocks snapshot document versions and use one password verification plus a service-only atomic RPC that rechecks every assignment. Why: stale or unauthorized items must roll back the entire block.
- Document headers share one preview component and embed the supplied PDF's Bookman subset for the fixed government title. Why: identical typography without platform font dependencies.
- Editor recovers the latest non-author signer selection through an owner-checked function and skips unchanged saves before dispatch. Why: preserve recipients and current-version author signatures without copying signature validity.
- Member dossiers and drafts use admin-only RLS and checked server functions. Why: private records.
- Issuers never approve their own documents: external signers and physical scans need an administrator, checked in SQL.
