export default function Brand({ library = false }: { library?: boolean }) {
  const content = (
    <>
      <img src="/logo.png" alt="" />
      <span>Bboard</span>
    </>
  );
  return library
    ? <h1 className="library-brand">{content}</h1>
    : <div className="studio-brand">{content}</div>;
}
