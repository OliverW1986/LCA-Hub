"use client";

import { useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

export function Editor({ initial }: { initial?: Record<string, unknown> }) {
  const [value, setValue] = useState(JSON.stringify(initial ?? { type: "doc", content: [{ type: "paragraph" }] }));
  const editor = useEditor({
    extensions: [StarterKit],
    immediatelyRender: false,
    content: initial ?? "",
    editorProps: { attributes: { "aria-label": "Announcement body", role: "textbox", "aria-multiline": "true" } },
    onUpdate: ({ editor }) => setValue(JSON.stringify(editor.getJSON())),
  });
  return <div className="editor">
    <div className="toolbar" aria-label="Text formatting">
      <button type="button" disabled={!editor} onClick={() => editor?.chain().focus().toggleBold().run()}><b>Bold</b></button>
      <button type="button" disabled={!editor} onClick={() => editor?.chain().focus().toggleItalic().run()}><i>Italic</i></button>
      <button type="button" disabled={!editor} onClick={() => editor?.chain().focus().toggleBulletList().run()}>List</button>
      <button type="button" disabled={!editor} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>Heading</button>
    </div>
    <input type="hidden" name="body" value={value} />
    <EditorContent editor={editor} />
  </div>;
}
