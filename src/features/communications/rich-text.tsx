import type { ReactNode } from "react";

type Node = { type?: string; text?: string; content?: Node[]; marks?: { type: string }[] };

function render(node: Node, key: number, depth: number): ReactNode {
  if (!node || depth > 12) return null;
  const nested = Array.isArray(node.content) ? node.content.map((child, index) => render(child, index, depth + 1)) : null;
  switch (node.type) {
    case "doc": return <div key={key} className="rich-text">{nested}</div>;
    case "paragraph": return <p key={key}>{nested}</p>;
    case "heading": return <h3 key={key}>{nested}</h3>;
    case "bulletList": return <ul key={key}>{nested}</ul>;
    case "orderedList": return <ol key={key}>{nested}</ol>;
    case "listItem": return <li key={key}>{nested}</li>;
    case "blockquote": return <blockquote key={key}>{nested}</blockquote>;
    case "hardBreak": return <br key={key} />;
    case "text": {
      const allowed = Array.isArray(node.marks) ? node.marks.map((mark) => mark?.type) : [];
      let body: ReactNode = typeof node.text === "string" ? node.text : "";
      if (allowed.includes("bold")) body = <strong>{body}</strong>;
      if (allowed.includes("italic")) body = <em>{body}</em>;
      if (allowed.includes("code")) body = <code>{body}</code>;
      return <span key={key}>{body}</span>;
    }
    default: return nested;
  }
}

export function RichText({ doc }: { doc: unknown }) {
  return render(doc as Node, 0, 0);
}
