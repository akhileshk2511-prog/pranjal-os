'use client';
// TipTap editor for posts. Loaded only on the editor screen (next/dynamic), never on the public site.
import Image from '@tiptap/extension-image';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { ImagePicker } from '@/modules/cms/media/components/image-picker';
import { safeHref, type DocNode } from '../doc';

function ToolButton({ on, label, onClick, children, disabled }: { on?: boolean; label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn('h-8 min-w-8 rounded-xs px-2 text-ui font-medium disabled:opacity-40', on ? 'bg-primary text-primary-fg' : 'text-fg hover:bg-neutral-100')}
    >
      {children}
    </button>
  );
}

export default function RichEditor({ initial, onChange }: { initial: DocNode; onChange: (doc: DocNode, words: number) => void }) {
  const [picker, setPicker] = useState(false);
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        code: false,
        codeBlock: false,
        link: { openOnClick: false, autolink: true, protocols: ['mailto', 'tel'], HTMLAttributes: { rel: 'noopener nofollow' } },
      }),
      Image.configure({ inline: false }),
    ],
    content: initial as unknown as Record<string, unknown>,
    editorProps: {
      attributes: {
        class: 'min-h-[420px] space-y-3 [&_h2]:font-display [&_h2]:text-h3 [&_h2]:font-bold [&_h3]:text-h4 [&_h3]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-4 [&_blockquote]:pl-3 [&_a]:text-primary [&_a]:underline [&_img]:max-h-80 [&_img]:rounded-sm rounded-b-sm border border-t-0 border-border bg-surface px-4 py-3 text-body focus:outline-none',
        'aria-label': 'Post body',
        'data-testid': 'post-editor',
      },
    },
    onUpdate: ({ editor: e }) => {
      const text = e.getText();
      const words = (text.trim().match(/\S+/g) ?? []).length;
      // ProseMirror attrs objects are not plain objects; a JSON round trip makes them serialisable for server actions.
      onChange(JSON.parse(JSON.stringify(e.getJSON())) as DocNode, words);
    },
  });

  if (!editor) return <div className="min-h-[460px] animate-pulse rounded-sm border border-border bg-neutral-50" aria-label="Starting editor" />;

  // Toolbar state, read on each render (the editor re-renders this component on every transaction).
  const s = {
    bold: editor.isActive('bold'), italic: editor.isActive('italic'), h2: editor.isActive('heading', { level: 2 }), h3: editor.isActive('heading', { level: 3 }),
    ul: editor.isActive('bulletList'), ol: editor.isActive('orderedList'), quote: editor.isActive('blockquote'), link: editor.isActive('link'),
    canUndo: editor.can().undo(), canRedo: editor.can().redo(),
  };

  const setLink = () => {
    const prev = editor.getAttributes('link').href as string | undefined;
    const raw = window.prompt('Link address (https://, /page, mailto: or tel:)', prev ?? 'https://');
    if (raw === null) return;
    if (raw.trim() === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    const href = safeHref(raw);
    if (!href) return;
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
  };

  return (
    <div>
      <div role="toolbar" aria-label="Formatting" className="sticky top-0 z-10 flex flex-wrap gap-0.5 rounded-t-sm border border-border bg-surface-raised p-1">
        <ToolButton label="Heading" on={s.h2} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>H2</ToolButton>
        <ToolButton label="Subheading" on={s.h3} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>H3</ToolButton>
        <span className="mx-1 w-px bg-border" aria-hidden />
        <ToolButton label="Bold" on={s.bold} onClick={() => editor.chain().focus().toggleBold().run()}><b>B</b></ToolButton>
        <ToolButton label="Italic" on={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()}><i>I</i></ToolButton>
        <ToolButton label="Link" on={s.link} onClick={setLink}>Link</ToolButton>
        <span className="mx-1 w-px bg-border" aria-hidden />
        <ToolButton label="Bulleted list" on={s.ul} onClick={() => editor.chain().focus().toggleBulletList().run()}>• List</ToolButton>
        <ToolButton label="Numbered list" on={s.ol} onClick={() => editor.chain().focus().toggleOrderedList().run()}>1. List</ToolButton>
        <ToolButton label="Quote" on={s.quote} onClick={() => editor.chain().focus().toggleBlockquote().run()}>Quote</ToolButton>
        <ToolButton label="Divider" onClick={() => editor.chain().focus().setHorizontalRule().run()}>Divider</ToolButton>
        <ToolButton label="Image" onClick={() => setPicker(true)}>Image</ToolButton>
        <span className="mx-1 w-px bg-border" aria-hidden />
        <ToolButton label="Undo" disabled={!s.canUndo} onClick={() => editor.chain().focus().undo().run()}>Undo</ToolButton>
        <ToolButton label="Redo" disabled={!s.canRedo} onClick={() => editor.chain().focus().redo().run()}>Redo</ToolButton>
      </div>
      <EditorContent editor={editor} />
      <ImagePicker
        open={picker}
        onOpenChange={setPicker}
        title="Insert an image"
        onPick={(m) => editor.chain().focus().setImage({ src: m.url, alt: m.alt ?? '' }).run()}
      />
    </div>
  );
}
