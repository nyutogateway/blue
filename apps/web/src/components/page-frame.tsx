// Shows a page document in a sandboxed frame (no scripts, no access to the app), at a real device width scaled to fit.

export function PageFrame({
  html,
  width,
  height,
  scale = 1,
  title,
  scroll = true,
}: {
  html: string;
  width: number;
  height: number;
  scale?: number;
  title: string;
  scroll?: boolean;
}) {
  return (
    <div className="page-frame" style={{ width: width * scale, height: height * scale }}>
      <iframe
        title={title}
        srcDoc={html}
        sandbox=""
        scrolling={scroll ? "yes" : "no"}
        style={{ width, height, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0, display: "block", background: "#fff", pointerEvents: scroll ? "auto" : "none" }}
      />
    </div>
  );
}
