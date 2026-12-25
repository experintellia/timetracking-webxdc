import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { Link } from "react-router-dom";
import { version } from "../../package.json";

const pages = [
  { to: "/more/options", title: "Options", hint: "" },
  {
    to: "/more/backup",
    title: "Backup",
    hint: "import, export, spreadsheet",
  },
  { to: "/more/about", title: "About", hint: "" },
  { to: "/more/credits", title: "Credits", hint: "" },
];

export function MorePage() {
  return (
    <div className="px-4 py-6">
      <div className="flex items-center gap-4 pb-6">
        <img className="w-16 rounded-xl" src="icon.png" alt="" />
        <div>
          <h1 className="text-2xl font-bold">TimeTracking</h1>
          <div className="text-sm text-[--chart-muted]">Version {version}</div>
        </div>
      </div>
      {pages.map(({ to, title, hint }) => (
        <Link
          key={to}
          to={to}
          aria-label={title}
          className="flex min-h-14 items-center gap-3 border-t border-[--chart-line] last:border-b"
        >
          <span className="font-semibold">{title}</span>
          <span className="min-w-0 grow truncate text-end text-sm text-[--chart-muted]">
            {hint}
          </span>
          <ChevronRightIcon className="w-5 shrink-0" />
        </Link>
      ))}
    </div>
  );
}
