import { useStore } from "../store";

/** Only shown when several people track their time in this chat. */
export function PersonSwitcher() {
  const people = useStore((s) => s.people);
  const person = useStore((s) => s.person);
  const setPerson = useStore((s) => s.setPerson);

  if (people.length < 2) return null;
  return (
    <label className="flex shrink-0 items-center border-b border-[--chart-line] px-4 py-2">
      <span className="pr-3 text-sm text-[--chart-muted]">Showing</span>
      <select
        className="select select-bordered select-sm min-w-0 grow py-0"
        value={person}
        onChange={(ev) => setPerson(ev.target.value)}
      >
        {people.map(({ id, name }, i) => (
          <option key={id} value={id}>
            {i === 0 ? `${name} (me)` : name}
          </option>
        ))}
      </select>
    </label>
  );
}
