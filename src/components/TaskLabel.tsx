import { levels } from "../core";

/** A label whose projects are less prominent than the task itself. */
export function TaskLabel({ label }: { label: string }) {
  const parts = levels(label);
  const project = parts.length > 1 ? parts[parts.length - 2] : undefined;
  if (project === undefined) return <>{label}</>;
  return (
    <>
      <span className="font-normal opacity-70">{project}:</span>
      {label.slice(project.length + 1)}
    </>
  );
}
