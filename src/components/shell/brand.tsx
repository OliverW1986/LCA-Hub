export function Brand({chapter="Lambda Chi Alpha"}:{chapter?:string}) {
  return <div className="brand">
    <span className="brand-mark" aria-hidden="true">ΛΧΑ</span>
    <div><strong>{chapter}</strong><small>Missouri S&amp;T Chapter</small></div>
  </div>;
}
