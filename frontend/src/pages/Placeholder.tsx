export default function Placeholder({ titulo, tarea }: { titulo: string; tarea: string }) {
  return (
    <div className="page">
      <h1>{titulo}</h1>
      <p className="muted">Módulo pendiente · se implementa en la tarea {tarea}.</p>
    </div>
  );
}
