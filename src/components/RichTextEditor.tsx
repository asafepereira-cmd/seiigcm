import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BubbleMenu } from "@tiptap/react/menus";
import { Extension, Node, mergeAttributes, type Editor } from '@tiptap/core';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle, FontSize } from '@tiptap/extension-text-style';
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, Underline, CaseUpper, AlignLeft, AlignCenter, AlignRight, AlignJustify, IndentIncrease, IndentDecrease, Star, Plus, Trash2 } from "lucide-react";
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Button } from "@/components/ui/button";
import { ehAtalhoRecuoLinha, plainToRich, richToPlain, tamanhoTexto, espacamentoTexto, type RichNode } from "@/lib/rich-text";

const Indent=Extension.create({name:'paragraphIndent',addGlobalAttributes(){return [{types:['paragraph'],attributes:{indent:{default:0,parseHTML:element=>Number(element.dataset['indent']??0),renderHTML:attributes=>({'data-indent':attributes['indent'],style:`margin-left:${Math.min(6,Math.max(0,Number(attributes['indent'])))*8}mm`})}}}];}});
// Indents a single line: an empty inline spacer placed at the start of that line.
const LineIndent = Node.create({ name: 'lineIndent', group: 'inline', inline: true, atom: true, selectable: false,
  addAttributes() { return { level: { default: 1, parseHTML: element => Number(element.dataset['level'] ?? 1), renderHTML: attributes => ({ 'data-level': attributes['level'], style: `display:inline-block;width:${Math.min(6, Math.max(1, Number(attributes['level']))) * 8}mm` }) } }; },
  parseHTML() { return [{ tag: 'span[data-line-indent]' }]; },
  renderHTML({ HTMLAttributes }) { return ['span', mergeAttributes({ 'data-line-indent': '' }, HTMLAttributes)]; } });
const LineSpacing = Extension.create({ name: 'paragraphLineSpacing', addGlobalAttributes() { return [{ types: ['paragraph'], attributes: { lineSpacing: { default: 1.26, parseHTML: element => espacamentoTexto(element.style.lineHeight), renderHTML: attributes => ({ style: `line-height:${espacamentoTexto(attributes['lineSpacing'])}` }) } } }]; } });

