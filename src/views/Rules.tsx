// The Rules tab: the plan's rules and notes. An item's first line is the rule; further lines are shown smaller underneath.
export interface Section { title: string; items: string[] }

export function Rules({blockName, sections}: {blockName: string; sections: Section[]}) {
  return (
    <>
      <div className="head"><div className="eyebrow">{blockName}</div><h2>Rules and notes</h2></div>
      {sections.length === 0
        ? <div className="card"><p className="muted" style={{margin: '0'}}>This plan has no rules or notes.</p></div>
        : sections.map((sec, i) => (
          <div className="card" key={i}>
            <h3>{sec.title}</h3>
            <ol className="ol">{sec.items.map((text, j) => <Rule key={j} text={text} />)}</ol>
          </div>
        ))}
    </>
  );
}

function Rule({text}: {text: string}) {
  const [first, ...rest] = text.split('\n');
  return <li>{first}{rest.length > 0 && <span>{rest.join(' ')}</span>}</li>;
}
