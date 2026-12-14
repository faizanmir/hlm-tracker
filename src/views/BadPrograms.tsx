// Programs that failed validation, with the first problems, so the lifter (or Claude) can fix them.
export interface BadProgram { id: string; name: string; errors: string[] }

export function BadPrograms({bad}: {bad: BadProgram[]}) {
  return <>{bad.map(x => (
    <div className="alert" key={x.id}>Program "{x.name || x.id}" can't be used:
      <ul className="ol" style={{marginTop: '6px'}}>{x.errors.slice(0, 8).map((m, i) => <li key={i}>{m}</li>)}</ul>
    </div>
  ))}</>;
}
