export function AssetThumb({ kind, fileId, title }: { kind: string; fileId: string; title?: string }) {
  const src = `/api/files/${fileId}`;
  return (
    <div className="asset-thumb" style={kind === "design" ? { backgroundImage: `url(${src})` } : undefined}>
      {kind === "video" && <video src={`${src}#t=0.5`} muted preload="metadata" playsInline />}
      {kind === "document" && <span>PDF · {title}</span>}
      <span className="badge kind">{kind === "design" ? "Design" : kind === "video" ? "Video" : "Document"}</span>
    </div>
  );
}
