"use client";

import { useEditor, EditorContent, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { useTranslations } from "next-intl";
import { Bold, Heading2, Italic, Link2, List, ListOrdered, Quote, Redo2, Underline, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Small WYSIWYG editor for event descriptions. Output is HTML that the server
 * re-sanitizes before storing (see lib/sanitize.ts).
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder,
  id,
  ariaLabel,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  id?: string;
  ariaLabel: string;
}) {
  const t = useTranslations("editor");
  const editor = useEditor({
    immediatelyRender: false, // avoid SSR hydration mismatch
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        codeBlock: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: value || "",
    editorProps: {
      attributes: {
        id: id ?? "",
        "aria-label": ariaLabel,
        "aria-multiline": "true",
        role: "textbox",
        class: "prose-event min-h-40 px-3 py-2.5 focus:outline-none",
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive("bold") ?? false,
      italic: e?.isActive("italic") ?? false,
      underline: e?.isActive("underline") ?? false,
      h2: e?.isActive("heading", { level: 2 }) ?? false,
      bullet: e?.isActive("bulletList") ?? false,
      ordered: e?.isActive("orderedList") ?? false,
      quote: e?.isActive("blockquote") ?? false,
      link: e?.isActive("link") ?? false,
    }),
  });

  const setLink = () => {
    if (!editor) return;
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt(t("linkPrompt"), previous ?? "https://");
    if (url === null) return;
    if (url === "" ) editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  const buttons = [
    { label: t("bold"), icon: Bold, active: state?.bold, run: () => editor?.chain().focus().toggleBold().run() },
    { label: t("italic"), icon: Italic, active: state?.italic, run: () => editor?.chain().focus().toggleItalic().run() },
    { label: t("underline"), icon: Underline, active: state?.underline, run: () => editor?.chain().focus().toggleUnderline().run() },
    { label: t("heading"), icon: Heading2, active: state?.h2, run: () => editor?.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: t("bulletList"), icon: List, active: state?.bullet, run: () => editor?.chain().focus().toggleBulletList().run() },
    { label: t("orderedList"), icon: ListOrdered, active: state?.ordered, run: () => editor?.chain().focus().toggleOrderedList().run() },
    { label: t("quote"), icon: Quote, active: state?.quote, run: () => editor?.chain().focus().toggleBlockquote().run() },
    { label: t("link"), icon: Link2, active: state?.link, run: setLink },
  ];

  return (
    <div className="overflow-hidden rounded-lg border bg-background focus-within:ring-2 focus-within:ring-ring/50">
      <div className="flex flex-wrap items-center gap-0.5 border-b bg-muted/40 p-1" role="toolbar" aria-label={t("toolbar")}>
        {buttons.map(({ label, icon: Icon, active, run }) => (
          <button
            key={label}
            type="button"
            onClick={run}
            aria-label={label}
            aria-pressed={active}
            title={label}
            className={cn("rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground", active && "bg-background text-foreground shadow-xs")}
          >
            <Icon className="size-4" />
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-border" />
        <button type="button" onClick={() => editor?.chain().focus().undo().run()} aria-label={t("undo")} title={t("undo")} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted">
          <Undo2 className="size-4" />
        </button>
        <button type="button" onClick={() => editor?.chain().focus().redo().run()} aria-label={t("redo")} title={t("redo")} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted">
          <Redo2 className="size-4" />
        </button>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