export function RichTextEditor({ text, content, onChange, basic = false, inline = false, toolbarHost = null, onReady }: {
  text: string; content?: RichNode | undefined; onChange: (text: string, content: RichNode) => void;
  basic?: boolean; inline?: boolean; toolbarHost?: HTMLElement | null; onReady?: (editor: Editor | null) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [favorites,setFavorites]=useState<{id:string;nome:string;texto:string}[]>([]);
  const [showFavorites,setShowFavorites]=useState(false);const [favoriteName,setFavoriteName]=useState('');
  useEffect(()=>{if(!basic)supabase.from('textos_favoritos').select('id,nome,texto').order('nome').then(({data})=>setFavorites(data??[]));},[basic]);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit.configure({ heading: false, blockquote: false, bulletList: false,
      orderedList: false, listItem: false, codeBlock: false, code: false,
       horizontalRule: false, strike: false, link: false }),TextAlign.configure({types:['paragraph'],defaultAlignment:basic?'left':'justify'}),TextStyle,FontSize,Indent,LineIndent,LineSpacing],
    content: content ?? plainToRich(text),
    editorProps: {
      handleScrollToSelection: () => inline,
      attributes: { class: inline ? "document-body-text min-h-[1.5em] outline-none" : basic ? "min-h-32 px-3 py-2 text-sm outline-none" : "document-body-text min-h-56 px-3 py-2 text-sm outline-none", role: "textbox", "aria-label": basic ? "Identificação do destinatário" : "Texto principal", "aria-multiline": "true" },
      handleKeyDown: (_view, event) => {
        if (!basic && ehAtalhoRecuoLinha(event)) {
          event.preventDefault();
          recuar(1);
          return true;
        }
        return false;
      },
    },
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
    onUpdate: ({ editor: current }) => { const json = current.getJSON(); onChange(richToPlain(json as RichNode), json as RichNode); },
  });
  useEffect(() => { onReady?.(editor); return () => onReady?.(null); }, [editor, onReady]);
  const state = useEditorState({ editor, selector: ({ editor: current }) => ({
    bold: current?.isActive("bold") ?? false, italic: current?.isActive("italic") ?? false,
    underline: current?.isActive("underline") ?? false,
     alignment:current?.getAttributes('paragraph')['textAlign']??'justify',
     fontSize:tamanhoTexto(current?.getAttributes('textStyle')['fontSize']),
     lineSpacing:espacamentoTexto(current?.getAttributes('paragraph')['lineSpacing']),
  }) });
  useEffect(() => {
    if (!editor) return;
    const next = content ?? plainToRich(text);
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(next)) editor.commands.setContent(next, { emitUpdate: false });
  }, [editor, text, content]);

  function uppercase() {
    if (!editor) return;
    editor.chain().focus(undefined, { scrollIntoView: false }).command(({ tr, state: current }) => {
      const { from, to, empty } = current.selection;
      const start = empty ? 0 : from, end = empty ? current.doc.content.size : to;
      const replacements: { from: number; to: number; text: string }[] = [];
      current.doc.nodesBetween(start, end, (node, pos) => {
        if (!node.isText || !node.text) return;
        const a = Math.max(start, pos), b = Math.min(end, pos + node.nodeSize);
        replacements.push({ from: a, to: b, text: node.text.slice(a - pos, b - pos).toLocaleUpperCase("pt-BR") });
      });
      replacements.reverse().forEach((item) => tr.insertText(item.text, item.from, item.to));
      return true;
    }).run();
  }
  /** One line selected (or just the cursor): indent that line. Whole paragraph or several: indent the paragraphs. */
  function recuar(delta: number) {
    if (!editor) return;
    editor.chain().focus(undefined, { scrollIntoView: false }).command(({ tr, state: current }) => {
      const { from, to, $from, $to } = current.selection;
      const paragraphs = () => current.doc.nodesBetween(from, to, (node, pos) => { if (node.type.name === 'paragraph') tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: Math.min(6, Math.max(0, Number(node.attrs['indent'] ?? 0) + delta)) }); });
      const paragraph = $from.parent, lineType = current.schema.nodes['lineIndent'];
      if (!lineType || !$from.sameParent($to) || paragraph.type.name !== 'paragraph') { paragraphs(); return true; }
      const start = $from.start();
      let lineStart = start, severalLines = false;
      paragraph.forEach((child, offset) => { if (child.type.name !== 'hardBreak') return; const pos = start + offset; if (pos < from) lineStart = pos + 1; else if (pos < to) severalLines = true; });
      if (severalLines || (from <= start && to >= start + paragraph.content.size)) { paragraphs(); return true; }
      const first = current.doc.nodeAt(lineStart);
      if (first?.type === lineType) {
        const level = Number(first.attrs['level'] ?? 1) + delta;
        if (level < 1) tr.delete(lineStart, lineStart + 1); else tr.setNodeMarkup(lineStart, undefined, { level: Math.min(6, level) });
      } else if (delta > 0) tr.insert(lineStart, lineType.create({ level: 1 }));
      else paragraphs();
      return true;
    }).run();
  }
  const controls = [
    { label: "Negrito", icon: Bold, active: state?.bold, action: () => editor?.chain().focus(undefined, { scrollIntoView: false }).toggleBold().run() },
    { label: "Itálico", icon: Italic, active: state?.italic, action: () => editor?.chain().focus(undefined, { scrollIntoView: false }).toggleItalic().run() },
    { label: "Sublinhado", icon: Underline, active: state?.underline, action: () => editor?.chain().focus(undefined, { scrollIntoView: false }).toggleUnderline().run() },
    { label: "Caixa alta", icon: CaseUpper, action: uppercase },
    ...([{label:'Alinhar à esquerda',icon:AlignLeft,value:'left'},{label:'Centralizar',icon:AlignCenter,value:'center'},{label:'Alinhar à direita',icon:AlignRight,value:'right'},{label:'Justificar',icon:AlignJustify,value:'justify'}].map(c=>({...c,active:state?.alignment===c.value,action:()=>editor?.chain().focus(undefined, { scrollIntoView: false }).setTextAlign(c.value).run()}))),
    ...([{label:'Diminuir recuo',icon:IndentDecrease,delta:-1},{label:'Aumentar recuo',icon:IndentIncrease,delta:1}].map(c=>({...c,action:()=>recuar(c.delta)}))),
  ];
  const toolbar = <div className="flex flex-wrap gap-1 border-b bg-muted p-1" role="toolbar" aria-label={basic ? "Formatação da identificação" : "Formatação do texto"}>
      {(controls as {label:string;icon:typeof Bold;active?:boolean|undefined;action:()=>unknown}[]).filter(control => !basic || ['Negrito', 'Sublinhado', 'Caixa alta'].includes(control.label)).map(({ label, icon: Icon, active, action }) => <Button key={label} type="button" size="icon" variant={active ? "default" : "ghost"}
        aria-label={label} title={label === "Aumentar recuo" && !basic ? "Aumentar recuo (Ctrl+R)" : label} aria-pressed={label === "Caixa alta" ? undefined : Boolean(active)} disabled={!editor}
        onMouseDown={(e) => e.preventDefault()} onClick={action}><Icon /></Button>)}
       {!basic && <><Input type="number" min={8} max={36} step={1} aria-label="Tamanho do texto" title="Tamanho do texto em pontos" className="w-16" value={state?.fontSize??12} onChange={e=>editor?.chain().focus(undefined, { scrollIntoView: false }).setFontSize(`${tamanhoTexto(e.target.value)}pt`).run()}/>
       <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" aria-label="Espaçamento entre linhas" title="Espaçamento entre linhas" value={state?.lineSpacing ?? 1.26} onChange={e => editor?.chain().focus(undefined, { scrollIntoView: false }).updateAttributes('paragraph', { lineSpacing: espacamentoTexto(e.target.value) }).run()}>{[1, 1.15, 1.26, 1.5, 2, 2.5, 3].map(spacing => <option key={spacing} value={spacing}>{String(spacing).replace('.', ',')} ×</option>)}</select>
       <Button type="button" variant="ghost" size="icon" title="Textos favoritos" aria-label="Textos favoritos" onClick={()=>setShowFavorites(s=>!s)}><Star/></Button></>}
    </div>;
  return <div className={inline ? "relative rounded-sm outline outline-1 outline-dashed outline-transparent focus-within:outline-border" : "overflow-hidden rounded-md border border-input bg-card text-card-foreground focus-within:ring-1 focus-within:ring-ring"}>
    {inline ? focused && toolbarHost && createPortal(toolbar, toolbarHost) : toolbar}
    {inline && editor && <BubbleMenu editor={editor} options={{ placement: "top" }}><div className="flex rounded-md border bg-card p-1 shadow-sm">{controls.slice(0, 4).map(({ label, icon: Icon, action }) => <Button key={label} type="button" size="icon" variant="ghost" aria-label={`${label} na seleção`} onMouseDown={e => e.preventDefault()} onClick={action}><Icon className="size-4" /></Button>)}</div></BubbleMenu>}
     {showFavorites&&<div className="space-y-2 border-b p-2"><div className="flex gap-2"><Input aria-label="Nome do texto favorito" placeholder="Nome do texto favorito" maxLength={100} value={favoriteName} onChange={e=>setFavoriteName(e.target.value)}/><Button type="button" size="icon" variant="outline" aria-label="Favoritar texto selecionado" disabled={!favoriteName.trim()||!editor} onMouseDown={e=>e.preventDefault()} onClick={async()=>{if(!editor)return;const {from,to}=editor.state.selection;const texto=editor.state.doc.textBetween(from,to,'\n');if(!texto.trim()){toast.error('Selecione o texto que deseja favoritar.');return;}const {data,error}=await supabase.from('textos_favoritos').insert({nome:favoriteName.trim(),texto}).select('id,nome,texto').single();if(error||!data)toast.error('Não foi possível salvar favorito.');else{setFavorites(f=>[...f,data]);setFavoriteName('');toast.success('Texto favoritado');}}}><Plus/></Button></div>{favorites.map(f=><div className="flex gap-1" key={f.id}><Button type="button" className="min-w-0 flex-1 justify-start truncate" variant="outline" onClick={()=>editor?.chain().focus(undefined, { scrollIntoView: false }).insertContent(plainToRich(f.texto).content??[]).run()}>{f.nome}</Button><Button type="button" size="icon" variant="ghost" aria-label={`Excluir favorito ${f.nome}`} onClick={async()=>{const {error}=await supabase.from('textos_favoritos').delete().eq('id',f.id);if(!error)setFavorites(a=>a.filter(x=>x.id!==f.id));}}><Trash2/></Button></div>)}</div>}
    <EditorContent editor={editor} />
  </div>;
}